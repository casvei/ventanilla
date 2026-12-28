import type { CachedSource, SourceCachePort } from '../../ports/source-cache.ts';
import type { SourcePointer } from '../../ports/source-reader.ts';

const key = ({ url, locator }: SourcePointer): string => JSON.stringify([url, locator]);

export function createMemorySourceCache(): SourceCachePort {
  const entries = new Map<string, { source: CachedSource; expiresAt: number }>();

  return {
    async get(pointer, now) {
      const entry = entries.get(key(pointer));
      return entry && entry.expiresAt > now.getTime() ? entry.source : undefined;
    },

    async put(pointer, { text, url, fetched_at, content_hash }, expiresAt) {
      entries.set(key(pointer), {
        source: { text, url, fetched_at, content_hash },
        expiresAt: expiresAt.getTime(),
      });
    },

    async purge(now) {
      let deleted = 0;
      for (const [id, { expiresAt }] of entries) {
        if (expiresAt > now.getTime()) continue;
        entries.delete(id);
        deleted += 1;
      }
      return deleted;
    },

    // The port gives no way to read fingerprints back, so memory keeps none.
    async recordFingerprint() {},
  };
}
