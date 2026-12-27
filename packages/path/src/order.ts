import type { ModelEdge } from '@ventanilla/graph-schema';
import { PathError } from './errors.ts';

function add(map: Map<string, string[]>, key: string, value: string): void {
  map.set(key, [...(map.get(key) ?? []), value]);
}

// Kahn's algorithm, always taking the smallest ready id, so the order does not depend on input order.
export function orderSteps(ids: string[], edges: ModelEdge[]): string[] {
  const steps = new Set(ids);
  const successors = new Map<string, string[]>();
  const predecessors = new Map<string, string[]>();
  const waiting = new Map<string, number>([...steps].map((id) => [id, 0]));
  for (const { from, to, type } of edges) {
    if (type !== 'precedes' || !steps.has(from) || !steps.has(to)) continue;
    add(successors, from, to);
    add(predecessors, to, from);
    waiting.set(to, (waiting.get(to) ?? 0) + 1);
  }

  const ready = new Set([...steps].filter((id) => waiting.get(id) === 0));
  const order: string[] = [];
  while (ready.size > 0) {
    const next = [...ready].reduce((a, b) => (b < a ? b : a));
    ready.delete(next);
    order.push(next);
    for (const to of successors.get(next) ?? []) {
      const left = (waiting.get(to) ?? 0) - 1;
      waiting.set(to, left);
      if (left === 0) ready.add(to);
    }
  }

  if (order.length === steps.size) return order;

  // Every unordered step has an unordered predecessor. Walking back from one must loop,
  // and the loop is a cycle; steps downstream of it or ordered before it are not on the walk.
  const done = new Set(order);
  let at = [...steps].filter((id) => !done.has(id)).reduce((a, b) => (b < a ? b : a));
  const walk: string[] = [];
  const seen = new Map<string, number>();
  while (!seen.has(at)) {
    seen.set(at, walk.length);
    walk.push(at);
    at = predecessors.get(at)?.find((from) => !done.has(from)) as string;
  }
  const cycle = walk.slice(seen.get(at));
  throw new PathError('cycle', `steps form a cycle: ${cycle.join(', ')}`);
}
