// The BOE watch job: one call crosses daily summaries with the linked laws. A node needs review
// when its block has a version of a later reference that is in those summaries, or when its law is
// repealed or annulled. Norms are matched by identifier only.
import type { BoeChangesPort, BoeSummary } from '../ports/boe-changes.ts';
import type { ClockPort } from '../ports/clock.ts';
import type { GraphPort } from '../ports/graph.ts';
import type { NoticeStorePort } from '../ports/notice-store.ts';
import type { NotifierPort } from '../ports/notifier.ts';
import type { Observation, ObservationsPort } from '../ports/observations.ts';
import type { WatchedNode, WatchStorePort } from '../ports/watch-store.ts';
import { createWatchSummary } from './watch-summary.ts';

const DAYS = 15;
// The law id comes from the untrusted pointer, as the anchor does; neither can alter a request path.
const SAFE = /^[\w-]+$/;

type Linked = WatchedNode & { url: string; locator: string };

// YYYY-MM-DD from eight digits that form a real calendar day.
export function isoDay(digits = ''): string | undefined {
  if (!/^\d{8}$/.test(digits)) return undefined;
  const day = `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
  const time = Date.parse(`${day}T00:00:00Z`);
  // Date.parse takes 30 February for 2 March.
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(day) ? day : undefined;
}

// The last calendar days in Madrid, today first, as YYYYMMDD.
function lastDays(now: Date): string[] {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(now);
  const midnight = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: DAYS }, (_, back) =>
    new Date(midnight - back * 86_400_000).toISOString().slice(0, 10).replaceAll('-', ''),
  );
}

function lawOf({ url, locator }: WatchedNode): string | undefined {
  if (typeof url !== 'string' || typeof locator !== 'string') return undefined;
  const page = URL.parse(url);
  const id = page?.hostname === 'www.boe.es' ? page.searchParams.get('id') : null;
  return id && SAFE.test(id) ? id : undefined;
}

// The linked nodes by law.
function byLaw(nodes: WatchedNode[]): Map<string, Linked[]> {
  const laws = new Map<string, Linked[]>();
  for (const node of nodes) {
    const law = lawOf(node);
    if (law) laws.set(law, [...(laws.get(law) ?? []), node as Linked]);
  }
  return laws;
}

export function createWatchBoe(deps: {
  changes: BoeChangesPort;
  graph: GraphPort;
  store: WatchStorePort;
  observations: ObservationsPort;
  notices: NoticeStorePort;
  notifier: NotifierPort;
  manualChecks: () => Promise<{ node: string; reason: string }[]>;
  clock: ClockPort;
}) {
  const { changes, graph, store, observations, clock } = deps;
  const summarize = createWatchSummary(deps);

  // With no `date` and no `summary`, this is the daily run.
  return async ({ date, summary }: { date?: string; summary?: BoeSummary }) => {
    const started_at = clock.now();
    const daily = date === undefined && summary === undefined;
    const lines: string[] = [];

    const summaries = summary ? [summary] : [];
    let unread = 0;
    const days = summary ? [] : date ? [date.replaceAll('-', '')] : lastDays(started_at);
    for (const day of days) {
      const answer = await changes.summary(day);
      if (answer.ok) summaries.push(answer.value);
      else if (!answer.missing) {
        unread += 1;
        lines.push(`Not read: summary of ${isoDay(day)}: ${answer.detail}`);
      }
    }
    if (summaries.length > 0) lines.unshift(`BOE summaries read: ${summaries.length}`);
    else if (unread === 0) lines.unshift('There was no BOE summary for the days asked');
    // Each identifier of the summaries, with the day that published it.
    const published = new Map(
      summaries.flatMap(({ day, ids }) => ids.map((id) => [id, isoDay(day)] as const)),
    );

    const found: Observation[] = [];
    // The daily run skips what the curator confirmed after it was published.
    const observe = (node: Linked, cause: string, since?: string, effective_date?: string) => {
      if (daily && since && node.last_verified && since < node.last_verified) return;
      const { id, url, locator } = node;
      found.push({
        node: id,
        pointer: { url, locator },
        status: 'needs_review',
        cause,
        reason: cause,
        effective_date,
        observed_at: clock.now(),
      });
    };

    for (const [law, nodes] of byLaw((await store.read()).nodes)) {
      const state = await changes.lawState(law);
      if (!state.ok) lines.push(`Not read: metadata of ${law}: ${state.detail}`);
      else {
        const since = isoDay(state.value.repealed_on);
        for (const node of nodes) {
          if (state.value.repealed) observe(node, 'law_repealed', since, since);
          if (state.value.annulled) observe(node, 'law_annulled', since, since);
        }
      }

      const references = await changes.laterReferences(law);
      if (!references.ok) {
        lines.push(`Not read: analysis of ${law}: ${references.detail}`);
        continue;
      }
      const matched = [...new Set(references.value)].filter((id) => published.has(id));
      if (matched.length === 0) continue;

      const blocks = new Map<string, Linked[]>();
      for (const node of nodes) {
        if (!node.locator.startsWith('boe:')) continue;
        const anchor = node.locator.slice('boe:'.length);
        blocks.set(anchor, [...(blocks.get(anchor) ?? []), node]);
      }
      const seen = new Set<string>();
      let complete = true;
      for (const [anchor, sharing] of blocks) {
        const versions = SAFE.test(anchor) ? await changes.versions(law, anchor) : undefined;
        if (!versions?.ok) {
          complete = false;
          lines.push(`Not read: block ${anchor} of ${law}: ${versions?.detail ?? 'unsafe anchor'}`);
          continue;
        }
        for (const id of matched) {
          const brought = versions.value.filter(({ norm }) => norm === id);
          if (brought.length === 0) continue;
          seen.add(id);
          // The earliest date: the curator has to act from the first one.
          const [first] = brought.flatMap(({ in_force }) => isoDay(in_force) ?? []).sort();
          for (const node of sharing) observe(node, id, published.get(id), first);
        }
      }
      const unlinked = matched.filter((id) => !seen.has(id));
      if (complete && unlinked.length > 0) {
        lines.push(
          `${law} has a new reference (${unlinked.join(', ')}) and no linked article has its version`,
        );
      }
    }

    // What is found again is recorded again, which only refreshes its effective date.
    for (const next of found) {
      try {
        await observations.record(next);
      } catch (error) {
        // A load removed the node while it was being read.
        if (await graph.getNode(next.node)) throw error;
        continue;
      }
      // A load may have given the node another pointer while it was being read.
      const node = await graph.getNode(next.node);
      if (node?.url !== next.pointer.url || node.locator !== next.pointer.locator) {
        await observations.lift(next);
      }
    }

    const { error } = await summarize({ job: 'boe', started_at, ended_at: clock.now() });
    // The only summary of `date`, or every one that the daily run could ask for.
    const failed = unread > 0 && summaries.length === 0;
    return { text: lines.map((line) => `${line}\n`).join(''), failed, error };
  };
}
