import type { Status } from '../../app/effective-status.ts';
import type { NoticeKey, NoticeStorePort } from '../../ports/notice-store.ts';
import type { createMemoryGraph } from './graph.ts';

const idOf = ({ node, cause, lifted }: NoticeKey): string => JSON.stringify([node, cause, lifted]);

export function createMemoryNoticeStore({
  state,
}: ReturnType<typeof createMemoryGraph>): NoticeStorePort {
  const keys = new Map<string, NoticeKey>();
  return {
    async read() {
      return structuredClone({
        keys: [...keys.values()],
        nodes: state.graph.nodes.map(({ id, title, status }) => ({
          id,
          title: title as string,
          status: status as Status,
        })),
        edges: state.graph.edges,
        directions: state.directions,
      });
    },

    async update(remove, put) {
      for (const key of remove) keys.delete(idOf(key));
      for (const key of put) keys.set(idOf(key), structuredClone(key));
    },
  };
}
