import { compare, type Site } from './source.ts';
import type { Report } from './validate.ts';

interface CycleEdge {
  site: Site;
  data: { from: string; to: string };
}

// Node id to target id to the site of the first such edge.
type Graph = Map<string, Map<string, Site>>;

// Steps from each node that reaches `start` to `start`, breadth first over the reversed edges.
function distancesTo(start: string, reversed: Map<string, string[]>): Map<string, number> {
  const distances = new Map([[start, 0]]);
  // The array grows while it is walked: it is the queue.
  const queue = [start];
  for (const id of queue) {
    for (const source of reversed.get(id) ?? []) {
      if (distances.has(source)) continue;
      distances.set(source, distances.get(id)! + 1);
      queue.push(source);
    }
  }
  return distances;
}

function reachableFrom(start: string, graph: Graph): Set<string> {
  const reached = new Set([start]);
  // A set visits the items added while it is walked.
  for (const id of reached) {
    for (const target of graph.get(id)?.keys() ?? []) reached.add(target);
  }
  return reached;
}

// The shortest cycle through `start`; between equally short ones, the smallest ids come first.
function shortestCycle(start: string, graph: Graph, distances: Map<string, number>): string[] {
  const chain = [start];
  let id = start;
  do {
    // Targets that reach `start`, nearest first, then by id.
    id = [...graph.get(id)!.keys()]
      .filter((target) => distances.has(target))
      .sort((a, b) => distances.get(a)! - distances.get(b)! || compare(a, b))[0]!;
    chain.push(id);
  } while (id !== start);
  return chain;
}

// Reports the cycles of one relation type: one per self-loop and one per strongly connected group.
// `edges` come in file name order, then position.
export function findCycles(edges: CycleEdge[], report: Report): void {
  const graph: Graph = new Map();
  const reversed = new Map<string, string[]>();
  const loops = new Map<string, Site>();
  for (const { site, data } of edges) {
    const { from, to } = data;
    if (from === to) {
      if (!loops.has(from)) loops.set(from, site);
      continue;
    }
    const targets = graph.get(from) ?? new Map<string, Site>();
    graph.set(from, targets);
    if (targets.has(to)) continue;
    targets.set(to, site);
    reversed.set(to, [...(reversed.get(to) ?? []), from]);
  }

  const fail = (site: Site, chain: string[]): void =>
    report(site, 'cycle', `cycle ${chain.join(' → ')}`);
  for (const [id, site] of loops) fail(site, [id, id]);

  // ponytail: one search per node, O(nodes * edges); use Tarjan if graphs get large.
  // Ids in order, so the first one seen of a group is its smallest.
  const grouped = new Set<string>();
  for (const id of [...graph.keys()].sort(compare)) {
    if (grouped.has(id)) continue;
    const distances = distancesTo(id, reversed);
    const group = [...reachableFrom(id, graph)].filter((other) => distances.has(other));
    for (const member of group) grouped.add(member);
    if (group.length === 1) continue;
    const chain = shortestCycle(id, graph, distances);
    fail(graph.get(id)!.get(chain[1]!)!, chain);
  }
}
