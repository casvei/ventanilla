import { configDefaults, defineConfig } from 'vitest/config';

// PGlite tests start a real in-memory PostgreSQL. They run alone, one file at a time, after the rest.
const PGLITE_TESTS = 'apps/api/test/**/*.pglite.test.ts';

export default defineConfig({
  test: {
    // Slow disk waits on a loaded machine exceed the defaults (5 s and 10 s). Both projects inherit these.
    testTimeout: 30_000,
    hookTimeout: 60_000,
    projects: [
      {
        test: {
          name: 'default',
          exclude: [...configDefaults.exclude, PGLITE_TESTS],
          sequence: { groupOrder: 0 },
        },
      },
      {
        test: {
          name: 'pglite',
          include: [PGLITE_TESTS],
          fileParallelism: false,
          sequence: { groupOrder: 1 },
        },
      },
    ],
  },
});
