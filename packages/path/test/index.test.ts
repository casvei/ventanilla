import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { GraphModel } from '@ventanilla/graph-schema';
import { describe, expect, expectTypeOf, test } from 'vitest';
import type { PathError, PathGraph } from '../src/index.ts';

type Code = 'unknown_procedure' | 'cycle' | 'malformed_state' | 'unsupported_state_version';

const repoRoot = new URL('../../../', import.meta.url);
const read = (path: string): string => readFileSync(new URL(path, repoRoot), 'utf8');

interface Manifest {
  name: string;
  private: boolean;
  type: string;
  license: string;
  exports: string;
  scripts: Record<string, string>;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
}
const manifest = (): Manifest => JSON.parse(read('packages/path/package.json')) as Manifest;

// The `packages/path` block of the lockfile's `importers` section, or '' if there is none.
const importer = (): string =>
  /^ {2}packages\/path:\n((?: {4}.*\n)+)/m.exec(read('pnpm-lock.yaml'))?.[1] ?? '';

describe('package manifest', () => {
  test('AC-1: it is a private ESM package exporting its TypeScript source', () => {
    const p = manifest();
    expect([p.name, p.private, p.type, p.license, p.exports]).toEqual([
      '@ventanilla/path',
      true,
      'module',
      'AGPL-3.0-or-later',
      './src/index.ts',
    ]);
    expect(p.scripts.typecheck).toBeTruthy();
  });

  test('AC-1: it depends only on graph-schema, @types/node and vite', () => {
    const p = manifest();
    expect(p.dependencies).toEqual({ '@ventanilla/graph-schema': 'workspace:*' });
    expect(Object.keys(p.devDependencies).sort()).toEqual(['@types/node', 'vite']);
  });
});

describe('entry point', () => {
  test('AC-2: PathError extends Error and carries code, message and name', async () => {
    const { PathError } = await import('../src/index.ts');
    const error = new PathError('cycle', 'a cycle');
    expect(error instanceof Error).toBe(true);
    expect([error.code, error.message, error.name]).toEqual(['cycle', 'a cycle', 'PathError']);
  });

  // AC-2, AC-10: these assertions are checked by `typecheck`, not by Vitest.
  test('AC-10: the code union and PathGraph are exact', () => {
    expectTypeOf<PathError['code']>().toEqualTypeOf<Code>();
    expectTypeOf<Pick<PathError, 'code'>>().toEqualTypeOf<{ readonly code: Code }>();
    expectTypeOf<PathError>().toExtend<Error>();
    expectTypeOf<PathGraph>().toEqualTypeOf<GraphModel & { graph_version: string }>();
  });

  test('AC-10: tsconfig covers src and test, strict and erasable syntax only', () => {
    const config = JSON.parse(read('packages/path/tsconfig.json')) as {
      compilerOptions: Record<string, unknown>;
      include: string[];
    };
    expect(config.include).toEqual(expect.arrayContaining(['src', 'test']));
    expect(config.compilerOptions.strict).toBe(true);
    expect(config.compilerOptions.erasableSyntaxOnly).toBe(true);
  });

  test('AC-9: Node imports the TypeScript entry point without a build', () => {
    const script = `import('./packages/path/src/index.ts').then(({ PathError: E }) => {
      const e = new E('cycle', 'x');
      process.exit(e instanceof Error && e.code === 'cycle' ? 0 : 1);
    })`;
    expect(() =>
      execFileSync(process.execPath, ['-e', script], {
        cwd: fileURLToPath(repoRoot),
        stdio: 'pipe',
      }),
    ).not.toThrow();
  });
});

describe('repository', () => {
  test('AC-6: README "Layout" lists the package', () => {
    const layout = /^## Layout\n([\s\S]*?)^## /m.exec(read('README.md'))?.[1] ?? '';
    expect(layout).toMatch(/^- `packages\/path`: .*@ventanilla\/path/m);
  });

  // The comparison with origin/main is the scenario's own Verify command.
  test('AC-7: the lockfile resolves vite for the package at the version Vitest uses', () => {
    expect(importer()).toMatch(/^ {6}vite:\n {8}specifier: 8\.4\.5\n {8}version: 8\.4\.5\b/m);
  });

  // What a frozen install compares; the install itself is the scenario's Verify command.
  test('AC-8: the lockfile records the same specifiers as the manifest', () => {
    const p = manifest();
    const locked = Object.fromEntries(
      [...importer().matchAll(/^ {6}'?([^\s']+?)'?:\n {8}specifier: '?([^\n']+)'?$/gm)].map(
        ([, name, specifier]) => [name, specifier],
      ),
    );
    expect(locked).toEqual({ ...p.dependencies, ...p.devDependencies });
  });
});
