import type { ModelEdge, ModelNode } from '@ventanilla/graph-schema';
import { allOf, anyOf, type Applicability } from './conditions.ts';
import { compare, isLive, item, PREREQUISITE, type Choice, type Index } from './notebook.ts';
import { orderSteps } from './order.ts';

interface Option {
  node: ModelNode;
  results: Applicability[];
}

interface Group {
  name: string;
  options: Map<string, Option>;
  holders: Set<string>;
}

const precedes = (from: string, to: string): ModelEdge => ({ from, type: 'precedes', to });

// The procedures reached from `start` through `requires` edges without a group,
// each with the ones that ask for it.
export function chainOf(index: Index, start: string): Map<string, Set<string>> {
  const askers = new Map<string, Set<string>>([[start, new Set()]]);
  // A Map yields the keys added while it is being iterated, so this walks the whole chain.
  for (const from of askers.keys()) {
    const plain = index.edges(from, 'requires').filter((edge) => edge.one_of === undefined);
    for (const { to } of plain) {
      const node = index.nodes.get(to);
      if (node?.type !== PREREQUISITE || !isLive(node)) continue;
      const known = askers.get(to);
      if (known) known.add(from);
      else askers.set(to, new Set([from]));
    }
  }
  return askers;
}

// Applicability of each procedure of the chain. Throws `cycle`.
function chainApplicability(
  index: Index,
  start: string,
  askers: Map<string, Set<string>>,
): Map<string, Applicability> {
  const edges = [...askers].flatMap(([id, from]) => [...from].map((asker) => precedes(id, asker)));
  const result = new Map<string, Applicability>([[start, { applies: 'yes', pending: [] }]]);
  // Backwards, so every asker is known before what it asks for.
  for (const id of orderSteps([...askers.keys()], edges).reverse()) {
    if (id === start) continue;
    const asked = [...(askers.get(id) ?? [])].flatMap((asker) => result.get(asker) ?? []);
    result.set(id, allOf([index.applies(id), anyOf(asked)]));
  }
  return result;
}

// The groups held by the chain, merged by their options. The key is the option ids
// joined with spaces plus a final space, which is also how a group sorts.
function groupsOf(index: Index, chain: Map<string, Applicability>): Map<string, Group> {
  const merged = new Map<string, Group>();
  for (const [holder, holderApplies] of chain) {
    const named = new Map<string, Map<string, Option>>();
    for (const edge of index.edges(holder, 'requires')) {
      const node = index.nodes.get(edge.to);
      const name = edge.one_of;
      if (typeof name !== 'string' || node?.type !== PREREQUISITE || !isLive(node)) continue;
      const result = allOf([index.applies(node.id), holderApplies]);
      if (result.applies === 'no') continue;
      const options = named.get(name) ?? new Map<string, Option>();
      named.set(name, options.set(node.id, { node, results: [result] }));
    }
    for (const [name, options] of named) {
      const key = `${[...options.keys()].sort().join(' ')} `;
      const group = merged.get(key);
      if (!group) {
        merged.set(key, { name, options, holders: new Set([holder]) });
        continue;
      }
      if (compare(name, group.name) < 0) group.name = name;
      group.holders.add(holder);
      for (const [id, option] of options) group.options.get(id)?.results.push(...option.results);
    }
  }
  return merged;
}

export function prerequisites(index: Index, procedureId: string): Choice[] {
  const askers = chainOf(index, procedureId);
  const chain = chainApplicability(index, procedureId, askers);
  const entries = new Map<string, Choice>();
  const edges: ModelEdge[] = [];

  for (const [id, result] of chain) {
    const node = index.nodes.get(id);
    if (id === procedureId || result.applies === 'no' || !node) continue;
    entries.set(id, { one_of: null, options: [item(node, result)] });
    for (const asker of askers.get(id) ?? []) edges.push(precedes(id, asker));
  }

  for (const [key, { name, options, holders }] of groupsOf(index, chain)) {
    const required = (id: string): boolean =>
      id !== procedureId && chain.get(id)?.applies === 'yes';
    if ([...options.keys()].some(required)) continue;
    const sorted = [...options.keys()].sort().flatMap((id) => options.get(id) ?? []);
    entries.set(key, {
      one_of: name,
      options: sorted.map(({ node, results }) => item(node, anyOf(results))),
    });
    for (const holder of holders) edges.push(precedes(key, holder));
  }

  return orderSteps([...entries.keys()], edges).flatMap((key) => entries.get(key) ?? []);
}
