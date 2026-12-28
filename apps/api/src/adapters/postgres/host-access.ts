import type { HostAccess } from '../memory/host-access.ts';
import type { Db } from './db.ts';

// A host with no saved robots.txt has the epoch as its expiry, so it never shows as saved.
// A host with no reservation yet has the epoch as its next slot.
export function createPostgresHostAccess(db: Db): HostAccess {
  return {
    async robots(host) {
      const { rows } = await db.query<{ body: string; expiresAt: Date }>(
        `select robots_body as body, robots_expires_at as "expiresAt"
         from host_access
         where host = $1 and robots_expires_at > to_timestamp(0)`,
        [host],
      );
      return rows[0];
    },

    async saveRobots(host, body, expiresAt) {
      await db.query(
        `insert into host_access (host, next_slot_at, robots_body, robots_expires_at)
         values ($1, to_timestamp(0), $2, $3)
         on conflict (host) do update
         set robots_body = excluded.robots_body, robots_expires_at = excluded.robots_expires_at`,
        [host, body, expiresAt.toISOString()],
      );
    },

    // One statement when the slot is taken: the insert or the update is skipped when it would
    // be full, so nothing changes. A full result reads the slot in a second statement.
    async reserve(host, now, intervalMs, latest) {
      const at = now.toISOString();
      const { rows } = await db.query<{ at: Date }>(
        `insert into host_access (host, next_slot_at, robots_body, robots_expires_at)
         select $1, $2::timestamptz + $3::integer * interval '1 millisecond', '', to_timestamp(0)
         where $2::timestamptz <= $4::timestamptz
         on conflict (host) do update
         set next_slot_at = greatest(host_access.next_slot_at, $2::timestamptz)
             + $3::integer * interval '1 millisecond'
         where greatest(host_access.next_slot_at, $2::timestamptz) <= $4::timestamptz
         returning next_slot_at - $3::integer * interval '1 millisecond' as at`,
        [host, at, intervalMs, latest.toISOString()],
      );
      if (rows.length > 0) return { at: rows[0].at };

      const { rows: [current] } = await db.query<{ at: Date }>(
        `select greatest($1::timestamptz, (select next_slot_at from host_access where host = $2)) as at`,
        [at, host],
      );
      return { full: true, at: current.at };
    },
  };
}
