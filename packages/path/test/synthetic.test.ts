// `./synthetic.ts` exports `syntheticGraph(): PathGraph`; the benchmark uses it too.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import {
  procedurePath,
  subgraphFor,
  type Notebook,
  type PathGraph,
} from '../src/index.ts';
import { load, SEED } from './helpers.ts';
import { syntheticGraph } from './synthetic.ts';

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('AC-5: the synthetic graph', () => {
  let graph: PathGraph;
  let main: string;
  let notebook: Notebook;
  let stepIds: string[];

  const typeOf = (id: string): string | undefined => graph.nodes.find((n) => n.id === id)?.type;
  const targets = (from: string, type: string): string[] => [
    ...new Set(graph.edges.filter((e) => e.from === from && e.type === type).map((e) => e.to)),
  ];
  const stepEdges = (): PathGraph['edges'] => {
    const own = new Set(stepIds);
    return graph.edges.filter((e) => e.type === 'precedes' && own.has(e.from) && own.has(e.to));
  };

  beforeAll(() => {
    graph = syntheticGraph();
    const procedures = graph.nodes.filter((node) => node.type === 'Procedure');
    // The procedure the graph is about is the one with the most steps.
    main = procedures
      .map((node) => ({ id: node.id, steps: targets(node.id, 'has_step').length }))
      .sort((a, b) => b.steps - a.steps)[0].id;
    stepIds = targets(main, 'has_step');
    notebook = procedurePath(graph, main, {});
  });

  test('it is always the same, with no randomness but a seeded one and no clock', () => {
    expect(JSON.stringify(syntheticGraph()) === JSON.stringify(graph)).toBe(true);
    expect(read('./synthetic.ts')).not.toMatch(/Math\.random|\bDate\b|performance|hrtime/);
  });

  test('ids are fictitious and addresses are under https://example.org/', async () => {
    const real = new Set((await load(SEED)).nodes.map((node) => node.id));
    expect(graph.nodes.filter((node) => real.has(node.id)).map((node) => node.id)).toEqual([]);
    const addresses = graph.nodes.flatMap((node) =>
      [node.url, node.fallback_url].filter((url) => url !== undefined),
    );
    expect(addresses.length).toBeGreaterThan(0);
    expect(addresses.filter((url) => !String(url).startsWith('https://example.org/'))).toEqual([]);
  });

  test('the subgraph of the procedure keeps at least 1000 nodes', () => {
    expect(subgraphFor(graph, main).nodes.length).toBeGreaterThanOrEqual(1000);
  });

  test('at least 400 steps joined by precedes, with branches that join again', () => {
    expect(stepIds.length).toBeGreaterThanOrEqual(400);
    const edges = stepEdges();
    const joined = new Set(edges.flatMap((e) => [e.from, e.to]));
    expect(stepIds.filter((id) => !joined.has(id)).length).toBe(0);
    const repeated = (ids: string[]): boolean => new Set(ids).size < ids.length;
    expect(repeated(edges.map((e) => e.from)), 'a step branches').toBe(true);
    expect(repeated(edges.map((e) => e.to)), 'branches join').toBe(true);
  });

  test('at least 100 prerequisites, shared, at least 20 deep, with a one_of group', () => {
    const asked = graph.edges.filter((e) => e.type === 'requires' && typeOf(e.from) === 'Procedure');
    expect(new Set(asked.map((e) => e.to)).size).toBeGreaterThanOrEqual(100);
    expect(
      new Set(asked.map((e) => e.to)).size < asked.length,
      'a prerequisite is shared',
    ).toBe(true);
    expect(asked.some((e) => e.one_of !== undefined)).toBe(true);

    const known = new Map<string, number>();
    const depth = (id: string): number => {
      const found = known.get(id);
      if (found !== undefined) return found;
      const below = asked.filter((e) => e.from === id && e.one_of === undefined);
      const value = Math.max(0, ...below.map((e) => 1 + depth(e.to)));
      known.set(id, value);
      return value;
    };
    expect(depth(main)).toBeGreaterThanOrEqual(20);
  });

  test('documents, channels and official pages are shared by several steps', () => {
    const own = new Set(stepIds);
    for (const [relation, type] of [
      ['requires', 'Document'],
      ['via', 'Channel'],
      ['done_at', 'OfficialPage'],
    ]) {
      const uses = graph.edges
        .filter((e) => own.has(e.from) && e.type === relation && typeOf(e.to) === type)
        .map((e) => e.to);
      expect(new Set(uses).size < uses.length, `a ${type} is shared`).toBe(true);
    }
  });

  test('conditions over at least 5 variables and at least 5 obligations', () => {
    expect(subgraphFor(graph, main).variables.length).toBeGreaterThanOrEqual(5);
    expect(targets(main, 'triggers_obligation').length).toBeGreaterThanOrEqual(5);
  });

  test('the notebook has every step, in an order that respects every precedes edge', () => {
    const order = notebook.steps.map((step) => step.id);
    expect(order.length).toBe(stepIds.length);
    expect([...order].sort()).toEqual([...stepIds].sort());
    const at = new Map(order.map((id, i) => [id, i] as const));
    const broken = stepEdges().filter((e) => (at.get(e.from) ?? 0) >= (at.get(e.to) ?? 0));
    expect(broken.length).toBe(0);
  });

  test('the notebook has every prerequisite once', () => {
    // The chain of plain `requires`, plus the options of the groups that the chain holds.
    const chain = new Set([main]);
    for (const from of chain) {
      for (const e of graph.edges) {
        if (e.from === from && e.type === 'requires' && e.one_of === undefined) chain.add(e.to);
      }
    }
    const expected = new Set([...chain].flatMap((id) => targets(id, 'requires')));
    const listed = notebook.prerequisites.flatMap((choice) => choice.options.map((o) => o.id));
    expect(expected.size).toBeGreaterThanOrEqual(100);
    expect([...listed].sort()).toEqual([...expected].sort());
    expect(notebook.prerequisites.some((choice) => choice.one_of !== null)).toBe(true);
  });

  test('the notebook has every obligation', () => {
    expect(notebook.obligations.map((o) => o.id)).toEqual(
      targets(main, 'triggers_obligation').sort(),
    );
  });
});

test('AC-4: path:bench is its own command, outside make test and make harness', () => {
  const { scripts } = JSON.parse(read('../../../package.json')) as {
    scripts: Record<string, string>;
  };
  expect(scripts['path:bench']).toBe('node packages/path/bench/path.ts');
  const others = Object.entries(scripts).filter(([name]) => name !== 'path:bench');
  expect(others.filter(([, command]) => command.includes('bench'))).toEqual([]);
  expect(read('../../../Makefile')).not.toContain('bench');
});
