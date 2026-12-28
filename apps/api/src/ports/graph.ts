import type { ModelEdge, ModelNode } from '@ventanilla/graph-schema';
import type { PathGraph } from '@ventanilla/path';

export type Direction = 'out' | 'in';

export interface Neighbor {
  edge: ModelEdge;
  node: ModelNode;
}

export interface GraphPort {
  getNode(id: string): Promise<ModelNode | undefined>;
  neighbors(id: string, relation?: string, direction?: Direction): Promise<Neighbor[]>;
  subgraph(procedureId: string): Promise<PathGraph>;
  loadGraph(graph: PathGraph): Promise<void>;
}
