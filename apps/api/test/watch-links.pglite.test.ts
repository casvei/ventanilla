import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { pgliteDb, type Db } from '../src/adapters/postgres/db.ts';
import { migrate } from '../src/adapters/postgres/migrate.ts';
import { runCli } from '../src/cli.ts';
import { emptySchema, PGLITE_TIMEOUT_MS, startPglite } from './pglite.ts';
import { noticesAcrossRuns } from './summary-scenarios.ts';
import { changesAndConfirmations, loadDuringRun, longSequence } from './watch-scenarios.ts';

let pglite: PGlite;
let db: Db;

beforeAll(async () => {
  pglite = await startPglite();
}, PGLITE_TIMEOUT_MS);

afterAll(async () => {
  if (pglite && !pglite.closed) await pglite.close();
});

beforeEach(async () => {
  await emptySchema(pglite);
  db = pgliteDb(pglite);
  await migrate(db);
});

describe('the watch of links on PostgreSQL', () => {
  test('#83 AC-12: each change of content is a cause of its own', async () => {
    await changesAndConfirmations(db);
  });

  test.each([
    ['checked', 'another url'],
    ['beforeRecord', 'another url'],
    ['checked', 'removed'],
    ['beforeRecord', 'removed'],
  ] as const)('#83 AC-13: a load at %s, node %s', async (moment, change) => {
    await loadDuringRun(db, moment, change);
  });

  test('#83 AC-15: runs over one database give the results of the runs in memory', async () => {
    const inDatabase = await longSequence(db);
    const inMemory = await longSequence();
    expect(inDatabase.results).toEqual(inMemory.results);
    expect(inDatabase.observed).toEqual(inMemory.observed);
  });

  test('#83 AC-15: db:audit prints OK and the tables hold no text of the pages', async () => {
    const { world } = await longSequence(db);
    const { rows: tables } = await db.query<{ name: string }>(
      `select table_name as name from information_schema.tables
        where table_schema = current_schema()`,
    );
    for (const { name } of tables) {
      const { rows } = await db.query<{ row: string }>(
        `select to_jsonb(t)::text as row from "${name}" t`,
      );
      expect(rows.filter(({ row }) => /First text|Second text|for maintenance/.test(row))).toEqual(
        [],
      );
    }
    const result = await runCli(['db:audit'], {
      env: {},
      clock: world.clock,
      transport: world.transport,
      connect: async () => ({ db, close: async () => {} }),
    });
    expect(result).toMatchObject({ exitCode: 0, stderr: '' });
    expect(result.stdout.trim().split('\n').at(-1)).toBe('OK');
  });
});

describe('the notices of the watch on PostgreSQL', () => {
  test('#84 AC-9: a sent notice is not repeated and a failed one is sent, as in memory', async () => {
    const inDatabase = await noticesAcrossRuns(db);
    const inMemory = await noticesAcrossRuns();
    expect(inDatabase.sent).toEqual(inMemory.sent);
  });

  test('#84 AC-9: db:audit prints OK over the stored keys and lifts', async () => {
    const { world } = await noticesAcrossRuns(db);
    const result = await runCli(['db:audit'], {
      env: {},
      clock: world.clock,
      transport: world.transport,
      connect: async () => ({ db, close: async () => {} }),
    });
    expect(result).toMatchObject({ exitCode: 0, stderr: '' });
    expect(result.stdout.trim().split('\n').at(-1)).toBe('OK');
  });
});
