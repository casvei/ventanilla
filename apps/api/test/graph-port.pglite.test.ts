import { createHash, randomUUID } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PGlite } from '@electric-sql/pglite';
import {
  loadGraph as readGraph,
  parseVocabulary,
  type ModelEdge,
  type ModelNode,
} from '@ventanilla/graph-schema';
import { PathError, subgraphFor, type PathGraph } from '@ventanilla/path';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import {
  createMemoryGraph,
  createMemoryHostAccess,
  createPostgresGraph,
  createPostgresHostAccess,
  migrate,
  pgDb,
  pgliteDb,
  type Db,
  type GraphPort,
  type HostAccess,
  type SourceText,
  type Transport,
} from '../src/index.ts';
import { createMemorySourceCache } from '../src/adapters/memory/source-cache.ts';
import { createPostgresSourceCache, purgeExpired } from '../src/adapters/postgres/source-cache.ts';
import { runCli } from '../src/cli.ts';
import type { SourceCachePort } from '../src/ports/source-cache.ts';
import { emptySchema, PGLITE_TIMEOUT_MS, startPglite } from './pglite.ts';

const GRAPH = new URL('../../../graph/', import.meta.url);
const SERVER = process.env.TEST_DATABASE_URL;
const INJECTION = "'); drop table nodes; --";

let pglite: PGlite;
let seed: PathGraph;

beforeAll(async () => {
  pglite = await startPglite();
  const loaded = await readGraph(fileURLToPath(GRAPH));
  const vocabulary = parseVocabulary(readFileSync(new URL('vocabulary.yaml', GRAPH), 'utf8'));
  if (!loaded.ok || !vocabulary.ok) throw new Error('graph/ does not load');
  seed = { ...loaded.model, graph_version: vocabulary.registry.graph_version };
}, PGLITE_TIMEOUT_MS);

afterAll(async () => {
  if (pglite && !pglite.closed) await pglite.close();
});

const node = (id: string, type: string, extra: Record<string, string> = {}): ModelNode => ({
  id,
  type,
  title: `Title of ${id}`,
  description: `Description of ${id}`,
  url: `https://example.org/${id}`,
  locator: 'page',
  scope: 'state',
  status: 'ok',
  ...extra,
});

const edge = (from: string, type: string, to: string): ModelEdge => ({ from, type, to });

const graphOf = (nodes: ModelNode[], edges: ModelEdge[] = []): PathGraph => ({
  graph_version: '1.0.0',
  nodes,
  edges,
  variables: [],
});

// Edges are deliberately not in alphabetical order.
const small = (): PathGraph =>
  graphOf(
    [node('a', 'Invented'), node('b', 'Invented'), node('c', 'Invented')],
    [
      edge('a', 'second', 'c'),
      edge('b', 'first', 'c'),
      edge('a', 'first', 'b'),
      edge('a', 'second', 'b'),
    ],
  );

const procedures = (graph: PathGraph): string[] =>
  graph.nodes.filter((n) => n.type === 'Procedure').map((n) => n.id);

const without = (graph: PathGraph, id: string): PathGraph => ({
  ...graph,
  nodes: graph.nodes.filter((n) => n.id !== id),
  edges: graph.edges.filter((e) => e.from !== id && e.to !== id),
});

// Everything the port can tell about the nodes and outgoing edges of `graph`.
async function readBack(port: GraphPort, graph: PathGraph) {
  const nodes: (ModelNode | undefined)[] = [];
  const edges: ModelEdge[] = [];
  for (const { id } of graph.nodes) {
    nodes.push(await port.getNode(id));
    edges.push(...(await port.neighbors(id)).map((neighbor) => neighbor.edge));
  }
  return { nodes, edges };
}

const expected = (graph: PathGraph) => ({
  nodes: graph.nodes,
  edges: graph.nodes.flatMap(({ id }) => graph.edges.filter((e) => e.from === id)),
});

const outcome = (run: () => PathGraph): { graph: PathGraph } | { code: string } => {
  try {
    return { graph: run() };
  } catch (error) {
    if (!(error instanceof PathError)) throw error;
    return { code: error.code };
  }
};

// The behaviour every adapter shares. `open` gives an empty store.
function contract(open: () => Promise<GraphPort>): void {
  let port: GraphPort;
  beforeEach(async () => {
    port = await open();
  });

  const rejectsAsUnknown = async (id: string) => {
    const result = port.subgraph(id);
    await expect(result).rejects.toBeInstanceOf(PathError);
    await expect(result).rejects.toMatchObject({ code: 'unknown_procedure' });
  };

  test('AC-7: before the first load there is nothing', async () => {
    expect(await port.getNode('a')).toBeUndefined();
    expect(await port.neighbors('a')).toEqual([]);
    await rejectsAsUnknown('a');
  });

  test('AC-7: getNode gives the node or undefined', async () => {
    await port.loadGraph(small());
    expect(await port.getNode('b')).toStrictEqual(small().nodes[1]);
    expect(await port.getNode('nowhere')).toBeUndefined();
  });

  test('AC-7: neighbors filters by relation and direction, in the order of the edges', async () => {
    const graph = small();
    const [a, b, c] = graph.nodes;
    const [ac, bc, ab, ab2] = graph.edges;
    await port.loadGraph(graph);
    expect(await port.neighbors('a')).toStrictEqual([
      { edge: ac, node: c },
      { edge: ab, node: b },
      { edge: ab2, node: b },
    ]);
    expect(await port.neighbors('a', 'second')).toStrictEqual([
      { edge: ac, node: c },
      { edge: ab2, node: b },
    ]);
    expect(await port.neighbors('c', undefined, 'in')).toStrictEqual([
      { edge: ac, node: a },
      { edge: bc, node: b },
    ]);
    expect(await port.neighbors('b', 'first', 'in')).toStrictEqual([{ edge: ab, node: a }]);
    expect(await port.neighbors('c', 'first', 'out')).toEqual([]);
    expect(await port.neighbors('nowhere')).toEqual([]);
    expect(await port.neighbors('nowhere', undefined, 'in')).toEqual([]);
  });

  test('AC-2: an invented type and an invented field survive a round trip', async () => {
    const graph = graphOf(
      [node('x', 'Zeppelin', { altitude: 'high' }), node('y', 'Zeppelin', { reviewer: 'r' })],
      [{ from: 'x', type: 'tows', to: 'y', rope: 'long' }],
    );
    await port.loadGraph(graph);
    expect(await readBack(port, graph)).toStrictEqual(expected(graph));
  });

  test('AC-5: a title with SQL in it survives a round trip', async () => {
    const graph = graphOf([node('a', 'Invented', { title: INJECTION })]);
    await port.loadGraph(graph);
    expect(await port.getNode('a')).toStrictEqual(graph.nodes[0]);
  });

  test('AC-6: the seed reads back as it was loaded', async () => {
    await port.loadGraph(seed);
    expect(await readBack(port, seed)).toStrictEqual(expected(seed));
    const variables = new Map<string, unknown>();
    for (const id of procedures(seed)) {
      for (const v of (await port.subgraph(id)).variables) variables.set(v.id, v);
    }
    expect(variables.size).toBeGreaterThan(0);
    for (const [id, v] of variables) {
      expect(v).toStrictEqual(seed.variables.find((declared) => declared.id === id));
    }
  });

  test('AC-6: loading twice changes nothing', async () => {
    await port.loadGraph(seed);
    await port.loadGraph(seed);
    expect(await readBack(port, seed)).toStrictEqual(expected(seed));
  });

  test('AC-6: loading without a node removes it and its edges', async () => {
    const removed = seed.edges[0].to;
    const smaller = without(seed, removed);
    await port.loadGraph(seed);
    await port.loadGraph(smaller);
    expect(await port.getNode(removed)).toBeUndefined();
    expect(await port.neighbors(removed, undefined, 'in')).toEqual([]);
    expect(await readBack(port, smaller)).toStrictEqual(expected(smaller));
  });

  test('AC-6: a load that fails half way leaves the previous graph', async () => {
    const previous = small();
    await port.loadGraph(previous);
    const broken = graphOf(
      [node('a', 'Invented', { title: 'Changed' }), node('d', 'Invented')],
      [edge('a', 'first', 'd'), edge('a', 'first', 'nowhere')],
    );
    await expect(port.loadGraph(broken)).rejects.toThrow();
    expect(await port.getNode('d')).toBeUndefined();
    expect(await readBack(port, previous)).toStrictEqual(expected(previous));
  });

  test('AC-8: subgraph equals subgraphFor for every procedure of the seed', async () => {
    await port.loadGraph(seed);
    expect(procedures(seed).length).toBeGreaterThan(0);
    for (const id of procedures(seed)) {
      expect(await port.subgraph(id), id).toStrictEqual(subgraphFor(seed, id));
    }
  });

  test('AC-8: subgraph ends on a cycle of steps', async () => {
    const graph = graphOf(
      [node('p', 'Procedure'), node('s', 'Step'), node('t', 'Step')],
      [
        edge('p', 'has_step', 's'),
        edge('p', 'has_step', 't'),
        edge('s', 'precedes', 't'),
        edge('t', 'precedes', 's'),
      ],
    );
    await port.loadGraph(graph);
    expect(await port.subgraph('p')).toStrictEqual(subgraphFor(graph, 'p'));
  });

  test('AC-8: subgraph ends on a cycle of procedures, as subgraphFor does', async () => {
    const graph = graphOf(
      [node('p', 'Procedure'), node('q', 'Procedure')],
      [edge('p', 'requires', 'q'), edge('q', 'requires', 'p')],
    );
    await port.loadGraph(graph);
    const reference = outcome(() => subgraphFor(graph, 'p'));
    if ('graph' in reference) {
      expect(await port.subgraph('p')).toStrictEqual(reference.graph);
    } else {
      await expect(port.subgraph('p')).rejects.toMatchObject(reference);
    }
  });

  test('AC-8: an unknown id and a node that is not a procedure are rejected', async () => {
    await port.loadGraph(seed);
    await rejectsAsUnknown('nowhere');
    await rejectsAsUnknown(seed.nodes.find((n) => n.type !== 'Procedure')!.id);
  });
}

// Fills every column of an observed table, whatever its name, for one node.
async function observe(db: Db, table: string, nodeId: string): Promise<void> {
  const { rows } = await db.query<{ name: string; type: string; references: boolean }>(
    `select a.attname as name, format_type(a.atttypid, null) as type,
            exists (select 1 from pg_constraint c
                     where c.conrelid = a.attrelid and c.contype = 'f'
                       and a.attnum = any(c.conkey)) as references
       from pg_attribute a
      where a.attrelid = $1::regclass and a.attnum > 0 and not a.attisdropped
      order by a.attnum`,
    [table],
  );
  const values = rows.map((column) => {
    if (column.references) return nodeId;
    return column.type.startsWith('timestamp') ? '2026-01-01T00:00:00Z' : 'ok';
  });
  await db.query(
    `insert into ${table} (${rows.map((column) => `"${column.name}"`).join(', ')})
     values (${rows.map((_, i) => `$${i + 1}`).join(', ')})`,
    values,
  );
}

// What only the PostgreSQL adapter shows. `open` gives an empty, migrated database.
function postgres(open: () => Promise<Db>): void {
  const OBSERVED = ['observed_status', 'source_fingerprints'];
  let db: Db;
  let port: GraphPort;
  beforeEach(async () => {
    db = await open();
    port = createPostgresGraph(db);
  });

  const rows = async (sql: string) => (await db.query<Record<string, unknown>>(sql)).rows;
  const counts = async () => {
    const found: Record<string, unknown> = {};
    for (const table of ['nodes', 'edges', 'variables', 'graph_meta']) {
      found[table] = (await rows(`select count(*)::int as n from ${table}`))[0].n;
    }
    return found;
  };
  const snapshot = async (table: string) =>
    (await rows(`select * from ${table}`)).map((row) => JSON.stringify(row)).sort();

  test('AC-6: rows keep the order of the graph, variables included', async () => {
    const graph: PathGraph = {
      ...seed,
      variables: [
        ...seed.variables,
        { id: 'zz-choice', question: 'Which?', type: 'enum', values: ['b', 'a'] },
        { id: 'aa-flag', question: 'Really?', type: 'boolean' },
      ],
    };
    await port.loadGraph(graph);
    expect((await rows('select id from nodes order by position')).map((r) => r.id)).toEqual(
      graph.nodes.map((n) => n.id),
    );
    expect(await rows('select source, type, target from edges order by position')).toEqual(
      graph.edges.map((e) => ({ source: e.from, type: e.type, target: e.to })),
    );
    const variables = await rows('select id, fields from variables order by position');
    expect(
      variables.map((r) => ({ id: r.id, ...(r.fields as Record<string, unknown>) })),
    ).toStrictEqual(graph.variables);
  });

  test('AC-6: loading twice leaves the same row counts', async () => {
    await port.loadGraph(seed);
    const first = await counts();
    expect(first).toEqual({
      nodes: seed.nodes.length,
      edges: seed.edges.length,
      variables: seed.variables.length,
      graph_meta: 1,
    });
    await port.loadGraph(seed);
    expect(await counts()).toEqual(first);
  });

  test('AC-6: observed rows of the nodes that stay are kept', async () => {
    const removed = seed.edges[0].to;
    const kept = seed.edges[0].from;
    await port.loadGraph(seed);
    const stays: Record<string, string[]> = {};
    for (const table of OBSERVED) {
      await observe(db, table, kept);
      stays[table] = await snapshot(table);
      await observe(db, table, removed);
    }
    await port.loadGraph(without(seed, removed));
    for (const table of OBSERVED) expect(await snapshot(table), table).toEqual(stays[table]);
  });

  test('AC-6: a load that fails keeps the observed rows', async () => {
    await port.loadGraph(small());
    for (const table of OBSERVED) await observe(db, table, 'c');
    const before = await snapshot('observed_status');
    await expect(
      port.loadGraph(graphOf([node('a', 'Invented')], [edge('a', 'first', 'nowhere')])),
    ).rejects.toThrow();
    expect(await snapshot('observed_status')).toEqual(before);
  });

  test('AC-5: no value is written into the SQL text', async () => {
    const sent: string[] = [];
    const recording = (inner: Db): Db => ({
      query: <T>(sql: string, params?: unknown[]) => {
        sent.push(sql);
        return inner.query<T>(sql, params);
      },
      exec: (sql) => {
        sent.push('exec');
        return inner.exec(sql);
      },
      transaction: (run) => inner.transaction((tx) => run(recording(tx))),
    });
    const spied = createPostgresGraph(recording(db));
    const id = 'marker-id';
    await spied.loadGraph(graphOf([node(id, 'Procedure', { title: INJECTION })]));
    await spied.getNode(id);
    await spied.neighbors(id, 'marker-relation', 'in');
    await spied.subgraph(id);
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.filter((sql) => sql === 'exec' || /marker-|drop table/.test(sql))).toEqual([]);
  });
}

// `graph load` against the database that `openEmpty` gives: no tables, not even the migrations'.
function graphLoad(openEmpty: () => Promise<Db>): void {
  // Its own block: the hook below must not reach the other cases.
  describe('graph load', () => {
    let db: Db;
    let opened: number;
    let closed: number;
    beforeEach(async () => {
      db = await openEmpty();
      opened = 0;
      closed = 0;
    });

    const run = (...args: string[]) =>
      runCli(['graph', 'load', ...args], {
        transport: async () => {
          throw new Error('no request expected');
        },
        env: {},
        clock: { now: () => new Date(0), sleep: async () => {} },
        connect: async () => {
          opened += 1;
          return {
            db,
            close: async () => {
              closed += 1;
            },
          };
        },
      });

    const counts = async () => {
      const found: Record<string, number> = {};
      for (const table of ['nodes', 'edges', 'variables', 'graph_meta', 'schema_migrations']) {
        const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from ${table}`);
        found[table] = rows[0].n;
      }
      return found;
    };

    const loadedLine = () =>
      `Loaded graph 1.0.0: 85 nodes, 108 edges, ${seed.variables.length} variables\n`;

    test('AC-1: an empty database is migrated and loaded, and a second run changes nothing', async () => {
      const first = await run();
      expect(first).toEqual({ exitCode: 0, stdout: loadedLine(), stderr: '' });
      const after = await counts();
      expect(after).toMatchObject({
        nodes: seed.nodes.length,
        edges: seed.edges.length,
        variables: seed.variables.length,
        graph_meta: 1,
      });

      expect(await run()).toEqual(first);
      expect(await counts()).toEqual(after);
      expect({ opened, closed }).toEqual({ opened: 2, closed: 2 });
    });

    test('AC-1: the default graph does not depend on the current directory', async () => {
      const elsewhere = mkdtempSync(join(tmpdir(), 'ventanilla-cwd-'));
      const before = process.cwd();
      try {
        process.chdir(elsewhere);
        expect(await run()).toEqual({ exitCode: 0, stdout: loadedLine(), stderr: '' });
      } finally {
        process.chdir(before);
        rmSync(elsewhere, { recursive: true, force: true });
      }
    });

    test('AC-1: --graph loads the named directory', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'ventanilla-graph-'));
      try {
        cpSync(fileURLToPath(GRAPH), dir, { recursive: true });
        const vocabulary = join(dir, 'vocabulary.yaml');
        writeFileSync(vocabulary, readFileSync(vocabulary, 'utf8').replace('1.0.0', '9.8.7'));
        const result = await run('--graph', dir);
        expect(result).toEqual({
          exitCode: 0,
          stdout: loadedLine().replace('1.0.0', '9.8.7'),
          stderr: '',
        });
        const { rows } = await db.query('select graph_version from graph_meta');
        expect(rows).toEqual([{ graph_version: '9.8.7' }]);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });
}

describe('AC-10: in-memory adapter', () => {
  contract(async () => createMemoryGraph());
});

describe('AC-10: PostgreSQL adapter on PGlite', () => {
  const open = async (): Promise<Db> => {
    await emptySchema(pglite);
    const db = pgliteDb(pglite);
    await migrate(db);
    return db;
  };
  contract(async () => createPostgresGraph(await open()));
  postgres(open);
  graphLoad(async () => {
    await emptySchema(pglite);
    return pgliteDb(pglite);
  });
  sourceCache(async () => {
    const db = await open();
    await createPostgresGraph(db).loadGraph(small());
    return createPostgresSourceCache(db);
  });
  sourceRows(open);
  readSourceCommand(open);
});

describe.skipIf(!SERVER)('AC-10: PostgreSQL adapter on a real server', () => {
  const schema = `contract_${randomUUID().replaceAll('-', '')}`;
  let pool: Pool;

  beforeAll(() => {
    pool = new Pool({ connectionString: SERVER, options: `-c search_path=${schema}` });
  });

  // Runs also when a case fails.
  afterAll(async () => {
    try {
      await pool.query(`drop schema if exists ${schema} cascade`);
    } finally {
      await pool.end();
    }
  });

  const open = async (): Promise<Db> => {
    await pool.query(`drop schema if exists ${schema} cascade`);
    await pool.query(`create schema ${schema}`);
    const db = pgDb(pool);
    await migrate(db);
    return db;
  };
  contract(async () => createPostgresGraph(await open()));
  postgres(open);
  sourceCache(async () => {
    const db = await open();
    await createPostgresGraph(db).loadGraph(small());
    return createPostgresSourceCache(db);
  });
  sourceRows(open);
  readSourceCommand(open);
  graphLoad(async () => {
    await pool.query(`drop schema if exists ${schema} cascade`);
    await pool.query(`create schema ${schema}`);
    return pgDb(pool);
  });
});

// The behaviour every HostAccess shares. `open` gives an empty store.
function hostAccess(open: () => Promise<HostAccess>): void {
  const now = new Date('2026-03-02T12:00:00.000Z');
  const after = (ms: number) => new Date(now.getTime() + ms);
  const far = after(3_600_000);
  let hosts: HostAccess;
  beforeEach(async () => {
    hosts = await open();
  });

  test('AC-4: slots of a host are spaced by the interval', async () => {
    expect(await hosts.reserve('a.example', now, 1000, far)).toStrictEqual({ at: now });
    expect(await hosts.reserve('a.example', now, 5000, far)).toStrictEqual({ at: after(1000) });
    expect(await hosts.reserve('a.example', now, 1000, far)).toStrictEqual({ at: after(6000) });
    expect(await hosts.reserve('a.example', after(60_000), 1000, far)).toStrictEqual({
      at: after(60_000),
    });
  });

  test('AC-4: two hosts do not share slots', async () => {
    await hosts.reserve('a.example', now, 1000, far);
    expect(await hosts.reserve('b.example', now, 1000, far)).toStrictEqual({ at: now });
  });

  test('AC-4: two reservations at once get different slots', async () => {
    const slots = await Promise.all([
      hosts.reserve('a.example', now, 1000, far),
      hosts.reserve('a.example', now, 1000, far),
    ]);
    expect(slots.map((slot) => slot.at.getTime() - now.getTime()).sort((a, b) => a - b)).toEqual([
      0, 1000,
    ]);
  });

  test('AC-5: a slot after `latest` is full and changes nothing', async () => {
    await hosts.reserve('a.example', now, 1000, far);
    expect(await hosts.reserve('a.example', now, 1000, after(999))).toStrictEqual({
      full: true,
      at: after(1000),
    });
    expect(await hosts.reserve('a.example', now, 1000, after(1000))).toStrictEqual({
      at: after(1000),
    });
  });

  test('AC-5: the first slot of a host respects `latest` too', async () => {
    expect(await hosts.reserve('a.example', now, 1000, after(-1))).toStrictEqual({
      full: true,
      at: now,
    });
    expect(await hosts.reserve('a.example', now, 1000, far)).toStrictEqual({ at: now });
  });

  test('AC-3: robots.txt is kept per host with its expiry', async () => {
    expect(await hosts.robots('a.example')).toBeUndefined();
    await hosts.saveRobots('a.example', INJECTION, far);
    expect(await hosts.robots('a.example')).toStrictEqual({ body: INJECTION, expiresAt: far });
    await hosts.saveRobots('a.example', '', after(1));
    expect(await hosts.robots('a.example')).toStrictEqual({ body: '', expiresAt: after(1) });
    expect(await hosts.robots('b.example')).toBeUndefined();
  });

  test('AC-4: saving robots.txt and reserving do not undo each other', async () => {
    await hosts.saveRobots('a.example', 'first', far);
    expect(await hosts.reserve('a.example', now, 1000, far)).toStrictEqual({ at: now });
    await hosts.saveRobots('a.example', 'second', far);
    expect(await hosts.reserve('a.example', now, 1000, far)).toStrictEqual({ at: after(1000) });
    expect(await hosts.robots('a.example')).toStrictEqual({ body: 'second', expiresAt: far });
  });
}

describe('AC-4: in-memory host access', () => {
  hostAccess(async () => createMemoryHostAccess());
});

describe('AC-4: PostgreSQL host access on PGlite', () => {
  const open = async (): Promise<Db> => {
    await emptySchema(pglite);
    const db = pgliteDb(pglite);
    await migrate(db);
    return db;
  };
  hostAccess(async () => createPostgresHostAccess(await open()));

  test('AC-4: a slot is reserved with a single SQL statement', async () => {
    const db = await open();
    const sent: string[] = [];
    const hosts = createPostgresHostAccess({
      query: <T>(sql: string, params?: unknown[]) => {
        sent.push(sql);
        return db.query<T>(sql, params);
      },
      exec: async () => {
        sent.push('exec');
      },
      transaction: async () => {
        throw new Error('one statement needs no transaction');
      },
    });
    const now = new Date('2026-03-02T12:00:00.000Z');
    const far = new Date('2026-03-02T13:00:00.000Z');
    for (let i = 0; i < 2; i++) {
      sent.length = 0;
      await hosts.reserve('a.example', now, 1000, far);
      expect(sent.length).toBe(1);
      expect(sent[0]).toMatch(
        /insert[\s\S]+on conflict[\s\S]+do update[\s\S]+where[\s\S]+returning/i,
      );
    }
  });
});

describe.skipIf(!SERVER)('AC-4: PostgreSQL host access on a real server', () => {
  const schema = `hosts_${randomUUID().replaceAll('-', '')}`;
  let pool: Pool;

  beforeAll(() => {
    pool = new Pool({ connectionString: SERVER, options: `-c search_path=${schema}` });
  });

  afterAll(async () => {
    try {
      await pool.query(`drop schema if exists ${schema} cascade`);
    } finally {
      await pool.end();
    }
  });

  hostAccess(async () => {
    await pool.query(`drop schema if exists ${schema} cascade`);
    await pool.query(`create schema ${schema}`);
    const db = pgDb(pool);
    await migrate(db);
    return createPostgresHostAccess(db);
  });
});

describe('AC-5: a transaction on a pg pool', () => {
  // A pool that only records what is sent to its one client.
  const fake = () => {
    const log: string[] = [];
    const client = {
      query: async (sql: string) => {
        log.push(sql.trim().toLowerCase());
        return { rows: [] };
      },
      release: () => {
        log.push('release');
      },
    };
    const pool = {
      connect: async () => client,
      query: async () => {
        throw new Error('a transaction must use its client');
      },
    } as unknown as Pool;
    return { log, db: pgDb(pool) };
  };

  test('commits on one client and releases it', async () => {
    const { log, db } = fake();
    expect(
      await db.transaction(async (tx) => {
        await tx.query('select 1');
        return 'done';
      }),
    ).toBe('done');
    expect(log).toEqual(['begin', 'select 1', 'commit', 'release']);
  });

  test('rolls back, releases the client and rethrows', async () => {
    const { log, db } = fake();
    await expect(
      db.transaction(async (tx) => {
        await tx.query('select 1');
        throw new Error('half way');
      }),
    ).rejects.toThrow('half way');
    expect(log).toEqual(['begin', 'select 1', 'rollback', 'release']);
  });
});

const NOW = new Date('2026-03-02T12:00:00.000Z');
const later = (ms: number) => new Date(NOW.getTime() + ms);

// The behaviour every SourceCachePort shares. `open` gives an empty cache that knows the node `a`.
function sourceCache(open: () => Promise<SourceCachePort>): void {
  const pointer = { url: 'https://example.org/law', locator: 'boe:a1' };
  const source: SourceText = {
    ok: true,
    trust: 'untrusted',
    text: INJECTION,
    // Not always the url of the pointer: an article carries its anchor.
    url: 'https://example.org/law#a1',
    fetched_at: NOW.toISOString(),
    from_cache: false,
    content_hash: 'hash-1',
  };
  const kept = {
    text: source.text,
    url: source.url,
    fetched_at: source.fetched_at,
    content_hash: source.content_hash,
  };

  describe('source cache', () => {
    let cache: SourceCachePort;
    beforeEach(async () => {
      cache = await open();
    });

    test('AC-2: what was put comes back, per url and locator', async () => {
      expect(await cache.get(pointer, NOW)).toBeUndefined();
      await cache.put(pointer, source, later(1000));
      expect(await cache.get(pointer, NOW)).toMatchObject(kept);
      expect(await cache.get({ ...pointer, locator: 'boe:a2' }, NOW)).toBeUndefined();
      expect(await cache.get({ ...pointer, url: source.url }, NOW)).toBeUndefined();
    });

    test('AC-2: a second put replaces the entry', async () => {
      await cache.put(pointer, source, later(1000));
      await cache.put(pointer, { ...source, text: 'new', content_hash: 'hash-2' }, later(2000));
      expect(await cache.get(pointer, later(1500))).toMatchObject({
        text: 'new',
        content_hash: 'hash-2',
      });
    });

    test('AC-3: an entry that expires now or earlier is a miss, purged or not', async () => {
      await cache.put(pointer, source, later(1000));
      expect(await cache.get(pointer, later(999))).toMatchObject(kept);
      expect(await cache.get(pointer, later(1000))).toBeUndefined();
      expect(await cache.get(pointer, later(1001))).toBeUndefined();
    });

    test('AC-3: purge deletes the expired entries and counts them', async () => {
      const other = { ...pointer, locator: 'boe:a2' };
      await cache.put(pointer, source, later(1000));
      await cache.put(other, source, later(1001));
      expect(await cache.purge(later(999))).toBe(0);
      expect(await cache.purge(later(1000))).toBe(1);
      expect(await cache.get(other, later(1000))).toMatchObject(kept);
      expect(await cache.purge(later(1001))).toBe(1);
      expect(await cache.purge(later(1001))).toBe(0);
    });

    test('AC-1: a fingerprint can be recorded again', async () => {
      await cache.recordFingerprint('a', pointer, 'hash-1', NOW);
      await cache.recordFingerprint('a', pointer, 'hash-1', later(1000));
      await cache.recordFingerprint('a', pointer, 'hash-2', later(2000));
    });
  });
}

describe('AC-2: in-memory source cache', () => {
  sourceCache(async () => createMemorySourceCache());
});

// What only the tables show.
function sourceRows(open: () => Promise<Db>): void {
  const pointer = { url: 'https://example.org/a', locator: 'page' };

  test('AC-1: a new hash is a new row, a known one moves its last time seen forwards only', async () => {
    const db = await open();
    await createPostgresGraph(db).loadGraph(small());
    const cache = createPostgresSourceCache(db);
    const seen = async () =>
      (
        await db.query<{ content_hash: string; first: Date; last: Date }>(
          `select content_hash, first_seen_at as first, last_seen_at as last
             from source_fingerprints where node = 'a' order by content_hash`,
        )
      ).rows;
    await cache.recordFingerprint('a', pointer, 'h1', NOW);
    await cache.recordFingerprint('a', pointer, 'h1', later(1000));
    expect(await seen()).toEqual([{ content_hash: 'h1', first: NOW, last: later(1000) }]);
    await cache.recordFingerprint('a', pointer, 'h1', later(500));
    expect(await seen()).toEqual([{ content_hash: 'h1', first: NOW, last: later(1000) }]);
    await cache.recordFingerprint('a', pointer, 'h2', later(2000));
    expect(await seen()).toEqual([
      { content_hash: 'h1', first: NOW, last: later(1000) },
      { content_hash: 'h2', first: later(2000), last: later(2000) },
    ]);
  });

  test('AC-3: purgeExpired deletes expired entries and hosts that nothing needs', async () => {
    const db = await open();
    const cache = createPostgresSourceCache(db);
    const text: SourceText = {
      ok: true,
      trust: 'untrusted',
      text: 't',
      url: pointer.url,
      fetched_at: NOW.toISOString(),
      from_cache: false,
      content_hash: 'h',
    };
    await cache.put({ ...pointer, locator: 'expired' }, text, NOW);
    await cache.put({ ...pointer, locator: 'fresh' }, text, later(1));
    for (const [host, slot, robots] of [
      ['done.example', later(-1), NOW],
      ['robots-fresh.example', later(-1), later(1)],
      ['slot-ahead.example', later(1), later(-1)],
    ] as const) {
      await db.query(
        `insert into host_access (host, next_slot_at, robots_body, robots_expires_at)
         values ($1, $2, '', $3)`,
        [host, slot.toISOString(), robots.toISOString()],
      );
    }
    await purgeExpired(db, NOW);
    expect((await db.query('select locator from source_cache')).rows).toEqual([
      { locator: 'fresh' },
    ]);
    expect((await db.query('select host from host_access order by host')).rows).toEqual([
      { host: 'robots-fresh.example' },
      { host: 'slot-ahead.example' },
    ]);
  });
}

test('AC-2: migration 0002 empties source_cache and adds source_url', async () => {
  await emptySchema(pglite);
  const db = pgliteDb(pglite);
  const first = readFileSync(new URL('../migrations/0001_initial.sql', import.meta.url));
  await db.exec('create table schema_migrations (name text primary key, checksum text not null)');
  await db.exec(first.toString('utf8'));
  await db.query('insert into schema_migrations (name, checksum) values ($1, $2)', [
    '0001_initial.sql',
    createHash('sha256').update(first).digest('hex'),
  ]);
  await db.query(`insert into source_cache values ('u', 'l', 't', 'h', now(), now())`);
  await migrate(db);
  expect((await db.query('select count(*)::int as n from source_cache')).rows).toEqual([{ n: 0 }]);
  const { rows } = await db.query(
    `select data_type, is_nullable from information_schema.columns
      where table_schema = current_schema() and table_name = 'source_cache'
        and column_name = 'source_url'`,
  );
  expect(rows).toEqual([{ data_type: 'text', is_nullable: 'NO' }]);
});

const HTML = 'https://pages.example/guide';
const LAW = 'https://www.boe.es/buscar/act.php?id=BOE-A-1996-4447';
const BLOCK_API =
  'https://www.boe.es/datosabiertos/api/legislacion-consolidada/id/BOE-A-1996-4447/texto/bloque/a32';
const fixtureFile = (path: string) =>
  readFileSync(new URL(`./fixtures/${path}`, import.meta.url), 'utf8');
const PAGE_HTML = fixtureFile('html/clave-registro.html');
const ZONE = JSON.parse(fixtureFile('html/expected.json'))['clave-registro.html'] as {
  locator: string;
  inside: string;
  outside: string;
};

// `read-source` through `runCli`, with a fake transport that serves the fixtures.
function readSourceCommand(open: () => Promise<Db>): void {
  describe('read-source', () => {
    const DELAY = 250;
    let db: Db;
    let now: number;
    let requests: string[];
    let routes: Record<string, { status?: number; headers?: Record<string, string>; body?: string }>;

    const pointed = (id: string, url: string, locator: string, extra = {}) =>
      node(id, 'Invented', { url, locator, ...extra });

    beforeEach(async () => {
      db = await open();
      now = NOW.getTime();
      requests = [];
      routes = {
        [HTML]: { headers: { 'content-type': 'text/html' }, body: PAGE_HTML },
        [BLOCK_API]: {
          headers: { 'content-type': 'application/xml' },
          body: fixtureFile('boe/BOE-A-1996-4447_a32.xml'),
        },
      };
      await createPostgresGraph(db).loadGraph(
        graphOf([
          pointed('guide', HTML, ZONE.locator, { last_verified: '2026-02-01', status: 'ok' }),
          pointed('twin', HTML, ZONE.locator),
          pointed('article', LAW, 'boe:a32'),
          pointed('moved', 'https://pages.example/moved', 'page'),
          pointed('mirror', HTML, 'page', { fallback_url: 'https://mirror.example/a' }),
        ]),
      );
    });

    const transport: Transport = async (url) => {
      requests.push(url);
      const route = routes[url] ?? { status: 404 };
      if (!url.endsWith('/robots.txt')) now += DELAY;
      return {
        status: route.status ?? 200,
        headers: new Headers(route.headers),
        body: (async function* () {
          yield new TextEncoder().encode(route.body ?? '');
        })(),
      };
    };

    const run = (argv: string[], use: Transport = transport) =>
      runCli(argv, {
        env: {},
        transport: use,
        clock: {
          now: () => new Date(now),
          // The deadline of a request (10 s by default) never comes; a shorter wait passes at once.
          sleep: (ms, signal) =>
            new Promise<void>((resolve, reject) => {
              if (ms >= 10_000) {
                signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
                return;
              }
              now += ms;
              resolve();
            }),
        },
        connect: async () => {
          // Time spent before `readSource` is not part of the reported time.
          now += 5000;
          return { db, close: async () => {} };
        },
      });

    const output = (stdout: string) => {
      const [title, url, verified, cache, empty, ...text] = stdout.split('\n');
      return { title, url, verified, cache, empty, text: text.join('\n').trimEnd() };
    };

    const count = async (sql: string) =>
      (await db.query<{ n: number }>(`select count(*)::int as n from ${sql}`)).rows[0].n;

    test('AC-5: a miss, then a hit, with the header, the time and the text', async () => {
      const first = await run(['read-source', 'guide']);
      expect(first).toMatchObject({ exitCode: 0, stderr: '' });
      const miss = output(first.stdout);
      expect(miss).toMatchObject({
        title: 'Title of guide',
        url: HTML,
        verified: 'last_verified: 2026-02-01 · status: ok',
        cache: `cache: miss (${DELAY} ms)`,
        empty: '',
      });
      expect(miss.text).toContain(ZONE.inside);
      expect(miss.text).not.toContain(ZONE.outside);

      const sent = requests.length;
      const second = await run(['read-source', 'guide']);
      expect(second).toMatchObject({ exitCode: 0, stderr: '' });
      expect(output(second.stdout)).toEqual({ ...miss, cache: 'cache: hit (0 ms)' });
      expect(requests.length).toBe(sent);
    });

    test('AC-5: a node with no date says never', async () => {
      const result = await run(['read-source', 'twin']);
      expect(output(result.stdout).verified).toBe('last_verified: never · status: ok');
    });

    test('AC-2: a boe: locator reads the article, and its anchor survives the cache', async () => {
      const miss = await run(['read-source', 'article']);
      expect(miss).toMatchObject({ exitCode: 0, stderr: '' });
      expect(output(miss.stdout).url).toBe(`${LAW}#a32`);
      expect(requests).toContain(BLOCK_API);
      const hit = await run(['read-source', 'article']);
      expect(output(hit.stdout)).toMatchObject({ url: `${LAW}#a32`, cache: 'cache: hit (0 ms)' });
    });

    test('AC-1: the text is stored for the TTL, with one fingerprint per node', async () => {
      await run(['read-source', 'guide']);
      await run(['read-source', 'twin']);
      expect(requests.filter((url) => url === HTML)).toHaveLength(1);
      const { rows } = await db.query<{ fetched_at: Date; expires_at: Date }>(
        'select fetched_at, expires_at from source_cache',
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].expires_at.getTime() - rows[0].fetched_at.getTime()).toBe(21_600_000);
      expect(
        (await db.query('select node, url, locator from source_fingerprints order by node')).rows,
      ).toEqual([
        { node: 'guide', url: HTML, locator: ZONE.locator },
        { node: 'twin', url: HTML, locator: ZONE.locator },
      ]);
    });

    test.each([
      ['read-source', ['read-source', 'nowhere']],
      ['graph load', ['graph', 'load']],
    ])('AC-3: %s deletes the expired rows before its own work', async (_, argv) => {
      // The connection moves the clock 5 s, so this is the time of the command.
      const at = later(5000);
      for (const [locator, expires] of [
        ['expired', at],
        ['fresh', new Date(at.getTime() + 1)],
      ] as const) {
        await db.query(
          `insert into source_cache (url, locator, text, content_hash, fetched_at, expires_at, source_url)
           values ('u', $1, 't', 'h', $2, $3, 'u')`,
          [locator, NOW.toISOString(), expires.toISOString()],
        );
      }
      await db.query(
        `insert into host_access (host, next_slot_at, robots_body, robots_expires_at)
         values ('old.example', $1, '', $1)`,
        [NOW.toISOString()],
      );
      await run(argv);
      expect((await db.query('select locator from source_cache')).rows).toEqual([
        { locator: 'fresh' },
      ]);
      expect(await count('host_access')).toBe(0);
    });

    test('AC-2: a fallback_url declares a host, any other host is refused', async () => {
      routes['https://pages.example/moved'] = {
        status: 302,
        headers: { location: 'https://mirror.example/a' },
      };
      routes['https://mirror.example/a'] = {
        headers: { 'content-type': 'text/html' },
        body: '<main>mirrored</main>',
      };
      const followed = await run(['read-source', 'moved']);
      expect(followed).toMatchObject({ exitCode: 0, stderr: '' });
      expect(followed.stdout).toContain('mirrored');

      await db.query('delete from source_cache');
      routes['https://pages.example/moved']!.headers = { location: 'https://undeclared.example/a' };
      const refused = await run(['read-source', 'moved']);
      expect(refused).toMatchObject({ exitCode: 1, stdout: '' });
      expect(refused.stderr).toContain('source_unavailable');
      expect(requests).not.toContain('https://undeclared.example/a');
    });

    const failed = (stderr: string, code: string, url: string) => {
      expect(stderr).toContain(`source_${code}`);
      expect(stderr).toContain(url);
      expect(stderr).not.toMatch(/\n\s+at /);
    };

    test('AC-6: a transport that always fails is source_unavailable, and nothing is cached', async () => {
      let calls = 0;
      const down: Transport = async () => {
        calls += 1;
        throw Object.assign(new Error('refused'), { code: 'ECONNREFUSED' });
      };
      const result = await run(['read-source', 'guide'], down);
      expect(result).toMatchObject({ exitCode: 1, stdout: '' });
      failed(result.stderr, 'unavailable', HTML);
      expect(result.stderr).toContain('ECONNREFUSED');
      const before = calls;
      await run(['read-source', 'guide'], down);
      expect(calls).toBeGreaterThan(before);
      expect(await count('source_cache')).toBe(0);
      expect(await count('source_fingerprints')).toBe(0);
    });

    test('AC-6: outside the hours of a host is source_blocked_by_robots', async () => {
      routes['https://pages.example/robots.txt'] = {
        body: 'User-agent: *\nVisit-time: 0100-0200\n',
      };
      const result = await run(['read-source', 'guide']);
      expect(result).toMatchObject({ exitCode: 1, stdout: '' });
      failed(result.stderr, 'blocked_by_robots', HTML);
      expect(result.stderr).toContain('0100-0200');
    });

    test('AC-6: an unknown node names graph load', async () => {
      const result = await run(['read-source', 'nowhere']);
      expect(result).toMatchObject({ exitCode: 1, stdout: '' });
      expect(result.stderr).toContain('Unknown node: nowhere');
      expect(result.stderr).toContain('pnpm ventanilla graph load');
      expect(result.stderr).not.toContain('source_');
      expect(requests).toHaveLength(0);
    });
  });
}
