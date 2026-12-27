// Types of the notebook, the index of the graph and the builders of its items.
import type { ModelEdge, ModelNode, Variable } from '@ventanilla/graph-schema';
import { applicability, type Answers, type Applicability } from './conditions.ts';
import type { PathGraph } from './index.ts';

export interface ProcedureInfo {
  id: string;
  type: string;
  title: string;
  description: string;
  url: string;
  fallback_url: string | null;
  locator: string;
  status: string;
  last_verified: string | null;
}

export interface Item extends ProcedureInfo {
  code?: string | null;
  kind?: string;
  applies: Applicability['applies'];
  pending: string[];
}

export interface Choice {
  one_of: string | null;
  options: Item[];
}

export interface OfficialPage {
  id: string;
  title: string;
  url: string;
  fallback_url: string | null;
  status: string;
}

export interface NotebookStep {
  id: string;
  title: string;
  description: string;
  deadline_text: string | null;
  requirements: Choice[];
  channels: Item[];
  official_pages: OfficialPage[];
  status: string;
  last_verified: string | null;
  applies: Applicability['applies'];
  pending: string[];
  content_hash: string;
  status_hash: string;
}

export interface Notebook {
  graph_version: string;
  fingerprint: string;
  procedure: ProcedureInfo;
  applies: Applicability['applies'];
  pending: string[];
  answers: Answers;
  ignored_answers: string[];
  prerequisites: Choice[];
  steps: NotebookStep[];
  obligations: Item[];
  withdrawn_steps: string[];
  pending_questions: Variable[];
}

// The node type of a prerequisite, and the node types read for each relation.
export const PREREQUISITE = 'Procedure';
export const TARGETS = {
  has_step: ['Step'],
  step_requires: ['Document', 'FormOrFee'],
  prerequisite: [PREREQUISITE],
  via: ['Channel'],
  done_at: ['OfficialPage'],
  triggers_obligation: ['Procedure'],
  applies_if: ['Requirement'],
};

// Default sort order: UTF-16 code unit.
export const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
export const byId = (a: { id: string }, b: { id: string }): number => compare(a.id, b.id);

export const text = (node: ModelNode, field: string): string | null =>
  (node[field] as string | undefined) ?? null;

export interface Index {
  nodes: Map<string, ModelNode>;
  // The edges of one relation that leave a node.
  edges: (from: string, type: string) => ModelEdge[];
  // Their targets of the given node types, once each, sorted by id. Withdrawn ones included.
  targets: (from: string, type: string, ...nodeTypes: string[]) => ModelNode[];
  applies: (id: string) => Applicability;
}

export function indexGraph(graph: PathGraph, answers: Answers): Index {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node] as const));
  const bySource = new Map<string, ModelEdge[]>();
  for (const edge of graph.edges) {
    const list = bySource.get(edge.from);
    if (list) list.push(edge);
    else bySource.set(edge.from, [edge]);
  }

  const edges = (from: string, type: string): ModelEdge[] =>
    (bySource.get(from) ?? []).filter((edge) => edge.type === type);
  const found = (list: ModelEdge[]): ModelNode[] =>
    [...new Set(list.map((edge) => edge.to))].flatMap((id) => nodes.get(id) ?? []);

  return {
    nodes,
    edges,
    targets: (from, type, ...nodeTypes) =>
      found(edges(from, type))
        .filter((node) => nodeTypes.includes(node.type))
        .sort(byId),
    // `applicability` reads every edge it receives, so it gets only the slice of this node.
    applies: (id) => {
      const own = edges(id, 'applies_if');
      const slice = { nodes: found(own), edges: own, variables: graph.variables };
      return applicability(slice, id, answers);
    },
  };
}

export const isLive = (node: ModelNode): boolean => node.status !== 'withdrawn';

export function procedureInfo(node: ModelNode): ProcedureInfo {
  return {
    id: node.id,
    type: node.type,
    title: node.title as string,
    description: node.description as string,
    url: node.url as string,
    fallback_url: text(node, 'fallback_url'),
    locator: node.locator as string,
    status: node.status as string,
    last_verified: text(node, 'last_verified'),
  };
}

export function item(node: ModelNode, { applies, pending }: Applicability): Item {
  return {
    ...procedureInfo(node),
    ...(node.type === 'FormOrFee' && { code: text(node, 'code') }),
    ...(node.type === 'Channel' && { kind: node.kind as string }),
    applies,
    pending: [...pending],
  };
}

// The items of the live nodes that are not ruled out, in the order given.
export const items = (index: Index, nodes: ModelNode[]): Item[] =>
  nodes.filter(isLive).flatMap((node) => {
    const result = index.applies(node.id);
    return result.applies === 'no' ? [] : [item(node, result)];
  });
