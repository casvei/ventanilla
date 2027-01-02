import type { ModelEdge, ModelNode, Propagation } from '@ventanilla/graph-schema';
import type { PathGraph } from '@ventanilla/path';
import type { Status } from '../app/effective-status.ts';
import type { ObservedStatus } from './observations.ts';

export type Direction = 'out' | 'in';

export interface Neighbor {
  edge: ModelEdge;
  node: ModelNode;
}

// Why a node has an observed status: its own observation or that of the node `origin`.
export interface Cause {
  origin: string;
  status: ObservedStatus;
  reason: string;
  effective_date?: string;
  observed_at: Date;
}

export interface NodeStatus {
  curated: Status;
  effective: Status;
  causes: Cause[];
}

// The nodes it reads carry the effective status.
export interface GraphPort {
  getNode(id: string): Promise<ModelNode | undefined>;
  neighbors(id: string, relation?: string, direction?: Direction): Promise<Neighbor[]>;
  // In the order of the load; an unknown type gives none.
  nodesOfType(type: string): Promise<ModelNode[]>;
  subgraph(procedureId: string): Promise<PathGraph>;
  loadGraph(graph: PathGraph, directions: Readonly<Record<string, Propagation>>): Promise<void>;
  statusOf(id: string): Promise<NodeStatus | undefined>;
}
