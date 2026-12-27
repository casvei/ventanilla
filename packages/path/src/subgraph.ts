// The part of the graph that the notebook of one procedure can read.
import type { Condition, ModelEdge, ModelNode } from '@ventanilla/graph-schema';
import { PathError } from './errors.ts';
import type { PathGraph } from './index.ts';
import { byId, compare, indexGraph, isLive, TARGETS } from './notebook.ts';
import { chainOf } from './prerequisites.ts';

const byEdge = (a: ModelEdge, b: ModelEdge): number =>
  compare(a.from, b.from) ||
  compare(a.type, b.type) ||
  compare(a.to, b.to) ||
  compare((a.one_of as string | undefined) ?? '', (b.one_of as string | undefined) ?? '');

function variablesOf(condition: Condition): string[] {
  switch (condition.op) {
    case 'equals':
    case 'in':
      return [condition.var];
    case 'and':
    case 'or':
      return condition.conditions.flatMap(variablesOf);
    case 'not':
      return variablesOf(condition.condition);
  }
}

export function subgraphFor(graph: PathGraph, procedureId: string): PathGraph {
  const index = indexGraph(graph, {});
  const procedure = index.nodes.get(procedureId);
  if (procedure?.type !== 'Procedure') {
    throw new PathError('unknown_procedure', `not a procedure: ${procedureId}`);
  }

  const nodes = new Map<string, ModelNode>([[procedureId, procedure]]);
  const edges: ModelEdge[] = [];
  // Keeps the targets of one relation of a node, with the edges that lead to them.
  const follow = (from: string, type: string, nodeTypes: string[]): ModelNode[] => {
    const targets = index.targets(from, type, ...nodeTypes);
    const ids = new Set(targets.map((node) => node.id));
    for (const node of targets) nodes.set(node.id, node);
    edges.push(...index.edges(from, type).filter((edge) => ids.has(edge.to)));
    return targets;
  };

  const steps = follow(procedureId, 'has_step', TARGETS.has_step);
  const stepIds = new Set(steps.map((step) => step.id));
  for (const { id } of steps) {
    edges.push(...index.edges(id, 'precedes').filter((edge) => stepIds.has(edge.to)));
  }

  if (isLive(procedure)) {
    for (const step of steps.filter(isLive)) {
      follow(step.id, 'requires', TARGETS.step_requires);
      follow(step.id, 'via', TARGETS.via);
      follow(step.id, 'done_at', TARGETS.done_at);
    }
    // All the targets of the chain: the chain itself, its options and the withdrawn ones.
    for (const id of chainOf(index, procedureId).keys()) {
      follow(id, 'requires', TARGETS.prerequisite);
    }
    follow(procedureId, 'triggers_obligation', TARGETS.triggers_obligation);
    for (const node of [...nodes.values()].filter(isLive)) {
      follow(node.id, 'applies_if', TARGETS.applies_if);
    }
  }

  const variables = new Set(
    [...nodes.values()]
      .filter((node) => node.type === 'Requirement' && isLive(node))
      .flatMap((node) => variablesOf(node.condition as Condition)),
  );

  return {
    graph_version: graph.graph_version,
    nodes: [...nodes.values()].sort(byId),
    edges: edges.sort(byEdge),
    variables: graph.variables.filter((variable) => variables.has(variable.id)).sort(byId),
  };
}
