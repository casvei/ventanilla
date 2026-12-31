// The record of the runs of the watch jobs, for the command line only.
import { present } from '../../app/observations.ts';
import type { JobErrors, LastRun } from '../../app/watch-status.ts';
import type { Db } from './db.ts';
import type { Job } from './job-lock.ts';

const WEEK_MS = 7 * 86_400_000;

// The id of the run, which has no end yet.
export async function startRun(db: Db, job: Job, at: Date): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    'insert into watch_runs (job, started_at) values ($1, $2) returning id',
    [job, at.toISOString()],
  );
  return rows[0]!.id;
}

export async function endRun(
  db: Db,
  id: number,
  end: { at: Date; failed: boolean; noticeFailed: boolean },
): Promise<void> {
  await db.query(
    'update watch_runs set ended_at = $2, failed = $3, notice_failed = $4 where id = $1',
    [id, end.at.toISOString(), end.failed, end.noticeFailed],
  );
}

export async function lastRuns(db: Db): Promise<LastRun[]> {
  const { rows } = await db.query<LastRun>(
    `select distinct on (job) job, started_at, ended_at, failed
       from watch_runs order by job, id desc`,
  );
  return rows.map(present);
}

// Per job, the failed runs and the notices not sent among the runs that ended in the 7 days to `now`.
export async function recentErrors(db: Db, now: Date): Promise<JobErrors[]> {
  const { rows } = await db.query<JobErrors>(
    `select job,
            (count(*) filter (where failed))::int as failed,
            (count(*) filter (where notice_failed))::int as unsent
       from watch_runs
      where ended_at > $1 and ended_at <= $2
      group by job`,
    [new Date(now.getTime() - WEEK_MS).toISOString(), now.toISOString()],
  );
  return rows;
}
