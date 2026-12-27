import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  loadGraph,
  parseVocabulary,
  type Condition,
  type ModelEdge,
  type ModelNode,
  type Variable,
} from '@ventanilla/graph-schema';
import { beforeAll, describe, expect, test } from 'vitest';
import { canonicalJson, hash } from '../src/hash.ts';
import {
  PathError,
  procedurePath,
  subgraphFor,
  type Answers,
  type PathGraph,
} from '../src/index.ts';

const node = (id: string, type: string, extra: Record<string, string> = {}): ModelNode => ({
  id,
  type,
  title: `Title of ${id}`,
  description: `Description of ${id}`,
  url: `https://example.org/${id}`,
  locator: 'page',
  status: 'ok',
  ...extra,
});

const gone = (id: string, type: string): ModelNode => node(id, type, { status: 'withdrawn' });

const requirement = (id: string, condition: Condition, status = 'ok'): ModelNode => ({
  id,
  type: 'Requirement',
  status,
  condition,
});

const edge = (from: string, type: string, to: string, one_of?: string): ModelEdge =>
  one_of === undefined ? { from, type, to } : { from, type, to, one_of };

const flag = (id: string): Variable => ({ id, question: `Question ${id}?`, type: 'boolean' });
const equals = (name: string): Condition => ({ op: 'equals', var: name, value: true });

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const edgeKey = (e: ModelEdge): string[] => [e.from, e.type, e.to, String(e.one_of ?? '')];
const byEdge = (a: ModelEdge, b: ModelEdge): number => {
  const other = edgeKey(b);
  return edgeKey(a).reduce((result, part, i) => result || compare(part, other[i]), 0);
};

// What `subgraphFor` must return for the kept parts, whatever the order they are written in.
const expected = (
  graph: PathGraph,
  nodeIds: string[],
  edges: ModelEdge[],
  variableIds: string[],
): PathGraph => ({
  graph_version: graph.graph_version,
  nodes: graph.nodes
    .filter((n) => nodeIds.includes(n.id))
    .sort((a, b) => compare(a.id, b.id)),
  edges: [...edges].sort(byEdge),
  variables: graph.variables
    .filter((v) => variableIds.includes(v.id))
    .sort((a, b) => compare(a.id, b.id)),
});

const reversed = (graph: PathGraph): PathGraph => ({
  ...graph,
  nodes: [...graph.nodes].reverse(),
  edges: [...graph.edges].reverse(),
  variables: [...graph.variables].reverse(),
});

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

// A string, so that a failure never serializes an error object.
function outcome(graph: PathGraph, id: string): string {
  try {
    subgraphFor(graph, id);
  } catch (error) {
    return error instanceof PathError ? error.code : `another error: ${String(error)}`;
  }
  return 'no error';
}

const GATED = ['proc', 'pre', 'deep', 'opt-a', 'duty', 's1', 'doc', 'form', 'chan'];

const KEPT_NODES = [
  ...['proc', 'pre', 'deep', 'opt-a', 'opt-b', 'far-a', 'far-b', 'duty'],
  ...['s1', 's2', 'doc', 'Zdoc', 'form', 'chan', 'page'],
  ...GATED.map((id) => `gate-${id}`),
];

const KEPT_EDGES = [
  edge('proc', 'requires', 'pre'),
  edge('pre', 'requires', 'deep'),
  edge('proc', 'requires', 'opt-a', 'way'),
  edge('proc', 'requires', 'opt-b', 'way'),
  edge('deep', 'requires', 'far-a', 'far'),
  edge('deep', 'requires', 'far-b', 'far'),
  edge('proc', 'has_step', 's1'),
  edge('proc', 'has_step', 's2'),
  edge('s1', 'precedes', 's2'),
  edge('s1', 'requires', 'doc'),
  edge('s1', 'requires', 'form'),
  edge('s1', 'requires', 'Zdoc', 'b'),
  edge('s1', 'requires', 'Zdoc'),
  edge('s1', 'requires', 'Zdoc', 'B'),
  edge('s1', 'via', 'chan'),
  edge('s1', 'done_at', 'page'),
  edge('proc', 'triggers_obligation', 'duty'),
  ...GATED.map((id) => edge(id, 'applies_if', `gate-${id}`)),
];

const nested: Condition = {
  op: 'not',
  condition: {
    op: 'and',
    conditions: [
      { op: 'in', var: 'v-nested-in', values: [true] },
      { op: 'or', conditions: [equals('v-nested-or')] },
    ],
  },
};

// Everything the subgraph keeps, plus everything it must leave out.
const full = (): PathGraph => ({
  graph_version: '9.8.7',
  nodes: [
    ...['proc', 'pre', 'deep', 'opt-a', 'opt-b', 'far-a', 'far-b', 'duty'].map((id) =>
      node(id, 'Procedure'),
    ),
    ...['opt-need', 'duty-need', 'pre-duty', 'stray-proc'].map((id) => node(id, 'Procedure')),
    node('s2', 'Step'),
    node('s1', 'Step'),
    node('stray-step', 'Step'),
    node('doc', 'Document'),
    node('Zdoc', 'Document'),
    node('stray-doc', 'Document'),
    node('form', 'FormOrFee'),
    node('chan', 'Channel', { kind: 'online' }),
    node('stray-chan', 'Channel', { kind: 'online' }),
    node('page', 'OfficialPage'),
    node('stray-page', 'OfficialPage'),
    node('agency', 'Agency'),
    node('article', 'Article'),
    node('norm', 'Norm'),
    node('event', 'LifeEvent'),
    ...GATED.map((id) => requirement(`gate-${id}`, id === 'proc' ? nested : equals(`v-${id}`))),
    requirement('gate-stray', equals('v-stray')),
  ],
  edges: [
    ...KEPT_EDGES,
    edge('opt-a', 'requires', 'opt-need'),
    edge('duty', 'requires', 'duty-need'),
    edge('pre', 'triggers_obligation', 'pre-duty'),
    edge('stray-proc', 'applies_if', 'gate-stray'),
    edge('s1', 'precedes', 'stray-step'),
    edge('proc', 'competence_of', 'agency'),
    edge('proc', 'regulated_by', 'article'),
    edge('article', 'part_of', 'norm'),
    edge('event', 'involves', 'proc'),
    // Targets of a type that the relation does not read.
    edge('proc', 'requires', 'stray-doc'),
    edge('proc', 'has_step', 'stray-doc'),
    edge('proc', 'triggers_obligation', 'stray-doc'),
    edge('proc', 'applies_if', 'stray-doc'),
    edge('s1', 'requires', 'stray-proc'),
    edge('s1', 'via', 'stray-page'),
    edge('s1', 'done_at', 'stray-chan'),
  ],
  variables: [
    ...GATED.filter((id) => id !== 'proc').map((id) => flag(`v-${id}`)),
    flag('v-nested-or'),
    flag('v-nested-in'),
    flag('v-stray'),
    flag('v-unused'),
  ],
});

const KEPT_VARIABLES = [
  ...GATED.filter((id) => id !== 'proc').map((id) => `v-${id}`),
  'v-nested-or',
  'v-nested-in',
];

describe('subgraphFor', () => {
  test('AC-1: it keeps only what one procedure can read, sorted by code unit', () => {
    const graph = full();
    const result = subgraphFor(graph, 'proc');
    expect(result).toStrictEqual(expected(graph, KEPT_NODES, KEPT_EDGES, KEPT_VARIABLES));
    expect(result.nodes[0].id).toBe('Zdoc');
    expect(result.edges.filter((e) => e.to === 'Zdoc').map((e) => e.one_of)).toEqual([
      undefined,
      'B',
      'b',
    ]);
  });

  test('AC-1: the order of the input does not matter', () => {
    expect(subgraphFor(reversed(full()), 'proc')).toStrictEqual(subgraphFor(full(), 'proc'));
  });

  test('AC-1: the input is not mutated and the result is a fixed point', () => {
    const graph = deepFreeze(full());
    const result = subgraphFor(graph, 'proc');
    expect(graph).toStrictEqual(full());
    expect(subgraphFor(result, 'proc')).toStrictEqual(result);
  });

  test('AC-1: withdrawn nodes are kept, but nothing is read from them', () => {
    const kept = [
      edge('proc', 'has_step', 's1'),
      edge('proc', 'has_step', 's2'),
      edge('s1', 'precedes', 's2'),
      edge('s2', 'requires', 'old-doc'),
      edge('s2', 'applies_if', 'old-gate'),
      edge('proc', 'requires', 'old-pre'),
      edge('proc', 'requires', 'old-opt', 'way'),
    ];
    const graph: PathGraph = {
      graph_version: '9.8.7',
      nodes: [
        node('proc', 'Procedure'),
        gone('s1', 'Step'),
        node('s2', 'Step'),
        gone('old-doc', 'Document'),
        gone('old-pre', 'Procedure'),
        gone('old-opt', 'Procedure'),
        requirement('old-gate', equals('v-old'), 'withdrawn'),
        node('doc', 'Document'),
        node('chan', 'Channel'),
        node('need', 'Procedure'),
        requirement('hidden', equals('v-hidden')),
      ],
      edges: [
        ...kept,
        edge('s1', 'requires', 'doc'),
        edge('s1', 'via', 'chan'),
        edge('s1', 'applies_if', 'hidden'),
        edge('old-doc', 'applies_if', 'hidden'),
        edge('old-pre', 'requires', 'need'),
        edge('old-pre', 'applies_if', 'hidden'),
        edge('old-opt', 'applies_if', 'hidden'),
      ],
      variables: [flag('v-old'), flag('v-hidden')],
    };
    const nodes = ['proc', 's1', 's2', 'old-doc', 'old-pre', 'old-opt', 'old-gate'];
    expect(subgraphFor(graph, 'proc')).toStrictEqual(expected(graph, nodes, kept, []));
  });

  test('AC-1: a withdrawn procedure keeps only its steps and the order between them', () => {
    const graph = full();
    const withdrawn: PathGraph = {
      ...graph,
      nodes: graph.nodes.map((n) => (n.id === 'proc' ? { ...n, status: 'withdrawn' } : n)),
    };
    const kept = [
      edge('proc', 'has_step', 's1'),
      edge('proc', 'has_step', 's2'),
      edge('s1', 'precedes', 's2'),
    ];
    expect(subgraphFor(withdrawn, 'proc')).toStrictEqual(
      expected(withdrawn, ['proc', 's1', 's2'], kept, []),
    );
  });

  test.each(['nothing', 's1', 'agency'])('AC-1: "%s" is an unknown procedure', (id) => {
    expect(outcome(full(), id)).toBe('unknown_procedure');
  });
});

const GRAPH = new URL('../../../graph/', import.meta.url);

let seed: PathGraph;

beforeAll(async () => {
  const loaded = await loadGraph(fileURLToPath(GRAPH));
  const vocabulary = parseVocabulary(readFileSync(new URL('vocabulary.yaml', GRAPH), 'utf8'));
  if (!loaded.ok || !vocabulary.ok) throw new Error('graph/ does not load');
  seed = { ...loaded.model, graph_version: vocabulary.registry.graph_version };
});

const procedures = (): string[] => {
  const ids = seed.nodes.filter((n) => n.type === 'Procedure').map((n) => n.id);
  expect(ids.length).toBeGreaterThan(0);
  return ids;
};

// Every combination of answers, each variable also unanswered.
const combinations = (variables: Variable[]): Answers[] =>
  variables.reduce<Answers[]>(
    (all, variable) =>
      all.flatMap((answers) => [
        answers,
        ...(variable.type === 'boolean' ? [true, false] : variable.values).map((value) => ({
          ...answers,
          [variable.id]: value,
        })),
      ]),
    [{}],
  );

describe('the seed', () => {
  test('AC-2: the notebook of the subgraph equals the notebook of the graph', () => {
    let answered = 0;
    for (const id of procedures()) {
      const subgraph = subgraphFor(seed, id);
      for (const answers of combinations(subgraph.variables)) {
        answered += Object.keys(answers).length;
        expect(procedurePath(subgraph, id, answers), `${id} ${JSON.stringify(answers)}`).toEqual(
          procedurePath(seed, id, answers),
        );
      }
    }
    expect(answered).toBeGreaterThan(0);
  });

  test('AC-2: the subgraph of self-employed-registration has no context nodes', () => {
    const context = ['Norm', 'Article', 'Agency', 'LifeEvent'];
    expect(seed.nodes.some((n) => context.includes(n.type))).toBe(true);
    const found = subgraphFor(seed, 'self-employed-registration').nodes;
    expect(found.filter((n) => context.includes(n.type)).map((n) => n.id)).toEqual([]);
  });

  test('AC-4: the fingerprint is the hash of the subgraph', () => {
    for (const id of procedures()) {
      const subgraph = subgraphFor(seed, id);
      const { nodes, edges, variables } = subgraph;
      const { fingerprint } = procedurePath(seed, id, {});
      expect(fingerprint, id).toMatch(/^[0-9a-f]{16}$/);
      expect(fingerprint, id).toBe(hash(canonicalJson({ nodes, edges, variables })));
      for (const answers of combinations(variables)) {
        expect(procedurePath(seed, id, answers).fingerprint, id).toBe(fingerprint);
      }
      expect(procedurePath(subgraph, id, {}).fingerprint, id).toBe(fingerprint);
      const later = { ...seed, graph_version: `${seed.graph_version}-later` };
      expect(procedurePath(later, id, {}).fingerprint, id).toBe(fingerprint);
    }
  });

  test('AC-4: it changes with a title of the subgraph and with no other', () => {
    for (const id of procedures()) {
      const inside = new Set(subgraphFor(seed, id).nodes.map((n) => n.id));
      const { fingerprint } = procedurePath(seed, id, {});
      const changed = seed.nodes.filter((target) => {
        const edited: PathGraph = {
          ...seed,
          nodes: seed.nodes.map((n) => (n === target ? { ...n, title: `${n.title} edited` } : n)),
        };
        return procedurePath(edited, id, {}).fingerprint !== fingerprint;
      });
      expect(changed.map((n) => n.id).sort(), id).toEqual([...inside].sort());
    }
  });
});
