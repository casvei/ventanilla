import { present } from '../../app/observations.ts';
import type {
  Baseline,
  LinkCount,
  OutageCount,
  WatchedNode,
  WatchStorePort,
} from '../../ports/watch-store.ts';
import type { Db } from './db.ts';

export function createPostgresWatchStore(db: Db): WatchStorePort {
  // An absent optional field is an absent key, never null.
  const all = async <T extends object>(sql: string): Promise<T[]> =>
    (await db.query<T>(sql)).rows.map(present);

  return {
    async read() {
      return {
        nodes: await all<WatchedNode>(
          'select id, url, locator, fallback_url, last_verified from nodes order by position',
        ),
        links: await all<LinkCount>('select * from link_counts'),
        baselines: await all<Baseline>('select * from link_baselines'),
        outages: await all<OutageCount>('select * from host_outages'),
      };
    },

    save: ({ links, baselines, outages }) =>
      db.transaction(async (tx) => {
        // First, as a load does, so that no node goes away between the join and the insert.
        await tx.query('select 1 from graph_meta for update');
        await tx.query('delete from link_counts');
        await tx.query(
          `insert into link_counts (url, locator, outcome, times, counted_at, content_hash,
                                    same_hash, hash_since)
           select * from jsonb_to_recordset($1::jsonb)
               as r(url text, locator text, outcome text, times integer, counted_at timestamptz,
                    content_hash text, same_hash integer, hash_since timestamptz)`,
          [JSON.stringify(links)],
        );
        await tx.query('delete from link_baselines');
        await tx.query(
          `insert into link_baselines (node, url, locator, content_hash, last_verified, varying)
           select r.* from jsonb_to_recordset($1::jsonb)
               as r(node text, url text, locator text, content_hash text, last_verified text,
                    varying integer)
             join nodes n on n.id = r.node`,
          [JSON.stringify(baselines)],
        );
        await tx.query('delete from host_outages');
        await tx.query(
          `insert into host_outages (host, times, counted_at)
           select * from jsonb_to_recordset($1::jsonb)
               as r(host text, times integer, counted_at timestamptz)`,
          [JSON.stringify(outages)],
        );
      }),
  };
}
