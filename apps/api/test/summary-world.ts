// The world of the run summary tests: the `watch links` world plus the summary of #84.
//
// Contract these tests expect, besides what the Specification of #84 names:
// - `app/watch-summary.ts`: `createWatchSummary({ graph, observations, store, notices, notifier,
//   manualChecks })` returns one call per run: `({ job, started_at, ended_at, watch? })`, resolving
//   to `{ summary, sent, error? }`. `store` is the watch store, `manualChecks()` reads the entries.
// - `ports/notifier.ts`: `NotifierPort` is `{ notify(summary): Promise<void> }`; `reportDay(start)`.
// - `adapters/memory/notice-store.ts`: `createMemoryNoticeStore(memoryGraph)`.
// - `adapters/postgres/notice-store.ts`: `createPostgresNoticeStore(db)`.
// - `adapters/notifier/notifier.ts`: `createNotifier({ reportDir?, write })`.
// - `adapters/notifier/manual-checks.ts`: `readManualChecks(path)`.
// - `app/summary-text.ts`: `summaryText(summary)`.
// - `config.ts`: `loadWatchConfig(env)` returns `{ reportDir? }`.
// Summary shape: the `Summary` type below.
import type { ModelNode } from '@ventanilla/graph-schema';
import type { PathGraph } from '@ventanilla/path';
import type { ObservedStatus } from '../src/ports/observations.ts';
import type { SourcePointer } from '../src/ports/source-reader.ts';
import { HOUR, pointerOf, world, type WatchResult, type WorldOptions } from './watch-world.ts';

export interface ManualCheck {
  node: string;
  reason: string;
}

interface Titled {
  node: string;
  title: string;
}

export interface Summary {
  run: { job: string; started_at: Date; ended_at: Date };
  changes: (Titled & {
    pointer: SourcePointer;
    status_before: string;
    status_after: string;
    cause: string;
    effective_date?: string;
    fallback?: string;
    affected: Titled[];
  })[];
  lifted: (Titled & { pointer: SourcePointer; status: ObservedStatus; cause: string })[];
  pending: WatchResult['pending'];
  outages: string[];
  manual: {
    unverifiable: { node: string }[];
    blocked_fallbacks: { node: string; url: string }[];
    listed: ManualCheck[];
  };
  broken_fallbacks: { node: string; url: string }[];
  no_working_link: string[];
  varying: WatchResult['varying'];
  counts: { changes: number; lifted: number; untouched: number };
}

export interface Delivery {
  summary: Summary;
  sent: boolean;
  error?: unknown;
}

export interface SummaryOptions extends WorldOptions {
  // Called with every summary, after the recording one.
  notifier?: { notify(summary: Summary): Promise<void> };
}

// A node without a pointer, such as a procedure.
export const plain = (id: string, type = 'Invented'): ModelNode => ({
  id,
  type,
  title: `Title of ${id}`,
  status: 'ok',
  last_verified: '2026-01-01',
});

export const titled = (id: string) => ({ node: id, title: `Title of ${id}` });

export const nodesOf = (entries: { node: string }[]): string[] =>
  entries.map((entry) => entry.node).sort();

export async function summaryWorld(graph: PathGraph, options: SummaryOptions = {}) {
  const w = await world(graph, options);
  const { createWatchSummary } = await import('../src/app/watch-summary.ts');

  const control: {
    manual: ManualCheck[];
    // While set, `notify` fails with it.
    fail?: Error;
    // While true, the notice store fails after `notify` was called.
    failStoreAfterNotify: boolean;
  } = { manual: [], failStoreAfterNotify: false };
  // The summaries that were delivered.
  const sent: Summary[] = [];
  let loaded = graph;
  let notified = false;

  let memory: object | undefined;
  const noticeStore = async (): Promise<object> => {
    if (options.db) {
      const { createPostgresNoticeStore } = await import(
        '../src/adapters/postgres/notice-store.ts'
      );
      return createPostgresNoticeStore(options.db);
    }
    const { createMemoryNoticeStore } = await import('../src/adapters/memory/notice-store.ts');
    const { graph: port } = await w.adapters();
    return (memory ??= createMemoryNoticeStore(
      port as Parameters<typeof createMemoryNoticeStore>[0],
    ));
  };
  // Every method of the store, whatever its name, can be made to fail.
  const guarded = <T extends object>(store: T): T =>
    new Proxy(store, {
      get(target, key) {
        const value: unknown = Reflect.get(target, key);
        if (typeof value !== 'function') return value;
        return async (...args: unknown[]) => {
          if (notified && control.failStoreAfterNotify) throw new Error('the keys are down');
          return value.apply(target, args);
        };
      },
    });

  const notifier = {
    notify: async (summary: Summary) => {
      notified = true;
      if (control.fail) throw control.fail;
      await options.notifier?.notify(summary);
      sent.push(structuredClone(summary));
    },
  };

  const send = async (
    watch?: WatchResult,
    run: { job?: string; started_at?: Date } = {},
  ): Promise<Delivery> => {
    notified = false;
    const { graph: port, observations, store } = await w.adapters();
    const summarise = createWatchSummary({
      graph: port,
      observations,
      store,
      notices: guarded((await noticeStore()) as never),
      notifier,
      manualChecks: async () => control.manual,
    });
    return summarise({
      job: run.job ?? 'link',
      started_at: run.started_at ?? w.clock.now(),
      ended_at: w.clock.now(),
      watch,
    });
  };

  // The link watch and then its summary.
  const cycle = async () => {
    const started_at = w.clock.now();
    const watch = await w.run();
    return { watch, ...(await send(watch, { started_at })) };
  };

  return {
    ...w,
    control,
    sent,
    send,
    cycle,
    cycleAfterDay: () => {
      w.advance(24 * HOUR);
      return cycle();
    },
    // A day of the watch that sends no summary.
    watchOnly: () => w.day(),
    load: async (next: PathGraph) => {
      loaded = next;
      await w.load(next);
    },
    // An observation as a watch job records it.
    observe: async (
      id: string,
      status: ObservedStatus,
      cause: string,
      extra: { effective_date?: string } = {},
    ) => {
      const found = loaded.nodes.find((n) => n.id === id)!;
      await (await w.adapters()).observations.record({
        node: id,
        pointer: pointerOf(found),
        status,
        cause,
        reason: cause,
        observed_at: w.clock.now(),
        ...extra,
      });
    },
  };
}
