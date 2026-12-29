import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import {
  createPostgresGraph,
  createPostgresObservations,
  migrate,
  pgliteDb,
  type Db,
} from '../src/index.ts';
import { emptySchema, PGLITE_TIMEOUT_MS, startPglite } from './pglite.ts';

const MIGRATIONS = new URL('../migrations/', import.meta.url);
const TABLES = [
  'edges',
  'graph_meta',
  'host_access',
  'nodes',
  'source_cache',
  'source_fingerprints',
  'variables',
];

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
});

const files = (): string[] =>
  readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith('.sql'))
    .sort();

const sha256 = (file: string): string =>
  createHash('sha256').update(readFileSync(new URL(file, MIGRATIONS))).digest('hex');

const tables = async (): Promise<string[]> => {
  const { rows } = await db.query<{ table_name: string }>(
    'select table_name from information_schema.tables where table_schema = current_schema()',
  );
  return rows.map((row) => row.table_name).sort();
};

const records = async (): Promise<Record<string, unknown>[]> =>
  (await db.query<Record<string, unknown>>('select * from schema_migrations')).rows;

interface Column {
  name: string;
  type: string;
  nullable: string;
}

const columns = async (table: string): Promise<Column[]> =>
  (
    await db.query<Column>(
      `select column_name as name, data_type as type, is_nullable as nullable
         from information_schema.columns
        where table_schema = current_schema() and table_name = $1
        order by ordinal_position`,
      [table],
    )
  ).rows;

// The column lists of the primary key and unique constraints of a table.
const keys = async (table: string): Promise<string[]> => {
  const { rows } = await db.query<{ cols: string }>(
    `select string_agg(a.attname, ',' order by a.attname) as cols
       from pg_index i
       join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
      where i.indrelid = $1::regclass and i.indisunique
      group by i.indexrelid`,
    [table],
  );
  return rows.map((row) => row.cols);
};

// The columns of a table that reference nodes.
const nodeReferences = async (table: string): Promise<string[]> => {
  const { rows } = await db.query<{ name: string }>(
    `select a.attname as name
       from pg_constraint c
       join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
      where c.contype = 'f' and c.conrelid = $1::regclass and c.confrelid = 'nodes'::regclass`,
    [table],
  );
  return rows.map((row) => row.name);
};

describe('AC-1: migrate', () => {
  test('applies the files in name order and records name and SHA-256', async () => {
    await migrate(db);
    expect(await tables()).toEqual(expect.arrayContaining([...TABLES, 'schema_migrations']));
    const applied = await records();
    expect(files()[0]).toBe('0001_initial.sql');
    expect(applied).toHaveLength(files().length);
    for (const file of files()) {
      const record = applied.find((row) => Object.values(row).includes(file));
      expect(Object.values(record ?? {}), `record of ${file}`).toContain(sha256(file));
    }
  });

  test('applies nothing on a second run', async () => {
    await migrate(db);
    const first = await records();
    await migrate(db);
    expect(await records()).toEqual(first);
  });

  test('throws an error that names an applied file whose checksum changed', async () => {
    await migrate(db);
    const file = files()[0];
    const [record] = await records();
    const column = Object.keys(record).find((key) => record[key] === sha256(file));
    expect(column, 'the column that holds the checksum').toBeDefined();
    await db.query(`update schema_migrations set "${column}" = $1`, ['0'.repeat(64)]);
    await expect(migrate(db)).rejects.toThrow(file);
  });

  // A table that already exists makes the first file fail wherever it creates it.
  test.each(TABLES)('a file that fails on %s leaves no table and no record', async (taken) => {
    await db.exec(`create table ${taken} (unrelated int)`);
    await expect(migrate(db)).rejects.toThrow();
    const left = await tables();
    expect(left.filter((table) => table !== 'schema_migrations')).toEqual([taken]);
    if (left.includes('schema_migrations')) expect(await records()).toEqual([]);
  });
});

describe('AC-3: observed tables', () => {
  test('source_fingerprints has one row per node, url, locator and content_hash', async () => {
    await migrate(db);
    const found = await columns('source_fingerprints');
    expect(found).toHaveLength(6);
    expect(found.map((column) => column.name)).toEqual(
      expect.arrayContaining(['url', 'locator', 'content_hash']),
    );
    expect(found.filter((column) => column.type.startsWith('timestamp'))).toHaveLength(2);
    expect(await nodeReferences('source_fingerprints')).toEqual(['node']);
    expect(await keys('source_fingerprints')).toEqual(['content_hash,locator,node,url']);
  });

  test('source_fingerprints keeps two hashes of one node, each with its first and last time seen', async () => {
    await migrate(db);
    await db.query(
      `insert into nodes (id, position, type, fields) values ('a', 0, 'Invented', '{}')`,
    );
    const see = (hash: string, at: string) =>
      db.query(
        `insert into source_fingerprints
         values ('a', 'https://example.org/a', 'page', $1, $2::timestamptz, $2::timestamptz)
         on conflict (node, url, locator, content_hash) do update
         set last_seen_at = excluded.last_seen_at`,
        [hash, at],
      );
    await see('old', '2026-01-01T00:00:00Z');
    await see('old', '2026-01-02T00:00:00Z');
    await see('new', '2026-01-03T00:00:00Z');
    const { rows } = await db.query(
      `select content_hash, first_seen_at, last_seen_at
         from source_fingerprints order by first_seen_at`,
    );
    expect(rows).toEqual([
      {
        content_hash: 'old',
        first_seen_at: new Date('2026-01-01T00:00:00Z'),
        last_seen_at: new Date('2026-01-02T00:00:00Z'),
      },
      {
        content_hash: 'new',
        first_seen_at: new Date('2026-01-03T00:00:00Z'),
        last_seen_at: new Date('2026-01-03T00:00:00Z'),
      },
    ]);
  });
});

describe('#81: the observations migration', () => {
  // The schema as it was, with a graph in it: `a` needs `o`.
  const before = async () => {
    await db.exec('create table schema_migrations (name text primary key, checksum text not null)');
    for (const file of ['0001_initial.sql', '0002_source_cache_source_url.sql']) {
      await db.exec(readFileSync(new URL(file, MIGRATIONS), 'utf8'));
      await db.query('insert into schema_migrations (name, checksum) values ($1, $2)', [
        file,
        sha256(file),
      ]);
    }
    await db.exec(`
      insert into graph_meta (graph_version) values ('1.0.0');
      insert into nodes (id, position, type, url, locator, status, fields) values
        ('o', 0, 'Invented', 'https://example.org/o', 'page', 'ok', '{}'),
        ('a', 1, 'Invented', 'https://example.org/a', 'page', 'ok', '{}');
      insert into edges values (0, 'a', 'needs', 'o', '{}');`);
  };

  const graphRows = async () => ({
    nodes: (await db.query('select * from nodes order by position')).rows,
    edges: (await db.query('select * from edges order by position')).rows,
  });

  const observation = {
    node: 'o',
    pointer: { url: 'https://example.org/o', locator: 'page' },
    status: 'needs_review' as const,
    cause: 'source_changed',
    reason: 'zone_missing',
    observed_at: new Date('2026-03-02T12:00:00.000Z'),
  };

  test('#81 AC-1: one new file replaces observed_status and keeps the loaded graph', async () => {
    await before();
    const loaded = await graphRows();
    await migrate(db);
    expect(files().filter((name) => /^0003_.*\.sql$/.test(name))).toHaveLength(1);
    expect(await records()).toHaveLength(files().length);
    for (const table of await tables()) {
      const names = (await columns(table)).map((column) => column.name).sort();
      expect(names.join(), table).not.toBe('node,observed_at,reason,status');
    }
    expect(await graphRows()).toEqual(loaded);
  });

  test('#81 AC-1: needs_review waits for a load that brings the directions', async () => {
    await before();
    await migrate(db);
    const graph = createPostgresGraph(db);
    const observations = createPostgresObservations(db);
    await expect(observations.record(observation)).rejects.toThrow();
    expect(await observations.list()).toEqual([]);

    const node = (id: string) => ({
      id,
      type: 'Invented',
      title: id,
      description: id,
      url: `https://example.org/${id}`,
      locator: 'page',
      scope: 'state',
      status: 'ok',
    });
    await graph.loadGraph(
      {
        graph_version: '1.0.0',
        nodes: [node('o'), node('a')],
        edges: [{ from: 'a', type: 'needs', to: 'o' }],
        variables: [],
      },
      { needs: 'target_to_source' },
    );
    await observations.record(observation);
    expect(await observations.list()).toStrictEqual([observation]);
    expect((await graph.getNode('a'))?.status).toBe('needs_review');
  });
});

describe('AC-4: cache tables', () => {
  test('expiry times are not null and source_cache is unlogged', async () => {
    await migrate(db);
    const nullable = async (table: string, name: string) =>
      (await columns(table)).find((column) => column.name === name)?.nullable;
    expect(await nullable('source_cache', 'expires_at')).toBe('NO');
    expect(await nullable('host_access', 'robots_expires_at')).toBe('NO');
    const { rows } = await db.query(
      "select relpersistence from pg_class where oid = 'source_cache'::regclass",
    );
    expect(rows).toEqual([{ relpersistence: 'u' }]);
  });

  test('source_cache is keyed by url and locator, host_access by host', async () => {
    await migrate(db);
    expect((await columns('source_cache')).map((column) => column.name).sort()).toEqual(
      ['content_hash', 'expires_at', 'fetched_at', 'locator', 'source_url', 'text', 'url'],
    );
    expect((await columns('host_access')).map((column) => column.name).sort()).toEqual(
      ['host', 'next_slot_at', 'robots_body', 'robots_expires_at'],
    );
    expect(await keys('source_cache')).toEqual(['locator,url']);
    expect(await keys('host_access')).toEqual(['host']);
    expect(await nodeReferences('source_cache')).toEqual([]);
  });
});
