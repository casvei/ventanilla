import type { WatchedNode, WatchMemory, WatchStorePort } from '../../ports/watch-store.ts';
import type { createMemoryGraph } from './graph.ts';

export function createMemoryWatchStore({
  state,
}: ReturnType<typeof createMemoryGraph>): WatchStorePort {
  let memory: WatchMemory = { links: [], baselines: [], outages: [] };
  return {
    async read() {
      const nodes = state.graph.nodes.map(
        ({ id, url, locator, fallback_url, last_verified }) =>
          ({ id, url, locator, fallback_url, last_verified }) as WatchedNode,
      );
      return { ...structuredClone(memory), nodes };
    },

    async save(next) {
      const ids = new Set(state.graph.nodes.map((node) => node.id));
      memory = structuredClone({
        ...next,
        baselines: next.baselines.filter(({ node }) => ids.has(node)),
      });
    },
  };
}
