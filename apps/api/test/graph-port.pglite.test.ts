import { randomUUID } from 'node:crypto';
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
} from '../src/index.ts';
import { runCli } from '../src/cli.ts';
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
