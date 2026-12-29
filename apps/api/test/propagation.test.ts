import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadGraph, parseVocabulary, type Propagation } from '@ventanilla/graph-schema';
import { describe, expect, test } from 'vitest';
import { dependentsOf } from '../src/app/propagation.ts';

const PROPAGATION: Record<string, Propagation> = {
  down: 'source_to_target',
  up: 'target_to_source',
  off: 'none',
};

const edge = (from: string, type: string, to: string) => ({ from, type, to });

// The order of the reached ids is free; duplicates are kept so that they fail.
const sorted = (result: ReturnType<typeof dependentsOf>): Record<string, string[]> =>
  Object.fromEntries([...result].map(([origin, ids]) => [origin, [...ids].sort()]));

describe('dependentsOf', () => {
  test('AC-1: follows each declared direction transitively, separately for each origin', () => {
    const edges = [
      edge('a', 'down', 'b'),
      edge('b', 'down', 'c'),
      edge('d', 'up', 'c'),
      edge('e', 'up', 'd'),
      edge('a', 'off', 'x'),
      edge('y', 'off', 'a'),
      edge('f', 'down', 'g'),
    ];

    expect(sorted(dependentsOf(edges, PROPAGATION, ['a', 'f', 'e', 'x']))).toEqual({
      a: ['b', 'c', 'd', 'e'],
      f: ['g'],
      e: [],
      x: [],
    });
  });

  test('AC-3: throws an error naming an undeclared relation type that no origin reaches', () => {
    const edges = [edge('a', 'down', 'b'), edge('p', 'mystery_link', 'q')];

    expect(() => dependentsOf(edges, PROPAGATION, ['a'])).toThrow(/mystery_link/);
  });

  test('AC-8: ends on cycles, lists each id once and never the origin', () => {
    const edges = [
      edge('o', 'down', 'a'),
      edge('a', 'down', 'b'),
      edge('b', 'down', 'o'),
      edge('o', 'down', 'b'),
      edge('b', 'down', 'c'),
      edge('c', 'down', 'd'),
      edge('d', 'down', 'c'),
    ];

    expect(sorted(dependentsOf(edges, PROPAGATION, ['o']))).toEqual({ o: ['a', 'b', 'c', 'd'] });
  });

  test('AC-7: an invented relation type propagates through the vocabulary alone', () => {
    const vocabulary = parseVocabulary(`
graph_version: 1.0.0
statuses: [ok]
common_fields: []
relation_fields: []
node_types:
  - {name: Gadget, fallback_url_required: false, fields: []}
relation_types:
  - name: powered_by
    endpoints: [{from: Gadget, to: Gadget}]
    cardinality: many_to_many
    cycles_allowed: true
    propagation: target_to_source
`);
    if (!vocabulary.ok) throw new Error('the invented vocabulary does not parse');
    const propagation = Object.fromEntries(
      vocabulary.registry.relation_types.map((t) => [t.name, t.propagation]),
    );

    expect(
      sorted(dependentsOf([edge('lamp', 'powered_by', 'battery')], propagation, ['battery'])),
    ).toEqual({ battery: ['lamp'] });
  });

  test('AC-4: in the seed graph a regulation reaches exactly what depends on it', async () => {
    const dir = fileURLToPath(new URL('../../../graph', import.meta.url));
    const graph = await loadGraph(dir);
    if (!graph.ok) throw new Error('the seed graph does not load');
    const vocabulary = parseVocabulary(
      await readFile(`${dir}/vocabulary.yaml`, 'utf8'),
    );
    if (!vocabulary.ok) throw new Error('the vocabulary does not parse');
    const propagation = Object.fromEntries(
      vocabulary.registry.relation_types.map((t) => [t.name, t.propagation]),
    );

    expect(
      sorted(
        dependentsOf(graph.model.edges, propagation, ['rd-84-1996-art-32', 'rd-84-1996']),
      ),
    ).toEqual({
      'rd-84-1996-art-32': ['self-employed-registration'],
      'rd-84-1996': ['rd-84-1996-art-32', 'rd-84-1996-art-46', 'self-employed-registration'],
    });
  });
});
