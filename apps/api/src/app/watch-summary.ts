// The summary of one watch run. A status is told once: what was told is kept as a key, which also
// says later that the status was lifted.
import type { GraphPort } from '../ports/graph.ts';
import type { NoticeKey, NoticeStorePort } from '../ports/notice-store.ts';
import type { NotifierPort, Summary, Titled } from '../ports/notifier.ts';
import type { ObservationsPort, StoredObservation } from '../ports/observations.ts';
import type { WatchStorePort } from '../ports/watch-store.ts';
import { effectiveStatus, isSettled } from './effective-status.ts';
import { present } from './observations.ts';
import { dependentsOf } from './propagation.ts';
import { hostOf, type WatchResult } from './watch-links.ts';

export interface SummaryRun {
  job: string;
  started_at: Date;
  ended_at: Date;
  // Only the link watch has one.
  watch?: WatchResult;
}

export interface Delivery {
  summary: Summary;
  sent: boolean;
  // Why the notice failed.
  error?: unknown;
}

// The same observation, not a later one with the same cause.
const isOf = (key: NoticeKey, found: StoredObservation): boolean =>
  key.node === found.node &&
  key.status === found.status &&
  key.cause === found.cause &&
  key.url === found.pointer.url &&
  key.locator === found.pointer.locator &&
  key.observed_at.getTime() === found.observed_at.getTime();

const toKey = (found: StoredObservation): NoticeKey => {
  const { node, pointer, status, cause, observed_at, last_verified } = found;
  return present({ node, ...pointer, status, cause, observed_at, last_verified, lifted: false });
};

export function createWatchSummary(deps: {
  graph: GraphPort;
  observations: ObservationsPort;
  store: WatchStorePort;
  notices: NoticeStorePort;
  notifier: NotifierPort;
  manualChecks: () => Promise<{ node: string; reason: string }[]>;
}): (run: SummaryRun) => Promise<Delivery> {
  const { graph, observations, store, notices, notifier, manualChecks } = deps;

  return async ({ job, started_at, ended_at, watch }) => {
    const listed = await manualChecks();
    const { keys, nodes, edges, directions } = await notices.read();
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const unknown = listed.find(({ node }) => !byId.has(node));
    if (unknown) throw new Error(`manual check of an unknown node: ${unknown.node}`);
    const titled = (node: string): Titled => ({ node, title: byId.get(node)?.title ?? node });

    const memory = await store.read();
    const watched = new Map(memory.nodes.map((node) => [node.id, node]));
    const observed = (await observations.list()).filter(({ node }) => byId.has(node));

    // A key whose observation is gone was lifted, unless a load cleared it: a confirmation or
    // another pointer.
    const forgotten: NoticeKey[] = [];
    const found: NoticeKey[] = [];
    for (const key of keys) {
      const node = watched.get(key.node);
      if (node && key.lifted) continue;
      if (node && observed.some((other) => isOf(key, other))) continue;
      forgotten.push(key);
      if (
        node &&
        node.url === key.url &&
        node.locator === key.locator &&
        !isSettled({ at: key.observed_at, last_verified: key.last_verified }, node.last_verified)
      ) {
        found.push({ ...key, lifted: true });
      }
    }
    const lifted = [...keys.filter((key) => key.lifted && watched.has(key.node)), ...found];
    const changed = observed.filter(
      (next) => !keys.some((key) => !key.lifted && isOf(key, next)),
    );
    // Before the notice: nothing else remembers a lifted status.
    await notices.update(forgotten, found);

    const reach = (origins: string[]) => dependentsOf(edges, directions, origins);
    const touched = new Set([...changed, ...lifted].map(({ node }) => node));
    const reached = reach(changed.map(({ node }) => node));
    for (const { node, status } of changed) {
      if (status === 'needs_review') for (const id of reached.get(node)!) touched.add(id);
    }

    const outages = watch?.outages ?? [];
    const working = (node: string): string | undefined => {
      const url = watched.get(node)?.fallback_url;
      if (url === undefined || outages.includes(hostOf({ url }))) return undefined;
      const read = memory.links.find((link) => link.url === url && link.locator === '');
      return read?.outcome === 'ok' ? url : undefined;
    };

    const changes = await Promise.all(
      changed.map(async (next) => {
        const { node, pointer, cause, effective_date } = next;
        const { curated, effective, causes } = (await graph.statusOf(node))!;
        // What this summary does not tell as new.
        const before = causes.filter(
          (given) =>
            !changed.some(
              (other) =>
                other.node === given.origin &&
                other.status === given.status &&
                other.reason === given.reason &&
                other.observed_at.getTime() === given.observed_at.getTime(),
            ),
        );
        const dependents = [...reached.get(node)!];
        const further = reach(dependents);
        return present({
          ...titled(node),
          pointer,
          status_before: effectiveStatus(curated, [
            ...before.map((given) => given.status),
            ...lifted.filter((key) => key.node === node).map((key) => key.status),
          ]),
          status_after: effective,
          cause,
          effective_date,
          fallback: working(node),
          affected: dependents.filter((id) => further.get(id)!.size === 0).map(titled),
        });
      }),
    );

    const fallbacks = (state: 'broken' | 'blocked') =>
      (watch?.fallbacks ?? [])
        .filter((fallback) => fallback.state === state)
        .map(({ node, url }) => ({ node, url }));
    const summary: Summary = {
      run: { job, started_at, ended_at },
      changes,
      lifted: lifted.map(({ node, url, locator, status, cause }) => ({
        ...titled(node),
        pointer: { url, locator },
        status,
        cause,
      })),
      pending: watch?.pending ?? [],
      outages,
      manual: {
        unverifiable: nodes
          .filter(
            ({ id, status }) =>
              status === 'unverifiable' ||
              observed.some((other) => other.node === id && other.status === 'unverifiable'),
          )
          .map(({ id }) => ({ node: id })),
        blocked_fallbacks: fallbacks('blocked'),
        listed,
      },
      broken_fallbacks: fallbacks('broken'),
      no_working_link: watch?.no_working_link ?? [],
      varying: watch?.varying ?? [],
      counts: {
        changes: changes.length,
        lifted: lifted.length,
        untouched: nodes.filter(({ id }) => !touched.has(id)).length,
      },
    };
    if (changes.length === 0 && lifted.length === 0) return { summary, sent: false };

    try {
      await notifier.notify(summary);
    } catch (error) {
      return { summary, sent: false, error };
    }
    await notices.update(lifted, changed.map(toKey));
    return { summary, sent: true };
  };
}
