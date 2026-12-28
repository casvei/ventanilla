import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, test } from 'vitest';
import { configDefaults } from 'vitest/config';
import config from '../../../vitest.config.ts';

const PATTERN = 'apps/api/test/**/*.pglite.test.ts';
const API = fileURLToPath(new URL('..', import.meta.url));
const HELPER = join(API, 'test', 'pglite.ts');

interface Project {
  name?: string;
  include?: string[];
  exclude?: string[];
  fileParallelism?: boolean;
  sequence?: { groupOrder?: number };
}

const project = (name: string): Project | undefined =>
  (config as { test?: { projects?: { test?: Project }[] } }).test?.projects?.find(
    (p) => p.test?.name === name,
  )?.test;

// Test files that start PGlite but would run in the parallel project.
function misnamed(files: Record<string, string>): string[] {
  return Object.entries(files)
    .filter(([file, source]) => {
      if (!/\.test\.[cm]?tsx?$/.test(file) || file.endsWith('.pglite.test.ts')) return false;
      // `preProcessFile` lists static imports, re-exports, dynamic `import()` and `require`.
      return ts
        .preProcessFile(source, true, true)
        .importedFiles.some(
          ({ fileName }) =>
            fileName === '@electric-sql/pglite' ||
            fileName.startsWith('@electric-sql/pglite/') ||
            (fileName.startsWith('.') && resolve(dirname(file), fileName) === HELPER),
        );
    })
    .map(([file]) => file);
}

describe('AC-9: the Vitest projects', () => {
  test('pglite takes only the PGlite tests, one file at a time, after default', () => {
    expect(project('pglite')?.include).toEqual([PATTERN]);
    expect(project('pglite')?.fileParallelism).toBe(false);
    expect(project('pglite')?.sequence?.groupOrder).toBeGreaterThan(
      project('default')?.sequence?.groupOrder ?? 0,
    );
  });

  test("default excludes the PGlite tests and keeps Vitest's exclusions", () => {
    expect(project('default')?.exclude).toEqual(
      expect.arrayContaining([...configDefaults.exclude, PATTERN]),
    );
  });

  test('every test of apps/api that uses PGlite is named *.pglite.test.ts', () => {
    const files = readdirSync(API, { recursive: true, encoding: 'utf8' })
      .filter((name) => !name.includes('node_modules') && /\.test\.[cm]?tsx?$/.test(name))
      .map((name) => join(API, name));
    expect(files.length).toBeGreaterThan(0);
    expect(
      misnamed(Object.fromEntries(files.map((file) => [file, readFileSync(file, 'utf8')]))),
    ).toEqual([]);
  });

  test('the check reports a misnamed test', () => {
    const at = (name: string) => join(API, 'test', name);
    expect(
      misnamed({
        [at('a.test.ts')]: "import { PGlite } from '@electric-sql/pglite';",
        [at('sub/b.test.ts')]: "const helper = await import('../pglite.ts');",
        [at('c.pglite.test.ts')]: "import { startPglite } from './pglite.ts';",
        [at('d.test.ts')]: "import { expect } from 'vitest';",
      }),
    ).toEqual([at('a.test.ts'), at('sub/b.test.ts')]);
  });
});
