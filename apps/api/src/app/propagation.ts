import type { Propagation } from '@ventanilla/graph-schema';

export interface Edge {
  from: string;
  type: string;
  to: string;
}

// For each origin, the ids reached by following every edge in the direction its relation type declares.
export function dependentsOf(
  edges: readonly Edge[],
  propagation: Readonly<Record<string, Propagation>>,
  origins: readonly string[],
): Map<string, Set<string>> {
  const next = new Map<string, string[]>();
  const link = (id: string, reached: string): void => {
    next.set(id, [...(next.get(id) ?? []), reached]);
  };
  for (const { from, type, to } of edges) {
    if (!Object.hasOwn(propagation, type)) {
      throw new Error(`relation type ${type} has no propagation in the vocabulary`);
    }
    if (propagation[type] === 'source_to_target') link(from, to);
    if (propagation[type] === 'target_to_source') link(to, from);
  }
  return new Map(origins.map((origin) => [origin, reach(origin, next)]));
}

function reach(origin: string, next: ReadonlyMap<string, readonly string[]>): Set<string> {
  const reached = new Set<string>();
  const queue = [origin];
  for (let i = 0; i < queue.length; i++) {
    for (const after of next.get(queue[i]) ?? []) {
      if (after === origin || reached.has(after)) continue;
      reached.add(after);
      queue.push(after);
    }
  }
  return reached;
}
