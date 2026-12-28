import { subgraphFor, type PathGraph } from '@ventanilla/path';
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

export function createMemoryGraph(): GraphPort {
  let graph: PathGraph = { graph_version: '', nodes: [], edges: [], variables: [] };
  const find = (id: string) => graph.nodes.find((node) => node.id === id);

  return {
    async loadGraph(next) {
      check(next);
      graph = copy(next);
    },

    async getNode(id) {
      const node = find(id);
      return node && copy(node);
    },

    // ponytail: scans the whole graph on each call; index by id if a graph ever gets large.
    async neighbors(id, relation, direction = 'out') {
      const [near, far] = direction === 'out' ? (['from', 'to'] as const) : (['to', 'from'] as const);
      return graph.edges
        .filter((edge) => edge[near] === id && (relation === undefined || edge.type === relation))
        .map((edge) => copy({ edge, node: find(edge[far])! }));
    },

    async subgraph(procedureId) {
      return copy(subgraphFor(graph, procedureId));
    },
  };
}
