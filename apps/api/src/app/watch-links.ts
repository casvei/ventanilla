// The link watch job: one call is one run over every pointer and fallback_url of the graph.
// A reading changes a status only when it repeats; `needs_review` is left to the curator.
import type { ClockPort } from '../ports/clock.ts';
import type { GraphPort } from '../ports/graph.ts';
import type { LinkCheckerPort } from '../ports/link-checker.ts';
import type { Observation, ObservationsPort, ObservedStatus } from '../ports/observations.ts';
import type { SourcePointer } from '../ports/source-reader.ts';
import type { LinkCount, WatchedNode, WatchStorePort } from '../ports/watch-store.ts';
import { isSettled } from './effective-status.ts';
import { present } from './observations.ts';

export interface Change {
  node: string;
  pointer: SourcePointer;
  status: ObservedStatus;
  cause: string;
  target?: string;
}

export interface WatchResult {
  changed: Change[];
  lifted: Change[];
  // A fallback_url has no locator.
  pending: { url: string; locator?: string; outcome: string }[];
  // Host names.
  outages: string[];
  // Hosts whose outage degraded their nodes in this run.
  notices: string[];
  fallbacks: { node: string; url: string; state: 'broken' | 'blocked' }[];
  // Node ids.
  no_working_link: string[];
  varying: { node: string; pointer: SourcePointer; message: string }[];
}

// A pointer, or a fallback_url with '' as its locator.
type Link = SourcePointer;

interface Reading {
  outcome: string;
  content_hash?: string;
  to?: string;
  at: Date;
}

const APART_MS = 20 * 3_600_000;
const OUTAGES_TO_DEGRADE = 3;
const DOWN = ['zone_missing', 'unavailable'];
// The causes that two good readings lift.
const LIFTABLE = [...DOWN, 'gone', 'moved', 'redirected_to_home', 'blocked', 'host_outage'];

const needed = (outcome: string): number => (DOWN.includes(outcome) ? 3 : 2);
export const isBroken = (count: LinkCount | undefined): count is LinkCount =>
  count !== undefined && count.outcome !== 'ok' && count.times >= needed(count.outcome);
const counts = (previous: { counted_at: Date } | undefined, at: Date): boolean =>
  !previous || at.getTime() - previous.counted_at.getTime() >= APART_MS;

const linkKey = ({ url, locator }: Link): string => JSON.stringify([url, locator]);
const baselineKey = (node: string, link: Link): string =>
  JSON.stringify([node, link.url, link.locator]);
export const hostOf = ({ url }: Pick<Link, 'url'>): string => URL.parse(url)?.hostname ?? url;
// For `boe:` locators a page is one block of a law.
const pageOf = ({ url, locator }: Link): string =>
  locator.startsWith('boe:') ? `${url} ${locator}` : (URL.parse(url)?.href ?? url);

const pointerOf = ({ url, locator }: WatchedNode): SourcePointer | undefined =>
  typeof url === 'string' && typeof locator === 'string' ? { url, locator } : undefined;
const fallbackOf = ({ fallback_url }: WatchedNode): Link | undefined =>
  typeof fallback_url === 'string' ? { url: fallback_url, locator: '' } : undefined;

export const linksOf = (nodes: WatchedNode[]): Map<string, Link> =>
  new Map(
    nodes
      .flatMap((node) => [pointerOf(node), fallbackOf(node)])
      .flatMap((link) => (link ? [[linkKey(link), link] as const] : [])),
  );

const sameObservation = (a: Observation, b: Observation): boolean =>
  a.node === b.node && a.cause === b.cause && linkKey(a.pointer) === linkKey(b.pointer);

const toChange = ({ node, pointer, status, cause, target }: Observation): Change =>
  present({ node, pointer, status, cause, target });

// `Map.groupBy` is newer than the `lib` of this package.
function byHost(links: Iterable<[string, Link]>): Map<string, [string, Link][]> {
  const hosts = new Map<string, [string, Link][]>();
  for (const entry of links) {
    const host = hostOf(entry[1]);
    hosts.set(host, [...(hosts.get(host) ?? []), entry]);
  }
  return hosts;
}

// Hosts side by side, the links of one host in turn. After a failure no new check starts.
async function readAll(
  checker: LinkCheckerPort,
  clock: ClockPort,
  links: Map<string, Link>,
): Promise<Map<string, Reading>> {
  const hosts = byHost(links);
  const readings = new Map<string, Reading>();
  let failure: { error: unknown } | undefined;
  await Promise.all(
    [...hosts.values()].map(async (ofHost) => {
      for (const [key, link] of ofHost) {
        if (failure) return;
        try {
          const result = link.locator
            ? await checker.check(link)
            : await checker.checkLink(link.url);
          readings.set(key, { ...result, at: clock.now() });
        } catch (error) {
          failure ??= { error };
        }
      }
    }),
  );
  if (failure) throw failure.error;
  return readings;
}

// The hosts with two pages or more where no checked pointer shows its zone, and when.
function hostsDown(links: Map<string, Link>, readings: Map<string, Reading>): Map<string, Date> {
  const down = new Map<string, Date>();
  const pointers = [...links].filter(([, link]) => link.locator);
  for (const [host, ofHost] of byHost(pointers)) {
    const checked = ofHost.filter(([key]) => readings.get(key)!.outcome !== 'not_checked');
    if (new Set(checked.map(([, link]) => pageOf(link))).size < 2) continue;
    if (!checked.every(([key]) => DOWN.includes(readings.get(key)!.outcome))) continue;
    down.set(host, new Date(Math.max(...checked.map(([key]) => readings.get(key)!.at.getTime()))));
  }
  return down;
}

export function createWatchLinks(deps: {
  graph: GraphPort;
  store: WatchStorePort;
  observations: ObservationsPort;
  // The checker of one run.
  openChecker: () => LinkCheckerPort;
  clock: ClockPort;
}): () => Promise<WatchResult> {
  const { graph, store, observations, openChecker, clock } = deps;

  return async () => {
    const memory = await store.read();
    const links = linksOf(memory.nodes);
    const readings = await readAll(openChecker(), clock, links);
    const down = hostsDown(links, readings);

    const linkCounts = new Map(memory.links.map((count) => [linkKey(count), count]));
    // The links that counted a reading in this run, with what they had before it.
    const counted = new Map<string, LinkCount | undefined>();
    for (const [key, link] of links) {
      const { outcome, content_hash, at } = readings.get(key)!;
      const previous = linkCounts.get(key);
      if (down.has(hostOf(link)) || outcome === 'not_checked' || !counts(previous, at)) continue;
      const again = previous?.outcome === outcome;
      const sameHash = again && previous.content_hash === content_hash;
      linkCounts.set(key, {
        ...link,
        outcome,
        times: again ? previous.times + 1 : 1,
        counted_at: at,
        content_hash,
        same_hash: sameHash ? previous.same_hash + 1 : 1,
        hash_since: sameHash ? previous.hash_since : at,
      });
      counted.set(key, previous);
    }

    const outages = new Map(memory.outages.map((outage) => [outage.host, outage]));
    for (const [key, link] of links) {
      // A counted pointer of a host that is not down breaks its row of outages.
      if (link.locator && counted.has(key)) outages.delete(hostOf(link));
    }
    // The hosts whose outage counted in this run and is at least the third in a row.
    const degraded = new Map<string, Date>();
    const notices: string[] = [];
    for (const [host, at] of down) {
      const previous = outages.get(host);
      if (!counts(previous, at)) continue;
      const times = (previous?.times ?? 0) + 1;
      outages.set(host, { host, times, counted_at: at });
      if (times === OUTAGES_TO_DEGRADE) notices.push(host);
      if (times >= OUTAGES_TO_DEGRADE) degraded.set(host, at);
    }
    // Good readings from before the outage do not lift what it degrades.
    for (const [key, count] of linkCounts) {
      if (count.outcome === 'ok' && degraded.has(hostOf(count))) {
        linkCounts.set(key, { ...count, times: 0 });
      }
    }

    const baselines = new Map(
      memory.baselines.map((baseline) => [baselineKey(baseline.node, baseline), baseline]),
    );
    const found: Observation[] = [];
    for (const node of memory.nodes) {
      const pointer = pointerOf(node);
      if (!pointer) continue;
      const key = linkKey(pointer);
      const { outcome, content_hash, to, at } = readings.get(key)!;
      const count = linkCounts.get(key);
      const id = baselineKey(node.id, pointer);
      let baseline = baselines.get(id);
      const observe = (status: ObservedStatus, cause: string, reason: string, when = at) =>
        found.push({ node: node.id, pointer, status, cause, reason, observed_at: when });

      if (outcome === 'ok') {
        const since = count?.content_hash === content_hash ? count!.hash_since : at;
        // No content yet, or a confirmation that covers this one.
        if (
          !baseline ||
          isSettled({ at: since, last_verified: baseline.last_verified }, node.last_verified)
        ) {
          baseline = {
            node: node.id,
            ...pointer,
            content_hash: content_hash!,
            last_verified: node.last_verified,
            varying: 0,
          };
        } else if (counted.has(key)) {
          const before = baseline.varying ? counted.get(key)?.content_hash : baseline.content_hash;
          baseline = {
            ...baseline,
            varying: content_hash === before ? 0 : baseline.varying + 1,
          };
        }
        if (counted.has(key) && count!.same_hash >= 2 && content_hash !== baseline.content_hash) {
          const day = at.toISOString().slice(0, 10).replaceAll('-', '');
          observe('needs_review', `new_content_${day}`, 'new_content');
          baseline = {
            ...baseline,
            content_hash: content_hash!,
            last_verified: node.last_verified,
            varying: 0,
          };
        }
      } else if (counted.has(key)) {
        if (baseline) baseline = { ...baseline, varying: 0 };
        if (count!.times >= needed(outcome)) {
          observe(outcome === 'blocked' ? 'unverifiable' : 'link_degraded', outcome, outcome);
          // Only a target with a host can be recorded.
          if (to && URL.parse(to)?.hostname) found.at(-1)!.target = to;
        }
      }
      if (baseline) baselines.set(id, baseline);

      const since = degraded.get(hostOf(pointer));
      if (since) observe('link_degraded', 'host_outage', 'host_outage', since);
    }

    // What is new or lifted is what the observations say, not the counts.
    const observed = await observations.list();
    const pointers = new Map(memory.nodes.map((node) => [node.id, pointerOf(node)]));
    const toLift = observed.filter(({ node, pointer, cause }) => {
      const current = pointers.get(node);
      const key = linkKey(pointer);
      const count = linkCounts.get(key);
      return (
        LIFTABLE.includes(cause) &&
        current !== undefined &&
        linkKey(current) === key &&
        counted.has(key) &&
        count!.outcome === 'ok' &&
        count!.times >= 2
      );
    });

    const recorded: Observation[] = [];
    let nodes: WatchedNode[];
    try {
      for (const next of found) {
        if (observed.some((other) => sameObservation(other, next))) continue;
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
        } else {
          recorded.push(next);
        }
      }

      // The graph as it is now: what no loaded node has is forgotten.
      ({ nodes } = await store.read());
      const loaded = linksOf(nodes);
      const hosts = new Set([...loaded.values()].filter((l) => l.locator).map(hostOf));
      const pointed = new Set(
        nodes.flatMap((node) => {
          const pointer = pointerOf(node);
          return pointer ? [baselineKey(node.id, pointer)] : [];
        }),
      );
      await store.save({
        links: [...linkCounts].filter(([key]) => loaded.has(key)).map(([, count]) => count),
        baselines: [...baselines].filter(([key]) => pointed.has(key)).map(([, kept]) => kept),
        outages: [...outages.values()].filter(({ host }) => hosts.has(host)),
      });
    } catch (error) {
      // The counts were not saved, so no status stays changed.
      await Promise.allSettled(recorded.map((observation) => observations.lift(observation)));
      throw error;
    }
    // After the save: a lift that fails is done again by the next good reading.
    for (const observation of toLift) await observations.lift(observation);

    const stored = await observations.list();
    const result: WatchResult = {
      changed: recorded.map((next) =>
        toChange(stored.find((other) => sameObservation(other, next)) ?? next),
      ),
      lifted: toLift.map(toChange),
      pending: [],
      outages: [...down.keys()],
      notices,
      fallbacks: [],
      no_working_link: [],
      varying: [],
    };

    const unsettled = new Set<string>();
    for (const node of nodes) {
      const pointer = pointerOf(node);
      const fallback = fallbackOf(node);
      const own = pointer && linkCounts.get(linkKey(pointer));
      if (pointer) {
        const baseline = baselines.get(baselineKey(node.id, pointer));
        if (own?.outcome === 'ok' && baseline && baseline.content_hash !== own.content_hash) {
          unsettled.add(linkKey(pointer));
        }
        if ((baseline?.varying ?? 0) >= 3) {
          result.varying.push({
            node: node.id,
            pointer,
            message: 'content varies on every reading',
          });
        }
      }
      const other = fallback && linkCounts.get(linkKey(fallback));
      if (!isBroken(other)) continue;
      const state = other.outcome === 'blocked' ? 'blocked' : 'broken';
      result.fallbacks.push({ node: node.id, url: other.url, state });
      // A blocked link proves nothing.
      const urlBroken =
        (isBroken(own) && own.outcome !== 'blocked') ||
        stored.some(
          (o) =>
            o.node === node.id &&
            o.cause === 'host_outage' &&
            pointer !== undefined &&
            linkKey(o.pointer) === linkKey(pointer),
        );
      if (state === 'broken' && urlBroken) result.no_working_link.push(node.id);
    }
    for (const [key, { url, locator }] of linksOf(nodes)) {
      const count = linkCounts.get(key);
      if (!count) continue;
      const change = count.outcome !== 'ok' && count.times < needed(count.outcome);
      if (!change && !unsettled.has(key)) continue;
      const outcome = change ? count.outcome : 'new_content';
      result.pending.push(present({ url, locator: locator || undefined, outcome }));
    }
    return result;
  };
}
