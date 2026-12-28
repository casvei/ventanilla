import type { SourcePointer, SourceText } from './source-reader.ts';

export type CachedSource = Pick<SourceText, 'text' | 'url' | 'fetched_at' | 'content_hash'>;

// Time always comes from the caller.
export interface SourceCachePort {
  // An entry that expires at `now` or earlier is a miss, purged or not.
  get(pointer: SourcePointer, now: Date): Promise<CachedSource | undefined>;
  put(pointer: SourcePointer, source: SourceText, expiresAt: Date): Promise<void>;
  // Returns the number of entries deleted.
  purge(now: Date): Promise<number>;
  // A known fingerprint only moves its last time seen, never backwards.
  recordFingerprint(
    nodeId: string,
    pointer: SourcePointer,
    contentHash: string,
    seenAt: Date,
  ): Promise<void>;
}
