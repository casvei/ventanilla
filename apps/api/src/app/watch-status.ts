// The aggregates of the watch as text: counts, codes and times only.
import type { NodeStatus } from '../ports/graph.ts';
import type { LinkCount, WatchedNode } from '../ports/watch-store.ts';
import { isBroken, linksOf } from './watch-links.ts';

const JOBS = ['watch links', 'watch boe'];

// The last recorded run of one job. A run with no end was cut off, or is still going.
export interface LastRun {
  job: string;
  started_at: Date;
  ended_at?: Date;
  failed?: boolean;
}

export interface JobErrors {
  job: string;
  failed: number;
  unsent: number;
}

function tally(values: string[]): string[] {
  const found = new Map<string, number>();
  for (const value of values) found.set(value, (found.get(value) ?? 0) + 1);
  return [...found].map(([value, times]) => `${value}: ${times}`);
}

const many = (count: number, one: string): string => `${count} ${one}${count === 1 ? '' : 's'}`;

function runLine(run: LastRun | undefined): string {
  if (!run) return 'never';
  const start = run.started_at.toISOString();
  if (!run.ended_at) return `${start}, not finished`;
  return `${start} to ${run.ended_at.toISOString()}, ${run.failed ? 'failed' : 'ok'}`;
}

export function watchStatusText(state: {
  runs: LastRun[];
  errors: JobErrors[];
  nodes: WatchedNode[];
  links: LinkCount[];
  statuses: NodeStatus[];
  listed: number;
}): string {
  const { runs, errors, nodes, links, statuses, listed } = state;
  const counted = new Map(links.map((count) => [JSON.stringify([count.url, count.locator]), count]));
  // A row whose link is no longer in the graph is not counted.
  const loaded = [...linksOf(nodes).values()].map(({ url, locator }) => ({
    locator,
    count: counted.get(JSON.stringify([url, locator])),
  }));
  // A fallback_url has no locator.
  const outcomes = (fallback: boolean) =>
    tally(
      loaded
        .filter(({ locator }) => (locator === '') === fallback)
        .map(({ count }) => count?.outcome ?? 'no counted reading'),
    );
  const blocked = loaded.filter(
    ({ locator, count }) => locator === '' && isBroken(count) && count.outcome === 'blocked',
  );
  // Only needs_review propagates, so an `unverifiable` cause is the node's own.
  const unverifiable = statuses.filter(
    ({ curated, causes }) =>
      curated === 'unverifiable' || causes.some((cause) => cause.status === 'unverifiable'),
  );

  const section = (title: string, lines: string[]) => [title, ...lines.map((line) => `  ${line}`)];
  const lines = [
    ...section(
      'Last runs',
      JOBS.map((job) => `${job}: ${runLine(runs.find((run) => run.job === job))}`),
    ),
    ...section('Pointers', outcomes(false)),
    ...section('Fallback links', outcomes(true)),
    ...section('Nodes by effective status', tally(statuses.map(({ effective }) => effective))),
    ...section(
      'Errors in the last 7 days',
      JOBS.map((job) => {
        const { failed = 0, unsent = 0 } = errors.find((of) => of.job === job) ?? {};
        return `${job}: ${many(failed, 'failed run')}, ${many(unsent, 'notice')} not sent`;
      }),
    ),
    ...section('Manual checks', [
      `unverifiable nodes: ${unverifiable.length}`,
      `blocked fallback links: ${blocked.length}`,
      `listed: ${listed}`,
    ]),
  ];
  return `${lines.join('\n')}\n`;
}
