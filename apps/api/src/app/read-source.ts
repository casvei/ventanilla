// Reads the official source of a node, through the cache.
import type { ModelNode } from '@ventanilla/graph-schema';
import type { ClockPort } from '../ports/clock.ts';
import type { GraphPort } from '../ports/graph.ts';
import type { CachedSource, SourceCachePort } from '../ports/source-cache.ts';
import type {
  SourceError,
  SourcePointer,
  SourceReaderPort,
  SourceText,
} from '../ports/source-reader.ts';

type Source = SourceText | SourceError;

const fromCache = (cached: CachedSource): SourceText => ({
  ok: true,
  trust: 'untrusted',
  ...cached,
  from_cache: true,
});

function pointerOf({ id, url, locator }: ModelNode): SourcePointer {
  if (typeof url !== 'string' || typeof locator !== 'string') {
    throw new Error(`node ${id} has no text url and locator`);
  }
  return { url, locator };
}

export function createReadSource(deps: {
  graph: GraphPort;
  cache: SourceCachePort;
  /** The reader asks `proceed` before requesting a page, and stops if the answer is false. */
  openReader: (proceed: () => Promise<boolean>) => SourceReaderPort;
  clock: ClockPort;
  ttlSeconds: number;
}): (nodeId: string) => Promise<{ node: ModelNode; source: Source } | undefined> {
  const { graph, cache, openReader, clock, ttlSeconds } = deps;
  const inProgress = new Map<string, Promise<Source>>();

  async function read(pointer: SourcePointer): Promise<Source> {
    const cached = await cache.get(pointer, clock.now());
    if (cached) return fromCache(cached);
    // Another process may store the text while this one waits for its turn on the host.
    let found: CachedSource | undefined;
    const reader = openReader(async () => {
      found = await cache.get(pointer, clock.now());
      return !found;
    });
    const source = await reader.read(pointer);
    if (found) return fromCache(found);
    if (source.ok) {
      await cache.put(pointer, source, new Date(clock.now().getTime() + ttlSeconds * 1000));
    }
    return source;
  }

  // One read at a time per pointer: whoever arrives during it gets the same result.
  function shared(pointer: SourcePointer): Promise<Source> {
    const key = JSON.stringify([pointer.url, pointer.locator]);
    let pending = inProgress.get(key);
    if (!pending) {
      pending = read(pointer).finally(() => inProgress.delete(key));
      inProgress.set(key, pending);
    }
    return pending;
  }

  return async (nodeId) => {
    const node = await graph.getNode(nodeId);
    if (!node) return undefined;
    const pointer = pointerOf(node);
    const source = await shared(pointer);
    if (source.ok) {
      await cache.recordFingerprint(node.id, pointer, source.content_hash, clock.now());
    }
    return { node, source };
  };
}
