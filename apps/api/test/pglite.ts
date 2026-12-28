import { PGlite } from '@electric-sql/pglite';

// One in-memory PostgreSQL inside the test process. Only `*.pglite.test.ts` files may import this.
export const PGLITE_TIMEOUT_MS = 60_000;

export const startPglite = (): Promise<PGlite> => PGlite.create();
