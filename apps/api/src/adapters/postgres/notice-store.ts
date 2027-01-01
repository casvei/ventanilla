import { present } from '../../app/observations.ts';
import type { NoticeKey, NoticeMemory, NoticeStorePort } from '../../ports/notice-store.ts';
import type { Db } from './db.ts';

export function createPostgresNoticeStore(db: Db): NoticeStorePort {
  return {
    async read() {
      // One statement, so a load running at the same time cannot mix two graphs.
      const { rows } = await db.query<NoticeMemory>(
        `select
           (select coalesce(jsonb_agg(to_jsonb(k)), '[]') from notice_keys k) as keys,
           (select coalesce(jsonb_agg(jsonb_build_object(
                     'id', id, 'title', title, 'status', status) order by position), '[]')
              from nodes) as nodes,
           (select coalesce(jsonb_agg(jsonb_build_object(
                     'from', source, 'type', type, 'to', target) order by position), '[]')
              from edges) as edges,
           (select coalesce(jsonb_object_agg(relation, direction), '{}')
              from propagation) as directions`,
      );
      const memory = rows[0]!;
      // Inside JSON a time is a string and an absent field is null.
      const keys = memory.keys.map((key) =>
        present({ ...key, observed_at: new Date(key.observed_at) }),
      );
      return { ...memory, keys };
    },

    update: (remove: NoticeKey[], put: NoticeKey[]) =>
      db.transaction(async (tx) => {
        await tx.query(
          `delete from notice_keys k using jsonb_to_recordset($1::jsonb)
               as r(node text, cause text, lifted boolean)
            where k.node = r.node and k.cause = r.cause and k.lifted = r.lifted`,
          [JSON.stringify(remove)],
        );
        await tx.query(
          `insert into notice_keys (node, url, locator, status, cause, observed_at, last_verified,
                                    lifted)
           select * from jsonb_to_recordset($1::jsonb)
               as r(node text, url text, locator text, status text, cause text,
                    observed_at timestamptz, last_verified text, lifted boolean)
           on conflict (node, cause, lifted) do update
           set url = excluded.url, locator = excluded.locator, status = excluded.status,
               observed_at = excluded.observed_at, last_verified = excluded.last_verified`,
          [JSON.stringify(put)],
        );
      }),
  };
}
