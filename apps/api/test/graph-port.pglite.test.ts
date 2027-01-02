import { createHash, randomUUID } from 'node:crypto';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PGlite } from '@electric-sql/pglite';
import {
  loadGraph as readGraph,
  parseVocabulary,
  type ModelEdge,
  type ModelNode,
  type Propagation,
} from '@ventanilla/graph-schema';
import { PathError, subgraphFor, type PathGraph } from '@ventanilla/path';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import {
  createMemoryGraph,
  createMemoryHostAccess,
  createMemoryLlmUsage,
  createMemoryObservations,
  createMemorySearch,
  createPostgresGraph,
  createPostgresHostAccess,
  createPostgresLlmUsage,
  createPostgresObservations,
  createPostgresSearch,
  migrate,
  pgDb,
  pgliteDb,
  type Db,
  type GraphPort,
  type HostAccess,
  type ObservationsPort,
  type SearchPort,
  type SourceText,
  type Transport,
} from '../src/index.ts';
import { createMemorySourceCache } from '../src/adapters/memory/source-cache.ts';
import { createPostgresSourceCache, purgeExpired } from '../src/adapters/postgres/source-cache.ts';
import { dependentsOf } from '../src/app/propagation.ts';
import { runCli } from '../src/cli.ts';
import type { Observation } from '../src/ports/observations.ts';
import type { SourceCachePort } from '../src/ports/source-cache.ts';
import { usageContract, usageLock, usageRows } from './llm-usage-scenarios.ts';
import { emptySchema, PGLITE_TIMEOUT_MS, startPglite } from './pglite.ts';

const GRAPH = new URL('../../../graph/', import.meta.url);
const SERVER = process.env.TEST_DATABASE_URL;
const INJECTION = "'); drop table nodes; --";

let pglite: PGlite;
let seed: PathGraph;
// The vocabulary of the repo, plus the invented relation types of these tests.
let directions: Record<string, Propagation>;

beforeAll(async () => {
  pglite = await startPglite();
  const loaded = await readGraph(fileURLToPath(GRAPH));
  const vocabulary = parseVocabulary(readFileSync(new URL('vocabulary.yaml', GRAPH), 'utf8'));
  if (!loaded.ok || !vocabulary.ok) throw new Error('graph/ does not load');
  seed = { ...loaded.model, graph_version: vocabulary.registry.graph_version };
  directions = {
    ...Object.fromEntries(vocabulary.registry.relation_types.map((r) => [r.name, r.propagation])),
    first: 'none',
    second: 'none',
    tows: 'none',
    needs: 'target_to_source',
    feeds: 'source_to_target',
    mentions: 'none',
  };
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

const OBSERVED_AT = new Date('2026-03-02T12:00:00.000Z');

// An observation about the current pointer of `about`.
const seen = (about: ModelNode, extra: Partial<Observation> = {}): Observation => ({
  node: about.id,
  pointer: { url: about.url as string, locator: about.locator as string },
  status: 'needs_review',
  cause: 'source_changed',
  reason: 'zone_missing',
  observed_at: OBSERVED_AT,
  ...extra,
});

interface Store {
  graph: GraphPort;
  observations: ObservationsPort;
}

const postgresStore = (db: Db): Store => ({
  graph: createPostgresGraph(db),
  observations: createPostgresObservations(db),
});

// `a` needs `b`, which needs `o`; `o` feeds `f`; `m` only mentions `o`; `x` is apart.
const chain = (extra: Record<string, Record<string, string>> = {}): PathGraph =>
  graphOf(
    ['o', 'b', 'a', 'f', 'm', 'x'].map((id) =>
      node(id, 'Invented', { last_verified: '2026-01-01', ...extra[id] }),
    ),
    [edge('b', 'needs', 'o'), edge('a', 'needs', 'b'), edge('o', 'feeds', 'f'), edge('m', 'mentions', 'o')],
  );

const byId = (graph: PathGraph, id: string): ModelNode => graph.nodes.find((n) => n.id === id)!;

// The status of every node of `graph`, as the port reads it.
async function statuses(port: GraphPort, graph: PathGraph): Promise<Record<string, unknown>> {
  const found: Record<string, unknown> = {};
  for (const { id } of graph.nodes) found[id] = (await port.getNode(id))?.status;
  return found;
}

// Every node of `graph` is `ok`, except those named.
const allOk = (graph: PathGraph, except: Record<string, string> = {}) => ({
  ...Object.fromEntries(graph.nodes.map((n) => [n.id, 'ok'])),
  ...except,
});

const listed = async (observations: ObservationsPort) =>
  (await observations.list()).sort((p, q) =>
    `${p.node} ${p.cause}`.localeCompare(`${q.node} ${q.cause}`),
  );

const about = async (observations: ObservationsPort) =>
  (await listed(observations)).map((o) => o.node);

const AFFECTED = { o: 'needs_review', b: 'needs_review', a: 'needs_review', f: 'needs_review' };

// What every adapter of the observations port, and of the effective status, shares.
function observationContract(open: () => Promise<Store>): void {
  describe('observations', () => {
    let graph: GraphPort;
    let observations: ObservationsPort;
    beforeEach(async () => {
      ({ graph, observations } = await open());
    });

    const load = (next: PathGraph) => graph.loadGraph(next, directions);

    test('#112 AC-7: nodesOfType gives each node with its effective status', async () => {
      const next = chain({ x: { type: 'Other' }, f: { status: 'withdrawn' } });
      await load(next);
      await observations.record(seen(byId(next, 'o')));
      const found = await graph.nodesOfType('Invented');
      expect(found.map((n) => [n.id, n.status])).toEqual([
        ['o', 'needs_review'],
        ['b', 'needs_review'],
        ['a', 'needs_review'],
        ['f', 'withdrawn'],
        ['m', 'ok'],
      ]);
      for (const one of found) expect(one).toStrictEqual(await graph.getNode(one.id));
    });

    test('#81 AC-2: a recorded observation comes back, is read in the status and is lifted', async () => {
      await load(chain());
      const recorded = seen(byId(chain(), 'o'), { effective_date: '2026-07-01' });
      await observations.record(recorded);
      expect(await observations.list()).toStrictEqual([
        { ...recorded, last_verified: '2026-01-01' },
      ]);
      expect(await graph.statusOf('o')).toMatchObject({
        curated: 'ok',
        effective: 'needs_review',
        causes: [
          {
            origin: 'o',
            status: 'needs_review',
            reason: 'zone_missing',
            effective_date: '2026-07-01',
            observed_at: OBSERVED_AT,
          },
        ],
      });
      await observations.lift({ node: 'o', pointer: recorded.pointer, cause: recorded.cause });
      expect(await observations.list()).toEqual([]);
      expect(await statuses(graph, chain())).toEqual(allOk(chain()));
      for (const id of ['o', 'b', 'a', 'f']) {
        expect(await graph.statusOf(id), id).toMatchObject({ effective: 'ok', causes: [] });
      }
    });

    test('#81 AC-2: recording again keeps the first date, takes the last values and refuses another status', async () => {
      await load(chain());
      const first = seen(byId(chain(), 'o'), {
        cause: 'moved',
        reason: '301',
        target: 'https://example.org/first',
      });
      await observations.record(first);
      // A later curated date that does not settle the observation.
      await load(chain({ o: { last_verified: '2026-03-01' } }));
      const second: Observation = {
        ...first,
        reason: '308',
        effective_date: '2026-07-01',
        target: 'https://example.org/second',
        observed_at: new Date('2026-03-05T12:00:00.000Z'),
      };
      await observations.record(second);
      const kept = [{ ...second, observed_at: OBSERVED_AT, last_verified: '2026-01-01' }];
      expect(await observations.list()).toStrictEqual(kept);
      await expect(
        observations.record({ ...second, status: 'link_degraded', reason: '404' }),
      ).rejects.toThrow();
      expect(await observations.list()).toStrictEqual(kept);
      // A confirmation of the first day, loaded after the second reading, still settles it.
      await load(chain({ o: { last_verified: '2026-03-02' } }));
      expect(await observations.list()).toEqual([]);
    });

    test('#81 AC-2: causes of one node live side by side and are lifted separately', async () => {
      await load(chain());
      const pointed = byId(chain(), 'o');
      const review = seen(pointed);
      const link = seen(pointed, { status: 'link_degraded', cause: 'gone', reason: '404' });
      await observations.record(review);
      await observations.record(link);
      expect((await listed(observations)).map((o) => o.cause)).toEqual(['gone', 'source_changed']);
      await observations.lift({ node: 'o', pointer: review.pointer, cause: review.cause });
      expect((await listed(observations)).map((o) => o.cause)).toEqual(['gone']);
      expect(await statuses(graph, chain())).toEqual(allOk(chain(), { o: 'link_degraded' }));
    });

    test('#81 AC-3: the status follows the directions given with the graph', async () => {
      const flipped = { ...directions, needs: 'source_to_target', feeds: 'none' } as const;
      await graph.loadGraph(chain(), flipped);
      await observations.record(seen(byId(chain(), 'b')));
      expect(await statuses(graph, chain())).toEqual(
        allOk(chain(), { b: 'needs_review', o: 'needs_review' }),
      );
    });

    test('#81 AC-3: an edge without a direction fails the load by name and keeps the previous graph', async () => {
      await load(chain());
      await observations.record(seen(byId(chain(), 'o')));
      const before = await observations.list();
      const next = graphOf(
        [node('o', 'Invented'), node('z', 'Invented')],
        [edge('z', 'undeclared_relation', 'o')],
      );
      await expect(load(next)).rejects.toThrow('undeclared_relation');
      expect(await graph.getNode('z')).toBeUndefined();
      expect(await statuses(graph, chain())).toEqual(allOk(chain(), AFFECTED));
      expect(await observations.list()).toStrictEqual(before);
    });

    test('#81 AC-4: getNode, neighbors and subgraph give the most severe status and nothing else changes', async () => {
      const source = graphOf(
        [
          node('p', 'Procedure'),
          node('s', 'Step', { deadline_text: 'soon' }),
          node('w', 'Step', { status: 'withdrawn' }),
        ],
        [edge('p', 'has_step', 's'), edge('p', 'has_step', 'w')],
      );
      await load(source);
      for (const id of ['s', 'w']) {
        await observations.record(
          seen(byId(source, id), { status: 'unverifiable', cause: 'blocked', reason: 'blocked' }),
        );
        await observations.record(
          seen(byId(source, id), { status: 'link_degraded', cause: 'gone', reason: '404' }),
        );
      }
      const effective: PathGraph = {
        ...source,
        nodes: source.nodes.map((n) => (n.id === 's' ? { ...n, status: 'link_degraded' } : n)),
      };
      // `p` has the steps `s` and `w`, but a degraded link stays on its own node.
      for (const n of effective.nodes) expect(await graph.getNode(n.id)).toStrictEqual(n);
      expect((await graph.neighbors('p')).map((found) => found.node)).toStrictEqual(
        effective.nodes.slice(1),
      );
      expect((await graph.neighbors('s', undefined, 'in')).map((found) => found.node)).toStrictEqual(
        [effective.nodes[0]],
      );
      expect(await graph.subgraph('p')).toStrictEqual(subgraphFor(effective, 'p'));
    });

    test('#81 AC-5: needs_review reaches exactly what dependentsOf returns, unless curated is worse', async () => {
      const curated: Record<string, string> = { d: 'link_degraded', w: 'withdrawn' };
      const base = chain();
      const source: PathGraph = {
        ...base,
        nodes: [...base.nodes, ...Object.entries(curated).map(([id, status]) => node(id, 'Invented', { status }))],
        edges: [...base.edges, edge('d', 'needs', 'a'), edge('w', 'needs', 'o')],
      };
      await load(source);
      await observations.record(seen(byId(source, 'o')));
      const reached = dependentsOf(source.edges, directions, ['o']).get('o')!;
      expect([...reached].sort()).toEqual(['a', 'b', 'd', 'f', 'w']);
      expect(await statuses(graph, source)).toEqual(
        allOk(source, { ...AFFECTED, d: 'needs_review', w: 'withdrawn' }),
      );
    });

    test.each(['link_degraded', 'unverifiable'] as const)(
      '#81 AC-5: %s changes only its own node',
      async (status) => {
        await load(chain());
        await observations.record(seen(byId(chain(), 'o'), { status }));
        expect(await statuses(graph, chain())).toEqual(allOk(chain(), { o: status }));
      },
    );

    test('#81 AC-6: statusOf gives the curated and effective status and one cause each', async () => {
      await load(chain());
      const later = new Date('2026-03-04T08:00:00.000Z');
      await observations.record(seen(byId(chain(), 'o'), { effective_date: '2030-01-01' }));
      await observations.record(
        seen(byId(chain(), 'b'), {
          status: 'link_degraded',
          cause: 'gone',
          reason: '410',
          observed_at: later,
        }),
      );
      const found = await graph.statusOf('b');
      expect(found).toMatchObject({ curated: 'ok', effective: 'needs_review' });
      expect([...found!.causes].sort((p, q) => p.origin.localeCompare(q.origin))).toMatchObject([
        { origin: 'b', status: 'link_degraded', reason: '410', observed_at: later },
        {
          origin: 'o',
          status: 'needs_review',
          reason: 'zone_missing',
          effective_date: '2030-01-01',
          observed_at: OBSERVED_AT,
        },
      ]);
      expect(found!.causes).toHaveLength(2);
      expect(await graph.statusOf('x')).toStrictEqual({ curated: 'ok', effective: 'ok', causes: [] });
      expect(await graph.statusOf('nowhere')).toBeUndefined();
    });

    test('#81 AC-10: needs_review on an article of the seed reaches its procedure only', async () => {
      await load(seed);
      await observations.record(seen(byId(seed, 'rd-84-1996-art-32')));
      const expected = Object.fromEntries(seed.nodes.map((n) => [n.id, n.status]));
      expected['rd-84-1996-art-32'] = 'needs_review';
      expected['self-employed-registration'] = 'needs_review';
      expect(await statuses(graph, seed)).toEqual(expected);
    });

    test.each(['needs_review', 'link_degraded', 'unverifiable'] as const)(
      '#81 AC-7: a %s observation is cleared by a confirmation and by nothing else',
      async (status) => {
        await load(chain());
        await observations.record(seen(byId(chain(), 'o'), { status }));
        const observed = await statuses(graph, chain());
        expect(observed.o).toBe(status);
        await load(chain());
        expect(await statuses(graph, chain())).toEqual(observed);
        expect(await about(observations)).toEqual(['o']);

        const confirmed = chain({ o: { last_verified: '2026-03-02' } });
        await load(confirmed);
        expect(await observations.list()).toEqual([]);
        expect(await statuses(graph, confirmed)).toEqual(allOk(confirmed));
        expect(await graph.statusOf('a')).toMatchObject({ causes: [] });
      },
    );

    test('#81 AC-7: the day of the observation is the day in Madrid', async () => {
      await load(chain());
      const night = new Date('2026-03-02T23:30:00.000Z');
      await observations.record(seen(byId(chain(), 'o'), { observed_at: night }));
      await load(chain({ o: { last_verified: '2026-03-02' } }));
      expect(await about(observations)).toEqual(['o']);
      await load(chain({ o: { last_verified: '2026-03-03' } }));
      expect(await observations.list()).toEqual([]);
    });

    test('#81 AC-11: confirming one dependent clears only that dependent, for good', async () => {
      await load(chain());
      await observations.record(seen(byId(chain(), 'o')));
      const confirmed = chain({ b: { last_verified: '2026-03-02' } });
      const expected = allOk(confirmed, { o: 'needs_review', a: 'needs_review', f: 'needs_review' });
      await load(confirmed);
      expect(await statuses(graph, confirmed)).toEqual(expected);
      await load(confirmed);
      expect(await statuses(graph, confirmed)).toEqual(expected);
      expect(await graph.statusOf('b')).toMatchObject({ effective: 'ok', causes: [] });
      expect(await about(observations)).toEqual(['o']);
    });

    test('#81 AC-11: a dependent is settled against the date it had itself', async () => {
      // `b` was confirmed earlier on the day of the observation, `o` long before.
      const source = chain({ b: { last_verified: '2026-03-02' } });
      await load(source);
      await observations.record(seen(byId(source, 'o')));
      await load(source);
      expect(await statuses(graph, source)).toEqual(allOk(source, AFFECTED));
    });

    test('#81 AC-11: derived statuses follow the edges of each load', async () => {
      await load(chain());
      await observations.record(seen(byId(chain(), 'o')));
      const base = chain();
      // `b` no longer needs `o`; `d` and `e` start to, and `e` is confirmed that day.
      const next: PathGraph = {
        ...base,
        nodes: [
          ...base.nodes,
          node('d', 'Invented', { last_verified: '2026-01-01' }),
          node('e', 'Invented', { last_verified: '2026-03-02' }),
        ],
        edges: [...base.edges.slice(1), edge('d', 'needs', 'o'), edge('e', 'needs', 'o')],
      };
      await load(next);
      expect(await statuses(graph, next)).toEqual(
        allOk(next, { o: 'needs_review', f: 'needs_review', d: 'needs_review' }),
      );
    });

    test.each([
      ['url', 'https://example.org/elsewhere'],
      ['locator', 'other'],
    ])('#81 AC-12: a new %s or a removed node drops their observations only', async (field, value) => {
      const extra = (id: string) => node(id, 'Invented', { last_verified: '2026-01-01' });
      const base = chain();
      const source: PathGraph = { ...base, nodes: [...base.nodes, extra('y')], edges: [...base.edges, edge('a', 'needs', 'y')] };
      await load(source);
      for (const id of ['o', 'y', 'x']) await observations.record(seen(byId(source, id)));
      await load(chain({ o: { [field]: value } }));
      expect(await about(observations)).toEqual(['x']);
      expect(await statuses(graph, chain())).toEqual(allOk(chain(), { x: 'needs_review' }));
      for (const id of ['o', 'b', 'a', 'f']) {
        expect(await graph.statusOf(id), id).toMatchObject({ causes: [] });
      }
    });

    test('#81 AC-12: a load that fails changes no observation', async () => {
      await load(chain());
      for (const id of ['o', 'x']) await observations.record(seen(byId(chain(), id)));
      const before = await listed(observations);
      const changed = chain({ o: { url: 'https://example.org/elsewhere' }, x: { last_verified: '2026-03-02' } });
      await expect(
        load({ ...changed, edges: [...changed.edges, edge('o', 'needs', 'nowhere')] }),
      ).rejects.toThrow();
      expect(await listed(observations)).toStrictEqual(before);
      expect(await statuses(graph, chain())).toEqual(allOk(chain(), { ...AFFECTED, x: 'needs_review' }));
    });

    test('#81 AC-8: the target of a redirect is kept whole only for a declared host', async () => {
      const source = graphOf([
        node('o', 'Invented', { fallback_url: 'https://mirror.example/a' }),
        node('x', 'Invented', { url: 'https://other.example/x' }),
      ]);
      await load(source);
      const cases = [
        ['moved', 'https://other.example/new/page?id=1', 'https://other.example/new/page?id=1'],
        ['redirected_to_home', 'https://mirror.example/b', 'https://mirror.example/b'],
        ['source_changed', 'https://undeclared.example/some/path?q=1', 'undeclared.example'],
      ] as const;
      for (const [cause, target] of cases) {
        await observations.record(
          seen(byId(source, 'o'), { status: 'link_degraded', cause, reason: '301', target }),
        );
      }
      expect((await listed(observations)).map((o) => [o.cause, o.target])).toEqual(
        cases.map(([cause, , stored]) => [cause, stored]).sort(),
      );
    });

    test('#81 AC-8: codes, HTTP statuses and BOE identifiers are accepted', async () => {
      await load(chain());
      for (const [cause, reason] of [
        ['gone', '404'],
        ['source_changed', 'BOE-A-2026-12345'],
        ['zone_missing', 'zone_missing'],
      ] as const) {
        await observations.record(seen(byId(chain(), 'o'), { cause, reason }));
      }
      expect((await listed(observations)).map((o) => o.reason)).toEqual(['404', 'BOE-A-2026-12345', 'zone_missing']);
    });

    const SENTENCE = 'El plazo de presentación es de un mes desde el inicio de la actividad.';
    test.each([
      ['a reason that is a sentence', { reason: SENTENCE }],
      ['a cause that is a sentence', { cause: SENTENCE }],
      ['the status ok', { status: 'ok' }],
      ['the status withdrawn', { status: 'withdrawn' }],
      ['a node that is not in the graph', { node: 'nowhere' }],
    ])('#81 AC-8: %s is refused and nothing is stored', async (_, wrong) => {
      await load(chain());
      // A valid one first: the refusal is not of everything.
      await observations.record(seen(byId(chain(), 'x')));
      await expect(
        observations.record({ ...seen(byId(chain(), 'o')), ...wrong } as Observation),
      ).rejects.toThrow();
      expect(await about(observations)).toEqual(['x']);
      expect(await statuses(graph, chain())).toEqual(allOk(chain(), { x: 'needs_review' }));
    });
  });
}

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
    await port.loadGraph(small(), directions);
    expect(await port.getNode('b')).toStrictEqual(small().nodes[1]);
    expect(await port.getNode('nowhere')).toBeUndefined();
  });

  test('#117 AC-13: variables gives every declared variable, in the order of the load', async () => {
    const graph: PathGraph = {
      ...small(),
      variables: [
        { id: 'zeta', question: 'Is it zeta?', type: 'boolean' },
        { id: 'alpha', question: 'Which alpha?', type: 'enum', values: ['two', 'one'] },
      ],
    };
    await port.loadGraph(graph, directions);
    expect(await port.variables()).toStrictEqual(graph.variables);
    await port.loadGraph(small(), directions);
    expect(await port.variables()).toEqual([]);
  });

  test('#112 AC-7: nodesOfType gives the nodes of one type, in the order of the load', async () => {
    const graph = graphOf([
      node('z', 'Invented'),
      node('m', 'Other'),
      node('b', 'Invented', { status: 'withdrawn' }),
      node('a', 'Invented', { last_verified: '2026-01-01' }),
    ]);
    const [z, m, b, a] = graph.nodes;
    expect(await port.nodesOfType('Invented')).toEqual([]);
    await port.loadGraph(graph, directions);
    expect(await port.nodesOfType('Invented')).toStrictEqual([z, b, a]);
    expect(await port.nodesOfType('Other')).toStrictEqual([m]);
    for (const type of ['Nowhere', 'invented', '', INJECTION]) {
      expect(await port.nodesOfType(type), type).toEqual([]);
    }
    await port.loadGraph(graphOf([a, z]), directions);
    expect(await port.nodesOfType('Invented')).toStrictEqual([a, z]);
    expect(await port.nodesOfType('Other')).toEqual([]);
  });

  test('AC-7: neighbors filters by relation and direction, in the order of the edges', async () => {
    const graph = small();
    const [a, b, c] = graph.nodes;
    const [ac, bc, ab, ab2] = graph.edges;
    await port.loadGraph(graph, directions);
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
    await port.loadGraph(graph, directions);
    expect(await readBack(port, graph)).toStrictEqual(expected(graph));
  });

  test('AC-5: a title with SQL in it survives a round trip', async () => {
    const graph = graphOf([node('a', 'Invented', { title: INJECTION })]);
    await port.loadGraph(graph, directions);
    expect(await port.getNode('a')).toStrictEqual(graph.nodes[0]);
  });

  test('AC-6: the seed reads back as it was loaded', async () => {
    await port.loadGraph(seed, directions);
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
    await port.loadGraph(seed, directions);
    await port.loadGraph(seed, directions);
    expect(await readBack(port, seed)).toStrictEqual(expected(seed));
  });

  test('AC-6: loading without a node removes it and its edges', async () => {
    const removed = seed.edges[0].to;
    const smaller = without(seed, removed);
    await port.loadGraph(seed, directions);
    await port.loadGraph(smaller, directions);
    expect(await port.getNode(removed)).toBeUndefined();
    expect(await port.neighbors(removed, undefined, 'in')).toEqual([]);
    expect(await readBack(port, smaller)).toStrictEqual(expected(smaller));
  });

  test('AC-6: a load that fails half way leaves the previous graph', async () => {
    const previous = small();
    await port.loadGraph(previous, directions);
    const broken = graphOf(
      [node('a', 'Invented', { title: 'Changed' }), node('d', 'Invented')],
      [edge('a', 'first', 'd'), edge('a', 'first', 'nowhere')],
    );
    await expect(port.loadGraph(broken, directions)).rejects.toThrow();
    expect(await port.getNode('d')).toBeUndefined();
    expect(await readBack(port, previous)).toStrictEqual(expected(previous));
  });

  test('AC-8: subgraph equals subgraphFor for every procedure of the seed', async () => {
    await port.loadGraph(seed, directions);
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
    await port.loadGraph(graph, directions);
    expect(await port.subgraph('p')).toStrictEqual(subgraphFor(graph, 'p'));
  });

  test('AC-8: subgraph ends on a cycle of procedures, as subgraphFor does', async () => {
    const graph = graphOf(
      [node('p', 'Procedure'), node('q', 'Procedure')],
      [edge('p', 'requires', 'q'), edge('q', 'requires', 'p')],
    );
    await port.loadGraph(graph, directions);
    const reference = outcome(() => subgraphFor(graph, 'p'));
    if ('graph' in reference) {
      expect(await port.subgraph('p')).toStrictEqual(reference.graph);
    } else {
      await expect(port.subgraph('p')).rejects.toMatchObject(reference);
    }
  });

  test('AC-8: an unknown id and a node that is not a procedure are rejected', async () => {
    await port.loadGraph(seed, directions);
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
  const OBSERVED = ['source_fingerprints'];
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
    await port.loadGraph(graph, directions);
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
    await port.loadGraph(seed, directions);
    const first = await counts();
    expect(first).toEqual({
      nodes: seed.nodes.length,
      edges: seed.edges.length,
      variables: seed.variables.length,
      graph_meta: 1,
    });
    await port.loadGraph(seed, directions);
    expect(await counts()).toEqual(first);
  });

  test('AC-6: observed rows of the nodes that stay are kept', async () => {
    const removed = seed.edges[0].to;
    const kept = seed.edges[0].from;
    await port.loadGraph(seed, directions);
    const stays: Record<string, string[]> = {};
    for (const table of OBSERVED) {
      await observe(db, table, kept);
      stays[table] = await snapshot(table);
      await observe(db, table, removed);
    }
    const observations = createPostgresObservations(db);
    const about = (id: string) =>
      seen(seed.nodes.find((n) => n.id === id)!, { status: 'link_degraded' });
    await observations.record(about(kept));
    await observations.record(about(removed));
    await port.loadGraph(without(seed, removed), directions);
    expect((await observations.list()).map((o) => o.node)).toEqual([kept]);
    for (const table of OBSERVED) expect(await snapshot(table), table).toEqual(stays[table]);
  });

  test('AC-6: a load that fails keeps the observed rows', async () => {
    await port.loadGraph(small(), directions);
    for (const table of OBSERVED) await observe(db, table, 'c');
    const observations = createPostgresObservations(db);
    await observations.record(seen(small().nodes[2]!));
    const before = await observations.list();
    expect(before).toHaveLength(1);
    await expect(
      port.loadGraph(
        graphOf([node('a', 'Invented')], [edge('a', 'first', 'nowhere')]),
        directions,
      ),
    ).rejects.toThrow();
    expect(await observations.list()).toStrictEqual(before);
  });

  test('#81 AC-2: lifting leaves no row of the observation or of its derived statuses', async () => {
    await port.loadGraph(chain(), directions);
    const all = async () => {
      const found: Record<string, unknown> = {};
      const tables = await rows(
        'select table_name as name from information_schema.tables where table_schema = current_schema()',
      );
      for (const { name } of tables) {
        found[name as string] = (await rows(`select count(*)::int as n from "${name}"`))[0].n;
      }
      return found;
    };
    const before = await all();
    const observations = createPostgresObservations(db);
    const recorded = seen(byId(chain(), 'o'));
    await observations.record(recorded);
    expect(await all()).not.toEqual(before);
    await observations.lift({ node: 'o', pointer: recorded.pointer, cause: recorded.cause });
    expect(await all()).toEqual(before);
  });

  test('#81 AC-2: recording is one transaction that locks graph_meta first', async () => {
    await port.loadGraph(chain(), directions);
    const outside: string[] = [];
    const transactions: string[][] = [];
    const spy = (inner: Db, log: string[]): Db => ({
      query: <T>(sql: string, params?: unknown[]) => {
        log.push(sql);
        return inner.query<T>(sql, params);
      },
      exec: (sql) => inner.exec(sql),
      transaction: (run) =>
        inner.transaction((tx) => {
          const sent: string[] = [];
          transactions.push(sent);
          return run(spy(tx, sent));
        }),
      session: (run) => inner.session(run),
    });
    await createPostgresObservations(spy(db, outside)).record(seen(byId(chain(), 'o')));
    expect(outside).toEqual([]);
    expect(transactions).toHaveLength(1);
    expect(transactions[0]![0]).toMatch(/graph_meta/);
    expect(transactions[0]![0]).toMatch(/\bfor (no key )?update\b|\bdo update\b|^\s*update\b/i);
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
      session: (run) => inner.session(run),
    });
    const spied = createPostgresGraph(recording(db));
    const id = 'marker-id';
    await spied.loadGraph(graphOf([node(id, 'Procedure', { title: INJECTION })]), directions);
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

    test('#81 AC-3: the status follows the directions of the vocabulary in --graph', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'ventanilla-graph-'));
      try {
        cpSync(fileURLToPath(GRAPH), dir, { recursive: true });
        const vocabulary = join(dir, 'vocabulary.yaml');
        const text = readFileSync(vocabulary, 'utf8');
        const flipped = text.replace(
          /(- name: part_of\n[\s\S]*?propagation: )target_to_source/,
          '$1source_to_target',
        );
        expect(flipped).not.toBe(text);
        writeFileSync(vocabulary, flipped);
        expect(await run('--graph', dir)).toMatchObject({ exitCode: 0, stderr: '' });
        const article = 'rd-84-1996-art-32';
        const norm = seed.edges.find((e) => e.from === article && e.type === 'part_of')!.to;
        const { graph, observations } = postgresStore(db);
        await observations.record(seen(byId(seed, article)));
        // In the repo, the norm affects its article; here it is the other way round.
        expect((await graph.getNode(norm))?.status).toBe('needs_review');
      } finally {
        rmSync(dir, { recursive: true, force: true });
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

interface SearchStore extends Store {
  search: SearchPort;
}

const memorySearchStore = (): SearchStore => {
  const graph = createMemoryGraph();
  return {
    graph,
    observations: createMemoryObservations(graph),
    search: createMemorySearch(graph),
  };
};

const postgresSearchStore = (db: Db): SearchStore => ({
  ...postgresStore(db),
  search: createPostgresSearch(db),
});

type Hits = Awaited<ReturnType<SearchPort['search']>>;

const ids = (hits: Hits): string[] => hits.map((hit) => hit.node.id);
const idSet = (hits: Hits): string[] => ids(hits).sort();

// By descending score, then by ascending id compared by character code.
const ranked = (hits: Hits): string[] =>
  ids([...hits].sort((p, q) => q.score - p.score || (p.node.id < q.node.id ? -1 : 1)));

const said = (
  id: string,
  title: string,
  description = 'Texto neutro',
  extra: Record<string, string> = {},
): ModelNode => node(id, 'Invented', { title, description, ...extra });

// What every adapter of the search port shares. Words match without reducing them to a stem.
function searchContract(open: () => Promise<SearchStore>): void {
  describe('#111 AC-4: search contract', () => {
    let graph: GraphPort;
    let observations: ObservationsPort;
    let search: SearchPort;
    beforeEach(async () => {
      ({ graph, observations, search } = await open());
    });

    const load = (nodes: ModelNode[], edges: ModelEdge[] = []) =>
      graph.loadGraph(graphOf(nodes, edges), directions);
    const find = async (query: string) => idSet(await search.search(query, { limit: 20 }));

    test('#111 AC-1: gives at most limit nodes, each with a score, best first', async () => {
      const nodes = [
        said('e', 'faro'),
        said('d', 'puerto', 'faro'),
        said('c', 'faro puerto', 'faro'),
        said('b', 'barco', 'faro'),
        said('a', 'faro barco'),
        said('z', 'molino'),
      ];
      await load(nodes);
      const all = await search.search('faro', { limit: 20 });
      expect(idSet(all)).toEqual(['a', 'b', 'c', 'd', 'e']);
      expect(all.every((hit) => Number.isFinite(hit.score))).toBe(true);
      expect(ids(all)).toEqual(ranked(all));
      for (const hit of all) {
        expect(hit.node).toStrictEqual(await graph.getNode(hit.node.id));
      }
      expect(await search.search('faro', { limit: 2 })).toStrictEqual(all.slice(0, 2));
      expect(await search.search('faro', { limit: 1 })).toStrictEqual(all.slice(0, 1));
    });

    test('#111 AC-1: equal scores are ordered by id, by character code', async () => {
      await load(['za', 'z2', 'z-b'].map((id) => said(id, 'faro')));
      expect(ids(await search.search('faro', { limit: 20 }))).toEqual(['z-b', 'z2', 'za']);
    });

    test('#111 AC-1: each node has its effective status, and an observed one does not remove it', async () => {
      const nodes = [said('o', 'faro'), said('b', 'faro'), said('x', 'faro')];
      await load(nodes, [edge('b', 'needs', 'o')]);
      await observations.record(seen(nodes[0]!));
      await observations.record(
        seen(nodes[2]!, { status: 'link_degraded', cause: '404', reason: '404' }),
      );
      const hits = await search.search('faro', { limit: 20 });
      expect(Object.fromEntries(hits.map((hit) => [hit.node.id, hit.node.status]))).toEqual({
        o: 'needs_review',
        b: 'needs_review',
        x: 'link_degraded',
      });
    });

    test('#111 AC-1: types and scope are exact and applied before limit', async () => {
      await load([
        said('a', 'faro'),
        said('b', 'faro'),
        said('c', 'faro', 'Texto neutro', { type: 'Rare' }),
        said('d', 'faro', 'Texto neutro', { scope: 'region-one' }),
        said('e', 'faro', 'Texto neutro', { type: 'Rare', scope: 'region-one' }),
        said('f', 'faro', 'Texto neutro', { type: 'Odd', scope: 'region' }),
      ]);
      const found = async (options: { types?: string[]; scope?: string; limit?: number }) =>
        ids(await search.search('faro', { limit: 20, ...options }));

      expect(await found({ types: ['Rare'], limit: 1 })).toEqual(['c']);
      expect(await found({ scope: 'region-one', limit: 1 })).toEqual(['d']);
      expect(await found({ types: ['Rare'], scope: 'region-one', limit: 1 })).toEqual(['e']);
      expect(await found({ types: ['Rare', 'Odd'] })).toEqual(['c', 'e', 'f']);
      expect(await found({ scope: 'region' })).toEqual(['f']);
      expect(await found({ types: ['Nothing'] })).toEqual([]);
      expect(await found({ scope: 'nowhere' })).toEqual([]);
    });

    test('#111 AC-1: a limit of 1 and of 20 are accepted, 0, 21 and 1.5 are refused', async () => {
      await load(
        Array.from({ length: 22 }, (_, i) => said(`n${String(i).padStart(2, '0')}`, 'faro')),
      );
      expect(await search.search('faro', { limit: 1 })).toHaveLength(1);
      expect(await search.search('faro', { limit: 20 })).toHaveLength(20);
      for (const limit of [0, 21, 1.5]) {
        await expect(search.search('faro', { limit }), `limit ${limit}`).rejects.toThrow(
          RangeError,
        );
      }
    });

    const CLAVE = [
      said('title', 'Registro en Cl@ve'),
      said('text', 'Identificarse', 'Sirve Cl@ve para entrar'),
      said('other', 'molino'),
    ];

    test('#111 AC-3: clave and Cl@ve find the same, and one matching word is enough', async () => {
      await load(CLAVE);
      const plainWord = await search.search('clave', { limit: 20 });
      expect(idSet(plainWord)).toEqual(['text', 'title']);
      expect(await search.search('Cl@ve', { limit: 20 })).toStrictEqual(plainWord);
      expect(await find('necesito ayuda urgente con mi clave')).toEqual(['text', 'title']);
    });

    test('#111 AC-3: operators and quotes are plain text', async () => {
      await load([
        said('both', 'clave seguro'),
        said('key', 'clave'),
        said('safe', 'seguro'),
        said('other', 'molino'),
      ]);
      const all = ['both', 'key', 'safe'];
      expect(await find('"clave" & !seguro | (x:*')).toEqual(all);
      expect(await find('clave <-> seguro')).toEqual(all);
      expect(await find('!clave')).toEqual(['both', 'key']);
      expect(await find("'clave' \\")).toEqual(['both', 'key']);
      expect(await find('cla:*')).toEqual([]);
      expect(await find(INJECTION)).toEqual([]);
      expect(await find('clave')).toEqual(['both', 'key']);
    });

    test('#111 AC-3: nothing to look for gives an empty list', async () => {
      await load([
        said('a', 'La casa de la que hablo', 'Lo que hay en el puerto, con @ y ¿? ...'),
        ...CLAVE,
      ]);
      for (const query of ['', '   ', '¿?!... —, ;', '"&|!():*', '@', 'de la que', 'en el con']) {
        expect(await search.search(query, { limit: 20 }), JSON.stringify(query)).toEqual([]);
      }
      expect(await find('de la que puerto')).toEqual(['a']);
    });

    test('#111 AC-5: a withdrawn node is never returned and takes no place within limit', async () => {
      await load([
        said('a', 'faro del puerto', 'Texto neutro', { status: 'withdrawn' }),
        said('b', 'faro del puerto'),
      ]);
      expect(ids(await search.search('faro del puerto', { limit: 1 }))).toEqual(['b']);
      expect(ids(await search.search('faro del puerto', { limit: 20 }))).toEqual(['b']);
    });
  });
}

const MIGRATION_DIR = new URL('../migrations/', import.meta.url);

// Every object of the current schema, and the extensions of the database.
const CATALOGUE = `
  with here as (select current_schema()::regnamespace as ns)
  select 'relation ' || c.relkind::text || ' ' || c.relname as item
    from pg_class c, here where c.relnamespace = here.ns
  union all
  select 'column ' || c.relname || '.' || a.attname || ' ' || format_type(a.atttypid, a.atttypmod)
    from pg_attribute a join pg_class c on c.oid = a.attrelid, here
   where c.relnamespace = here.ns and c.relkind <> 'i' and a.attnum > 0 and not a.attisdropped
  union all
  select 'constraint ' || conname from pg_constraint, here where connamespace = here.ns
  union all
  select 'function ' || proname from pg_proc, here where pronamespace = here.ns
  union all
  select 'type ' || typname from pg_type, here where typnamespace = here.ns
  union all
  select 'operator ' || oprname from pg_operator, here where oprnamespace = here.ns
  union all
  select 'ts config ' || cfgname from pg_ts_config, here where cfgnamespace = here.ns
  union all
  select 'ts dictionary ' || dictname from pg_ts_dict, here where dictnamespace = here.ns
  union all
  select 'trigger ' || t.tgname
    from pg_trigger t join pg_class c on c.oid = t.tgrelid, here where c.relnamespace = here.ns
  union all
  select 'extension ' || extname from pg_extension`;

// Keeps every statement and its values, as the database receives them.
const recording = (db: Db, log: { sql: string; params?: unknown[] }[]): Db => {
  const query =
    (run: Db['query']): Db['query'] =>
    <T>(sql: string, params?: unknown[]) => {
      log.push({ sql, params });
      return run<T>(sql, params);
    };
  return {
    query: query(db.query),
    exec: (sql) => db.exec(sql),
    transaction: (run) => db.transaction((tx) => run(recording(tx, log))),
    session: (run) => db.session((inner) => run(query(inner))),
  };
};

const LIFE_EVENTS_AND_PROCEDURES = ['LifeEvent', 'Procedure'];
const OWN_WORK = ['becoming-self-employed', 'self-employed-registration'];
const USED_CAR = ['buying-a-used-car', 'used-car-transfer'];

// Questions as people ask them, each with the nodes of the seed that answer it.
const QUESTIONS: [string, string[]][] = [
  ['Quiero montar mi propio negocio como persona física, ¿qué hago?', OWN_WORK],
  ['¿Cómo me doy de alta de autónomo?', OWN_WORK],
  ['Voy a empezar a trabajar por mi cuenta', OWN_WORK],
  ['¿Tengo que avisar a Hacienda de que comienzo una actividad?', OWN_WORK],
  ['¿Dónde pido mi número de la Seguridad Social para ser autónomo?', OWN_WORK],
  ['¿Puedo presentar el modelo 036 en papel?', ['self-employed-registration']],
  ['Voy a comprar un coche de segunda mano', USED_CAR],
  ['He comprado un vehículo a un vecino, ¿cómo lo pongo a mi nombre?', USED_CAR],
  ['¿Qué impuesto pago al comprar un coche usado?', USED_CAR],
  ['Vendo mi coche a un amigo, ¿tengo que comunicar la venta?', USED_CAR],
  ['¿Es obligatorio asegurar el coche?', ['compulsory-motor-insurance']],
  ['Necesito un seguro de responsabilidad civil para mi vehículo', ['compulsory-motor-insurance']],
  ['No tengo clave, ¿cómo me registro?', ['clave-registration']],
  ['¿Cómo consigo la Cl@ve para identificarme por internet?', ['clave-registration']],
  ['Quiero darme de alta en el sistema de identificación electrónica', ['clave-registration']],
  ['¿Cómo saco el certificado digital?', ['digital-certificate']],
  ['Quiero obtener el certificado de la FNMT con mi DNI', ['digital-certificate']],
  ['¿Se puede pedir el certificado electrónico por videollamada?', ['digital-certificate']],
  ['¿Cuándo tengo que declarar el IVA?', ['vat-quarterly-return']],
  ['¿Para qué sirve el modelo 303?', ['vat-quarterly-return']],
  ['plazos de cada trimestre para el IVA', ['vat-quarterly-return']],
  ['¿Tengo que hacer pagos fraccionados del IRPF?', ['income-tax-instalment']],
  ['¿Quién tiene que presentar el modelo 130?', ['income-tax-instalment']],
  ['pagos a cuenta de la renta por mi actividad económica', ['income-tax-instalment']],
];

// What only the PostgreSQL search shows. `open` gives a migrated database, `openEmpty` none.
function searchPostgres(open: () => Promise<Db>, openEmpty: () => Promise<Db>): void {
  describe('search', () => {
    let db: Db;
    let graph: GraphPort;
    let search: SearchPort;
    const start = async () => {
      db = await open();
      graph = createPostgresGraph(db);
      search = createPostgresSearch(db);
    };
    const load = (nodes: ModelNode[]) => graph.loadGraph(graphOf(nodes), directions);

    test('#111 AC-1: a limit out of range is refused before any query', async () => {
      const untouchable = async (): Promise<never> => {
        throw new Error('no query expected');
      };
      const closed = createPostgresSearch({
        query: untouchable,
        exec: untouchable,
        transaction: untouchable,
        session: untouchable,
      });
      for (const limit of [0, 21, 1.5]) {
        await expect(closed.search('faro', { limit }), `limit ${limit}`).rejects.toThrow(
          RangeError,
        );
      }
    });

    test('#111 AC-2: migration 0007 adds one expression index on nodes and nothing else', async () => {
      const empty = await openEmpty();
      const files = readdirSync(MIGRATION_DIR)
        .filter((name) => name.endsWith('.sql'))
        .sort();
      const added = files.filter((name) => name.startsWith('0007_'));
      expect(added).toHaveLength(1);
      const apply = (name: string) =>
        empty.exec(readFileSync(new URL(name, MIGRATION_DIR), 'utf8'));
      const catalogue = async () =>
        (await empty.query<{ item: string }>(CATALOGUE)).rows.map((row) => row.item).sort();

      for (const name of files.filter((file) => file < '0007')) await apply(name);
      const before = await catalogue();
      await apply(added[0]!);
      const after = await catalogue();

      expect(before.filter((item) => !after.includes(item))).toEqual([]);
      const created = after.filter((item) => !before.includes(item));
      expect(created).toEqual([expect.stringMatching(/^relation i /)]);

      const { rows } = await empty.query<{
        on_table: string;
        method: string;
        keys: string;
        definition: string;
      }>(
        `select t.relname as on_table, m.amname as method, i.indkey::text as keys,
                pg_get_indexdef(i.indexrelid) as definition
           from pg_index i
           join pg_class c on c.oid = i.indexrelid
           join pg_class t on t.oid = i.indrelid
           join pg_am m on m.oid = c.relam
          where c.relname = $1 and c.relnamespace = current_schema()::regnamespace`,
        [created[0]!.replace('relation i ', '')],
      );
      // A key of 0 is an expression, not a column.
      expect(rows).toMatchObject([{ on_table: 'nodes', method: 'gin', keys: '0' }]);
      const definition = rows[0]!.definition;
      expect(definition).toMatch(/'spanish'::regconfig/);
      expect(definition).toMatch(/title.*'A'.*description.*'B'/s);
    });

    test('#111 AC-2: the search query can use the index', async () => {
      await start();
      await graph.loadGraph(seed, directions);
      const log: { sql: string; params?: unknown[] }[] = [];
      await createPostgresSearch(recording(db, log)).search('coche usado', { limit: 5 });
      const statement = log.find(({ sql }) => sql.includes('ts_rank'));
      expect(statement?.sql).toContain('to_tsvector');
      const plan = await db.transaction(async (tx) => {
        await tx.exec('set local enable_seqscan = off');
        return (await tx.query(`explain ${statement!.sql}`, statement!.params)).rows;
      });
      const { rows } = await db.query<{ indexname: string }>(
        `select indexname from pg_indexes
          where schemaname = current_schema() and tablename = 'nodes'
            and indexdef like '%to_tsvector%'`,
      );
      expect(rows).toHaveLength(1);
      expect(JSON.stringify(plan)).toContain(rows[0]!.indexname);
    });

    test('#111 AC-2: after a second load the new title is found and the old one is not', async () => {
      await start();
      await load([said('a', 'faro')]);
      expect(ids(await search.search('faro', { limit: 5 }))).toEqual(['a']);
      await load([said('a', 'molino')]);
      expect(ids(await search.search('molino', { limit: 5 }))).toEqual(['a']);
      expect(await search.search('faro', { limit: 5 })).toEqual([]);
    });

    test('#111 AC-2: the title weighs more than the description, in Spanish', async () => {
      await start();
      await load([said('a', 'puerto', 'faro'), said('b', 'faro', 'puerto')]);
      const hits = await search.search('faros', { limit: 5 });
      expect(ids(hits)).toEqual(['b', 'a']);
      expect(hits[0]!.score).toBeGreaterThan(hits[1]!.score);
    });

    test('#111 AC-3: what a person writes is only ever a bound value', async () => {
      await start();
      const log: { sql: string; params?: unknown[] }[] = [];
      await createPostgresSearch(recording(db, log)).search('zzqx', { limit: 5 });
      expect(log.filter(({ sql }) => sql.includes('zzqx'))).toEqual([]);
      expect(log.some(({ params }) => JSON.stringify(params)?.includes('zzqx'))).toBe(true);
    });

    test('#111 AC-5: the questions about the seed find their life event or procedure', async () => {
      await start();
      await graph.loadGraph(seed, directions);
      const answers = new Set(QUESTIONS.flatMap(([, expected]) => expected));
      expect([...answers].sort()).toEqual(
        seed.nodes
          .filter((n) => LIFE_EVENTS_AND_PROCEDURES.includes(n.type))
          .map((n) => n.id)
          .sort(),
      );
      expect(QUESTIONS.length).toBeGreaterThanOrEqual(24);

      const missed: string[] = [];
      for (const [question, expected] of QUESTIONS) {
        const found = ids(
          await search.search(question, { types: LIFE_EVENTS_AND_PROCEDURES, limit: 5 }),
        );
        if (!expected.some((id) => found.includes(id))) {
          missed.push(`${question} -> ${found.join(', ')}`);
        }
      }
      expect(QUESTIONS.length - missed.length, missed.join('\n')).toBeGreaterThanOrEqual(23);
    });
  });
}

describe('AC-10: in-memory adapter', () => {
  searchContract(async () => memorySearchStore());
  contract(async () => createMemoryGraph());
  observationContract(async () => {
    const graph = createMemoryGraph();
    return { graph, observations: createMemoryObservations(graph) };
  });
});

describe('AC-10: PostgreSQL adapter on PGlite', () => {
  const open = async (): Promise<Db> => {
    await emptySchema(pglite);
    const db = pgliteDb(pglite);
    await migrate(db);
    return db;
  };
  contract(async () => createPostgresGraph(await open()));
  observationContract(async () => postgresStore(await open()));
  searchContract(async () => postgresSearchStore(await open()));
  searchPostgres(open, async () => {
    await emptySchema(pglite);
    return pgliteDb(pglite);
  });
  postgres(open);
  graphLoad(async () => {
    await emptySchema(pglite);
    return pgliteDb(pglite);
  });
  sourceCache(async () => {
    const db = await open();
    await createPostgresGraph(db).loadGraph(small(), directions);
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
  observationContract(async () => postgresStore(await open()));
  searchContract(async () => postgresSearchStore(await open()));
  searchPostgres(open, async () => {
    await pool.query(`drop schema if exists ${schema} cascade`);
    await pool.query(`create schema ${schema}`);
    return pgDb(pool);
  });
  postgres(open);
  sourceCache(async () => {
    const db = await open();
    await createPostgresGraph(db).loadGraph(small(), directions);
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
      session: async () => {
        throw new Error('one statement needs no session');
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
    await createPostgresGraph(db).loadGraph(small(), directions);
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
        directions,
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

    test('#81 AC-4: read-source prints the effective status', async () => {
      await createPostgresObservations(db).record(
        seen(pointed('guide', HTML, ZONE.locator), { status: 'link_degraded' }),
      );
      const result = await run(['read-source', 'guide']);
      expect(output(result.stdout).verified).toBe(
        'last_verified: 2026-02-01 · status: link_degraded',
      );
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

describe.skipIf(!SERVER)('the lock of a watch job on a real server', () => {
  const schema = `lock_${randomUUID().replaceAll('-', '')}`;
  const holder = `holder_${schema}`.slice(0, 63);
  const options = `-c search_path=${schema}`;
  let pools: Pool[] = [];

  beforeAll(async () => {
    pools = [holder, 'other'].map((application_name) => {
      const pool = new Pool({ connectionString: SERVER, options, application_name });
      pool.on('error', () => {});
      return pool;
    });
    await pools[1]!.query(`create schema ${schema}`);
  });

  afterAll(async () => {
    try {
      await pools[1]?.query(`drop schema if exists ${schema} cascade`);
    } finally {
      for (const pool of pools) await pool.end();
    }
  });

  test('#87 AC-3: the lock refuses the second pool and ends with the connection that held it', async () => {
    const [first, second] = pools as [Pool, Pool];
    let now = Date.parse('2027-01-10T12:00:00.000Z');
    let held: { reached: () => void; released: Promise<void> } | undefined;
    const run = (pool: Pool, argv: string[]) =>
      runCli(argv, {
        env: {},
        // The deadline of a request never comes; a shorter wait passes at once, and the time with it.
        clock: {
          now: () => new Date(now),
          sleep: (ms) => {
            if (ms >= 10_000) return new Promise<void>(() => {});
            now += ms;
            return Promise.resolve();
          },
        },
        transport: async () => {
          const gate = held;
          held = undefined;
          if (gate) {
            gate.reached();
            await gate.released;
          }
          return { status: 404, headers: new Headers(), body: (async function* () {})() };
        },
        connect: async () => ({ db: pgDb(pool), close: async () => {} }),
      });
    expect(await run(second, ['graph', 'load'])).toMatchObject({ exitCode: 0, stderr: '' });

    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    const reached = new Promise<void>((resolve) => (held = { reached: resolve, released }));
    const holding = run(first, ['watch', 'links']);
    await reached;
    expect(await run(second, ['watch', 'links'])).toEqual({
      exitCode: 1,
      stdout: '',
      stderr: 'watch links is already running in another process: nothing was run\n',
    });

    // The connection dies: nothing unlocks.
    const { rows } = await second.query(
      `select pg_terminate_backend(l.pid) as ended from pg_locks l
         join pg_stat_activity a on a.pid = l.pid
        where l.locktype = 'advisory' and a.application_name = $1`,
      [holder],
    );
    expect(rows).toEqual([{ ended: true }]);
    await expect
      .poll(async () => (await run(second, ['watch', 'links'])).exitCode, { timeout: 10_000 })
      .toBe(0);
    release();
    await holding;
  });
});

describe('#115 AC-5: in-memory usage store', () => {
  usageContract(async () => createMemoryLlmUsage());
});

describe('#115 AC-5: PostgreSQL usage store on PGlite', () => {
  const open = async (): Promise<Db> => {
    await emptySchema(pglite);
    const db = pgliteDb(pglite);
    await migrate(db);
    return db;
  };
  usageContract(async () => createPostgresLlmUsage(await open()));
  usageRows(open);
});

describe.skipIf(!SERVER)('#115 AC-5: PostgreSQL usage store on a real server', () => {
  const schema = `usage_${randomUUID().replaceAll('-', '')}`;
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

  const open = async (): Promise<Db> => {
    await pool.query(`drop schema if exists ${schema} cascade`);
    await pool.query(`create schema ${schema}`);
    const db = pgDb(pool);
    await migrate(db);
    return db;
  };
  usageContract(async () => createPostgresLlmUsage(await open()));
  usageRows(open);
  usageLock(open);
});
