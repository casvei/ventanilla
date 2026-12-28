import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { PGLITE_TIMEOUT_MS, startPglite } from './pglite.ts';

let db: PGlite;

beforeAll(async () => {
  db = await startPglite();
  await db.exec(`
    CREATE TABLE edge (parent text NOT NULL, child text NOT NULL);
    INSERT INTO edge VALUES ('a', 'b'), ('b', 'c'), ('c', 'd'), ('x', 'y');
  `);
}, PGLITE_TIMEOUT_MS);

afterAll(async () => {
  if (db && !db.closed) await db.close();
});

test('AC-7: a recursive query returns the right rows', async () => {
  const { rows } = await db.query(
    `WITH RECURSIVE reach(id) AS (
       SELECT $1::text
       UNION
       SELECT edge.child FROM edge JOIN reach ON edge.parent = reach.id
     )
     SELECT id FROM reach ORDER BY id`,
    ['a'],
  );
  expect(rows).toEqual([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]);
});

test('AC-7: a rolled back transaction leaves no row', async () => {
  await db.transaction(async (tx) => {
    await tx.query("INSERT INTO edge VALUES ('rolled', 'back')");
    await tx.rollback();
  });
  const { rows } = await db.query("SELECT * FROM edge WHERE parent = 'rolled'");
  expect(rows).toEqual([]);
});

test('AC-7: the instance closes', async () => {
  await db.close();
  expect(db.closed).toBe(true);
});
