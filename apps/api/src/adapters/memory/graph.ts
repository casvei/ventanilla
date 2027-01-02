import type { ModelNode } from '@ventanilla/graph-schema';
import { subgraphFor, type PathGraph } from '@ventanilla/path';
import {
  causeOf,
  reloaded,
  statusFrom,
  withStatus,
  type Directions,
  type Tracked,
} from '../../app/observations.ts';
import { dependentsOf } from '../../app/propagation.ts';
import type { GraphPort } from '../../ports/graph.ts';

// What goes in and out is copied as JSON, as a database would: no shared objects and no
// `undefined` keys.
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const unique = (ids: string[]): boolean => new Set(ids).size === ids.length;

// Refuses what the keys of the database refuse.
function check({ nodes, edges, variables }: PathGraph): void {
  const ids = new Set(nodes.map((node) => node.id));
  if (!unique(nodes.map((node) => node.id))) throw new Error('two nodes share an id');
  if (!unique(variables.map((variable) => variable.id))) {
    throw new Error('two variables share an id');
  }
  const loose = edges.find((edge) => !ids.has(edge.from) || !ids.has(edge.to));
  if (loose) throw new Error(`edge to a missing node: ${loose.from} -> ${loose.to}`);
}

// What the observations adapter shares with the graph.
export interface MemoryState {
  graph: PathGraph;
  directions: Directions;
  observations: Tracked[];
}

export function createMemoryGraph(): GraphPort & { state: MemoryState } {
  const state: MemoryState = {
    graph: { graph_version: '', nodes: [], edges: [], variables: [] },
    directions: {},
    observations: [],
  };
  const find = (id: string) => state.graph.nodes.find((node) => node.id === id);
  const causes = (id: string) =>
    state.observations
      .filter(
        ({ node, derived }) =>
          node === id || derived.some((found) => found.node === id && !found.settled),
      )
      .map(causeOf);
  const read = (node: ModelNode) => copy(withStatus(node, causes(node.id)));

  return {
    state,

    async loadGraph(next, directions) {
      check(next);
      // Refuses an edge without a direction, also when nothing is observed.
      dependentsOf(next.edges, directions, []);
      state.observations = reloaded(state.observations, state.graph.nodes, next, directions);
      state.graph = copy(next);
      state.directions = copy(directions);
    },

    async getNode(id) {
      const node = find(id);
      return node && read(node);
    },

    async statusOf(id) {
      const node = find(id);
      return node && structuredClone(statusFrom(node, causes(id)));
    },

    // ponytail: scans the whole graph on each call; index by id if a graph ever gets large.
    async neighbors(id, relation, direction = 'out') {
      const [near, far] = direction === 'out' ? (['from', 'to'] as const) : (['to', 'from'] as const);
      return state.graph.edges
        .filter((edge) => edge[near] === id && (relation === undefined || edge.type === relation))
        .map((edge) => ({ edge: copy(edge), node: read(find(edge[far])!) }));
    },

    async nodesOfType(type) {
      return state.graph.nodes.filter((node) => node.type === type).map(read);
    },

    async subgraph(procedureId) {
      const nodes = state.graph.nodes.map(read);
      return copy(subgraphFor({ ...state.graph, nodes }, procedureId));
    },
  };
}
