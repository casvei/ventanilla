import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

// A missing file reads as empty, so each test says what is not there.
const read = (path: string): string => {
  const url = new URL(`../../../${path}`, import.meta.url);
  return existsSync(url) ? readFileSync(url, 'utf8') : '';
};

interface Manifest {
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

const manifest = (): Manifest => JSON.parse(read('apps/api/package.json') || '{}');

test('AC-1: the workspace lists apps/*', () => {
  expect(read('pnpm-workspace.yaml')).toMatch(/^\s*-\s*(['"]?)apps\/\*\1\s*$/m);
});

test('AC-1: apps/api is the private ESM package @ventanilla/api', () => {
  const pkg = manifest();
  expect(pkg).toMatchObject({
    name: '@ventanilla/api',
    private: true,
    type: 'module',
    license: 'AGPL-3.0-or-later',
    exports: './src/index.ts',
  });
  expect(pkg.scripts?.typecheck).toEqual(expect.any(String));
});

test('AC-2: the dependencies are exactly the approved ones', () => {
  const pkg = manifest();
  expect(Object.keys(pkg.dependencies ?? {}).sort()).toEqual([
    '@ventanilla/graph-schema',
    '@ventanilla/path',
    'ajv',
    'cheerio',
    'pg',
    'robots-parser',
    'yaml',
  ]);
  // The parser and version range that packages/graph-schema already uses.
  const schema = JSON.parse(read('packages/graph-schema/package.json')) as Manifest;
  expect(pkg.dependencies?.yaml).toBe(schema.dependencies?.yaml);
  // The validator that packages/graph-schema uses in its tests, with the same range.
  expect(pkg.dependencies?.ajv).toBe(schema.devDependencies?.ajv);
  expect(Object.keys(pkg.devDependencies ?? {}).sort()).toEqual([
    '@electric-sql/pglite',
    '@types/node',
    '@types/pg',
  ]);
});

test('AC-2: the lockfile has an importer for apps/api', () => {
  expect(read('pnpm-lock.yaml')).toMatch(/^ {2}apps\/api:$/m);
});

test('AC-8: the README says what packages/path does today', () => {
  const line = read('README.md')
    .split('\n')
    .find((l) => l.startsWith('- `packages/path`:'));
  expect(line).not.toContain('error and graph types only so far');
  expect(line).toMatch(/notebook/i);
  expect(line).toMatch(/\bstate\b/i);
  expect(line).toMatch(/\bdiff/i);
});

test('AC-8: the README layout lists apps/api', () => {
  const layout = read('README.md').split(/^## Layout$/m)[1]?.split(/^## /m)[0];
  expect(layout).toContain('`apps/api`');
});
