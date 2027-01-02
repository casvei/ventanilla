// One run of each watch job at a time, over every process of the database: a session advisory lock
// on a connection of its own, which the server frees when that connection ends.
import type { Db } from './db.ts';

// The first key of the advisory locks of this project.
export const NAMESPACE = 1_986_359_924;
const JOBS = { 'watch links': 1, 'watch boe': 2 } as const;

export type Job = keyof typeof JOBS;

// The `where` is for a session that already has the lock, because an advisory lock is re-entrant in
// its own session; between sessions `pg_try_advisory_lock` decides.
const TAKE = `
  select pg_try_advisory_lock($1::int, $2::int) as taken
  where not exists (
    select from pg_locks
    where locktype = 'advisory' and objsubid = 2
      and database = (select oid from pg_database where datname = current_database())
      and classid = $1::int::oid and objid = $2::int::oid)`;

export async function withJobLock<T>(db: Db, job: Job, work: () => Promise<T>): Promise<T> {
  return db.session(async (query) => {
    const key = [NAMESPACE, JOBS[job]];
    const { rows } = await query<{ taken: boolean }>(TAKE, key);
    if (!rows[0]?.taken) throw new Error(`${job} is already running in another process: nothing was run`);
    try {
      return await work();
    } finally {
      // A failed unlock does not hide the result of the job: the end of the connection frees the lock.
      await query('select pg_advisory_unlock($1::int, $2::int)', key).catch(() => {});
    }
  });
}
