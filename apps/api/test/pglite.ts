import { PGlite } from '@electric-sql/pglite';

// One in-memory PostgreSQL inside the test process. Only `*.pglite.test.ts` files may import this.
export const PGLITE_TIMEOUT_MS = 60_000;

export const startPglite = (): Promise<PGlite> => PGlite.create();

// Gives a test case an empty schema: nothing an earlier case created is visible.
export const emptySchema = async (db: PGlite): Promise<void> => {
  await db.exec('drop schema if exists case_schema cascade; create schema case_schema;');
  await db.exec('set search_path to case_schema');
};
