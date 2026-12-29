import type { SourceCachePort } from '../../ports/source-cache.ts';
import type { Db } from './db.ts';

export function createPostgresSourceCache(db: Db): SourceCachePort {
  return {
    async get({ url, locator }, now) {
      const { rows } = await db.query<{
        text: string;
        url: string;
        fetchedAt: Date;
        contentHash: string;
      }>(
        `select text, source_url as url, fetched_at as "fetchedAt", content_hash as "contentHash"
         from source_cache
         where url = $1 and locator = $2 and expires_at > $3`,
        [url, locator, now.toISOString()],
      );
      const row = rows[0];
      return (
        row && {
          text: row.text,
          url: row.url,
          fetched_at: row.fetchedAt.toISOString(),
          content_hash: row.contentHash,
        }
      );
    },

    async put({ url, locator }, source, expiresAt) {
      await db.query(
        `insert into source_cache
           (url, locator, text, content_hash, fetched_at, expires_at, source_url)
         values ($1, $2, $3, $4, $5, $6, $7)
         on conflict (url, locator) do update
         set text = excluded.text, content_hash = excluded.content_hash,
             fetched_at = excluded.fetched_at, expires_at = excluded.expires_at,
             source_url = excluded.source_url`,
        [
          url,
          locator,
          source.text,
          source.content_hash,
          source.fetched_at,
          expiresAt.toISOString(),
          source.url,
        ],
      );
    },

    async purge(now) {
      const { rows } = await db.query(
        'delete from source_cache where expires_at <= $1 returning 1',
        [now.toISOString()],
      );
      return rows.length;
    },

    async recordFingerprint(nodeId, { url, locator }, contentHash, seenAt) {
      await db.query(
        `insert into source_fingerprints
           (node, url, locator, content_hash, first_seen_at, last_seen_at)
         values ($1, $2, $3, $4, $5, $5)
         on conflict (node, url, locator, content_hash) do update
         set last_seen_at = greatest(source_fingerprints.last_seen_at, excluded.last_seen_at)`,
        [nodeId, url, locator, contentHash, seenAt.toISOString()],
      );
    },
  };
}

// A host row goes only when nothing needs it: no saved robots.txt and no slot ahead.
// Returns the number of source_cache entries deleted.
export async function purgeExpired(db: Db, now: Date): Promise<number> {
  const deleted = await createPostgresSourceCache(db).purge(now);
  await db.query('delete from host_access where robots_expires_at <= $1 and next_slot_at <= $1', [
    now.toISOString(),
  ]);
  return deleted;
}
