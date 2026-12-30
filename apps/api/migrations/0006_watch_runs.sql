-- One row per run of a watch job that got to start, for `watch status`. No message is stored: the
-- job, two times and two flags, which are null until the run ends.
create table watch_runs (
  id integer generated always as identity primary key,
  job text not null,
  started_at timestamptz not null,
  ended_at timestamptz,
  failed boolean,
  notice_failed boolean
);
