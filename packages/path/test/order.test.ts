import { fileURLToPath } from 'node:url';
import { loadGraph, type ModelEdge } from '@ventanilla/graph-schema';
import { describe, expect, test } from 'vitest';
import { PathError } from '../src/index.ts';
import { orderSteps } from '../src/order.ts';

const precedes = (from: string, to: string): ModelEdge => ({ from, type: 'precedes', to });

const permutations = <T>(items: T[]): T[][] =>
  items.length <= 1
    ? [items]
    : items.flatMap((item, i) =>
        permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]),
      );

function thrownBy(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('orderSteps', () => {
  test('AC-5: ready ids come by code unit, not by locale', () => {
    expect(orderSteps(['é', 'a', 'Z'], [])).toEqual(['Z', 'a', 'é']);
  });

  test('AC-5: precedes wins over the id order, and the smallest ready id goes next', () => {
    // `a` becomes ready only after `c`, and then goes before the already ready `d`.
    expect(orderSteps(['a', 'b', 'c', 'd'], [precedes('c', 'a')])).toEqual(['b', 'c', 'a', 'd']);
  });

  test('AC-5: the result does not depend on the order of ids or edges', () => {
    const edges = [precedes('é', 'a'), precedes('b', 'a'), precedes('Z', 'c')];
    const results = new Set(
      permutations(['Z', 'a', 'é', 'b', 'c']).flatMap((ids) =>
        permutations(edges).map((list) => orderSteps(ids, list).join()),
      ),
    );
    expect([...results]).toEqual(['Z,b,c,é,a']);
  });

  test('AC-5: each id comes once, also with repeated ids and edges', () => {
    const edges = [precedes('b', 'a'), precedes('b', 'a')];
    expect(orderSteps(['a', 'b', 'a'], edges)).toEqual(['b', 'a']);
  });

  test('AC-5: other edge types and edges with an end outside the ids are ignored', () => {
    const edges: ModelEdge[] = [
      { from: 'b', type: 'requires', to: 'a' },
      precedes('x', 'a'),
      precedes('b', 'x'),
      precedes('x', 'x'),
    ];
    expect(orderSteps(['b', 'a'], edges)).toEqual(['a', 'b']);
  });

  test('AC-5: the inputs are not mutated', () => {
    const ids = ['b', 'a'];
    const edges = [precedes('b', 'a')];
    orderSteps(ids, edges);
    expect(ids).toEqual(['b', 'a']);
    expect(edges).toEqual([precedes('b', 'a')]);
  });

  // The ids are words that cannot occur by chance in the rest of a message.
  test.each<[string, string[], ModelEdge[], string[], string[]]>([
    [
      'between an earlier and a later step',
      ['qa-before', 'qb-loop', 'qc-loop', 'qd-loop', 'qe-after'],
      [
        precedes('qa-before', 'qb-loop'),
        precedes('qb-loop', 'qc-loop'),
        precedes('qc-loop', 'qd-loop'),
        precedes('qd-loop', 'qb-loop'),
        precedes('qd-loop', 'qe-after'),
      ],
      ['qb-loop', 'qc-loop', 'qd-loop'],
      ['qa-before', 'qe-after'],
    ],
    [
      // The smallest id is not in the cycle, only after it.
      'with a smaller id after it',
      ['qa-after', 'qb-loop', 'qc-loop'],
      [precedes('qb-loop', 'qc-loop'), precedes('qc-loop', 'qb-loop'), precedes('qc-loop', 'qa-after')],
      ['qb-loop', 'qc-loop'],
      ['qa-after'],
    ],
    [
      'of one step',
      ['qa-before', 'qb-loop', 'qc-after'],
      [precedes('qa-before', 'qb-loop'), precedes('qb-loop', 'qb-loop'), precedes('qb-loop', 'qc-after')],
      ['qb-loop'],
      ['qa-before', 'qc-after'],
    ],
  ])('AC-6: a cycle %s throws and names only its ids', (_name, ids, edges, inside, outside) => {
    const error = thrownBy(() => orderSteps(ids, edges));
    expect(error instanceof PathError).toBe(true);
    const { code, message } = error as PathError;
    expect(code).toBe('cycle');
    expect(inside.filter((id) => !message.includes(id))).toEqual([]);
    expect(outside.filter((id) => message.includes(id))).toEqual([]);
  });
});

describe('the real graph', () => {
  test('AC-7: the steps of self-employed-registration', async () => {
    const loaded = await loadGraph(fileURLToPath(new URL('../../../graph', import.meta.url)));
    if (!loaded.ok) throw new Error('graph/ does not load');
    const { edges } = loaded.model;
    const steps = edges
      .filter((edge) => edge.from === 'self-employed-registration' && edge.type === 'has_step')
      .map((edge) => edge.to);
    expect(orderSteps(steps, edges)).toEqual([
      'file-census-registration',
      'request-social-security-number',
      'register-in-reta',
    ]);
  });
});
