import type { ModelEdge, ModelNode } from '@ventanilla/graph-schema';
import { describe, expect, test } from 'vitest';
import { PathError, procedurePath, type Answers, type PathGraph } from '../src/index.ts';

// An edge as `from>to`, or `from>to>group`.
const edge = (spec: string): ModelEdge => {
  const [from, to, group] = spec.split('>');
  const base = { from, type: 'requires', to };
  return group === undefined ? base : { ...base, one_of: group };
};

const procedure = (id: string, status = 'ok'): ModelNode => ({
  id,
  type: 'Procedure',
  title: `Title of ${id}`,
  description: `Description of ${id}`,
  url: `https://example.org/${id}`,
  locator: 'page',
  status,
});

interface Setup {
  // Procedures that apply only when the variable of the same id is true.
  gated?: string[];
  withdrawn?: string[];
}

function graphOf(specs: string[], { gated = [], withdrawn = [] }: Setup = {}): PathGraph {
  const edges = specs.map(edge);
  const names = [...new Set(['r', ...edges.flatMap((e) => [e.from, e.to])])];
  return {
    graph_version: '1.0.0',
    nodes: [
      ...names.map((id) => procedure(id, withdrawn.includes(id) ? 'withdrawn' : 'ok')),
      ...gated.map(
        (id): ModelNode => ({
          id: `gate-${id}`,
          type: 'Requirement',
          status: 'ok',
          condition: { op: 'equals', var: id, value: true },
        }),
      ),
    ],
    edges: [...edges, ...gated.map((id) => ({ from: id, type: 'applies_if', to: `gate-${id}` }))],
    variables: gated.map((id) => ({ id, question: `${id}?`, type: 'boolean' as const })),
  };
}

const reversed = (graph: PathGraph): PathGraph => ({
  ...graph,
  nodes: [...graph.nodes].reverse(),
  edges: [...graph.edges].reverse(),
});

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

// Each entry as [group name, "id:applies id:applies"].
const prerequisites = (graph: PathGraph, answers: Answers): [string | null, string][] =>
  procedurePath(deepFreeze(graph), 'r', answers).prerequisites.map((choice) => [
    choice.one_of,
    choice.options.map((option) => `${option.id}:${option.applies}`).join(' '),
  ]);

type Row = [
  name: string,
  specs: string[],
  setup: Setup,
  answers: Answers,
  expected: [string | null, string][],
];

const TABLE: Row[] = [
  [
    'a shared prerequisite appears once, dependencies first',
    ['r>a', 'r>b', 'a>c', 'b>c'],
    {},
    {},
    [
      [null, 'c:yes'],
      [null, 'a:yes'],
      [null, 'b:yes'],
    ],
  ],
  [
    'groups with the same options are one entry, with the smallest name',
    ['r>a', 'a>d>x', 'a>e>x', 'r>d>y', 'r>e>y'],
    {},
    {},
    [
      ['x', 'd:yes e:yes'],
      [null, 'a:yes'],
    ],
  ],
  [
    'a group is dropped when one of its options is required on its own',
    ['r>a>x', 'r>b>x', 'r>b'],
    {},
    {},
    [[null, 'b:yes']],
  ],
  [
    'a group stays when the option in the chain is unknown',
    ['r>a>x', 'r>b>x', 'r>c', 'c>b'],
    { gated: ['c'] },
    {},
    [
      ['x', 'a:yes b:yes'],
      [null, 'b:unknown'],
      [null, 'c:unknown'],
    ],
  ],
  [
    'a prerequisite applies if some procedure that asks for it does',
    ['r>a', 'r>b', 'a>c', 'b>c'],
    { gated: ['a', 'b'] },
    { a: false },
    [
      [null, 'c:unknown'],
      [null, 'b:unknown'],
    ],
  ],
  [
    'what only a procedure that does not apply asks for is absent',
    ['r>a', 'a>c'],
    { gated: ['a'] },
    { a: false },
    [],
  ],
  [
    'the prerequisites of an option are not lifted',
    ['r>a>x', 'r>b>x', 'a>c'],
    {},
    {},
    [['x', 'a:yes b:yes']],
  ],
  [
    'withdrawn targets are ignored and not followed',
    ['r>a>x', 'r>b>x', 'r>c', 'c>d'],
    { withdrawn: ['a', 'c'] },
    {},
    [['x', 'b:yes']],
  ],
];

describe('prerequisites', () => {
  test.each(TABLE)('AC-9: %s', (_name, specs, setup, answers, expected) => {
    expect(prerequisites(graphOf(specs, setup), answers)).toEqual(expected);
    expect(prerequisites(reversed(graphOf(specs, setup)), answers)).toEqual(expected);
  });

  test.each<Row>([
    [
      'a chained prerequisite needs its own conditions',
      ['r>a', 'a>c'],
      { gated: ['c'] },
      { c: false },
      [[null, 'a:yes']],
    ],
    [
      'an option needs the procedure that holds the group',
      ['r>a', 'a>d>x', 'a>e>x'],
      { gated: ['a'] },
      {},
      [
        ['x', 'd:unknown e:unknown'],
        [null, 'a:unknown'],
      ],
    ],
    [
      'an option that does not apply is left out, and groups are compared afterwards',
      ['r>a', 'a>d>x', 'a>e>x', 'r>d>y', 'r>e>y', 'r>f>y'],
      { gated: ['f'] },
      { f: false },
      [
        ['x', 'd:yes e:yes'],
        [null, 'a:yes'],
      ],
    ],
    [
      'a merged option applies if it does in any of the groups',
      ['r>a', 'a>d>x', 'a>e>x', 'r>d>y', 'r>e>y'],
      { gated: ['a'] },
      {},
      [
        ['x', 'd:yes e:yes'],
        [null, 'a:unknown'],
      ],
    ],
    [
      'for a tie a group counts as its ids joined with spaces',
      ['r>a-b', 'r>a>x', 'r>c>x'],
      {},
      {},
      [
        ['x', 'a:yes c:yes'],
        [null, 'a-b:yes'],
      ],
    ],
  ])('AC-9: %s', (_name, specs, setup, answers, expected) => {
    expect(prerequisites(graphOf(specs, setup), answers)).toEqual(expected);
    expect(prerequisites(reversed(graphOf(specs, setup)), answers)).toEqual(expected);
  });

  test.each([
    ['between prerequisites', ['r>a', 'a>b', 'b>a']],
    ['through the starting procedure', ['r>a', 'a>r']],
  ])('AC-9: a cycle of requires %s throws cycle', (_name, specs) => {
    let thrown: unknown;
    try {
      procedurePath(graphOf(specs), 'r', {});
    } catch (error) {
      thrown = error;
    }
    expect(thrown instanceof PathError).toBe(true);
    expect((thrown as PathError).code).toBe('cycle');
  });
});
