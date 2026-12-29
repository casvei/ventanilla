// The world of the `watch links` tests: fake time and fake transport over a real link checker, with
// the in-memory adapters or PostgreSQL.
//
// Contract these tests expect, besides what the Specification of #83 names:
// - `app/watch-links.ts`: `createWatchLinks({ store, observations, openChecker, clock, ... })`
//   returns the job, one call per run, resolving to a `WatchResult`. `openChecker` gives the
//   checker of one run.
// - `adapters/memory/watch-store.ts`: `createMemoryWatchStore(memoryGraph)`.
// - `adapters/postgres/watch-store.ts`: `createPostgresWatchStore(db)`.
import type { ModelEdge, ModelNode, Propagation } from '@ventanilla/graph-schema';
import type { PathGraph } from '@ventanilla/path';
import type { createMemoryWatchStore } from '../src/adapters/memory/watch-store.ts';
import { createMemoryGraph } from '../src/adapters/memory/graph.ts';
import { createMemoryObservations } from '../src/adapters/memory/observations.ts';
import type { Db } from '../src/adapters/postgres/db.ts';
import { createPostgresGraph } from '../src/adapters/postgres/graph.ts';
import { createPostgresObservations } from '../src/adapters/postgres/observations.ts';
import { createLinkChecker } from '../src/adapters/sources/link-checker.ts';
import { loadConfig } from '../src/config.ts';
import type { GraphPort } from '../src/ports/graph.ts';
import type { LinkCheckerPort } from '../src/ports/link-checker.ts';
import type { ObservationsPort, ObservedStatus } from '../src/ports/observations.ts';
import type { SourcePointer } from '../src/ports/source-reader.ts';
import { redirect, setup, type Reply, type Route } from './fetcher-fakes.ts';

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
  notices: string[];
  fallbacks: { node: string; url: string; state: 'broken' | 'blocked' }[];
  // Node ids.
  no_working_link: string[];
  varying: { node: string; pointer: SourcePointer; message: string }[];
}

export const HOUR = 3_600_000;

export const HOST_A = 'pages.example';
export const HOST_B = 'other.example';
export const A = `https://${HOST_A}/a`;
export const A_OK = `https://${HOST_A}/ok`;
export const B1 = `https://${HOST_B}/b1`;
export const B2 = `https://${HOST_B}/b2`;

// A page with the zones `css:#one` and `css:#two`.
export const page = (one = 'First text.', two = 'Second text.'): Reply => ({
  headers: { 'content-type': 'text/html' },
  body: `<html><body><main><p id="one">${one}</p><p id="two">${two}</p></main></body></html>`,
});
// Answers 200 without any zone.
export const maintenance: Reply = {
  headers: { 'content-type': 'text/html' },
  body: '<html><body><main><p>Down for maintenance.</p></main></body></html>',
};
export const gone: Reply = { status: 404 };
export const blocked: Reply = { status: 403 };
export const unavailable: Reply = { status: 500 };
export const moved = (to: string): Reply => redirect(to, 301);

export const node = (
  id: string,
  url: string,
  locator = 'css:#one',
  extra: Record<string, string> = {},
): ModelNode => ({
  id,
  type: 'Invented',
  title: `Title of ${id}`,
  status: 'ok',
  last_verified: '2026-01-01',
  url,
  locator,
  ...extra,
});

export const graphOf = (nodes: ModelNode[], edges: ModelEdge[] = []): PathGraph => ({
  graph_version: '1',
  nodes,
  edges,
  variables: [],
});

const DIRECTIONS: Record<string, Propagation> = { needs: 'target_to_source' };

export const pointerOf = ({ url, locator }: ModelNode): SourcePointer => ({
  url: url as string,
  locator: locator as string,
});

// `node status` pairs, sorted.
export const summary = (entries: { node: string; status: string }[]): string[] =>
  entries.map((entry) => `${entry.node} ${entry.status}`).sort();

export interface WorldOptions {
  routes?: Record<string, Route>;
  // With a database, every run starts with new objects over it, as a new process would.
  db?: Db;
  directions?: Record<string, Propagation>;
}

export async function world(graph: PathGraph, options: WorldOptions = {}) {
  const { db, directions = DIRECTIONS } = options;
  const { createWatchLinks } = await import('../src/app/watch-links.ts');

  const routes: Record<string, Route> = options.routes ?? {};
  // The host slots stay in memory with a database too: `run` would move the fake time past the
  // deadline of a request while a query is in flight.
  const fakes = setup(routes);

  let adapters: () => Promise<{ graph: GraphPort; observations: ObservationsPort; store: ReturnType<typeof createMemoryWatchStore> }>;
  if (db) {
    const { createPostgresWatchStore } = await import('../src/adapters/postgres/watch-store.ts');
    adapters = async () => ({
      graph: createPostgresGraph(db),
      observations: createPostgresObservations(db),
      store: createPostgresWatchStore(db),
    });
  } else {
    const memoryStore = await import('../src/adapters/memory/watch-store.ts');
    const memory = createMemoryGraph();
    const same = {
      graph: memory,
      observations: createMemoryObservations(memory),
      store: memoryStore.createMemoryWatchStore(memory),
    };
    adapters = async () => same;
  }

  let loaded = graph;
  const hostsOfGraph = () =>
    new Set(
      loaded.nodes
        .flatMap((found) => [found.url, found.fallback_url])
        .flatMap((url) => (typeof url === 'string' ? [new URL(url).hostname] : [])),
    );
  const load = async (next: PathGraph) => {
    loaded = next;
    await (await adapters()).graph.loadGraph(next, directions);
  };
  await load(graph);

  // Makes one part of our own storage fail, for HOST_B only where it is asked per host.
  const storage: { fail?: 'allowedHosts' | 'robots' | 'reserve' } = {};
  const broken = (part: string, host: string = HOST_B) => {
    if (storage.fail === part && host === HOST_B) throw new Error(`storage down: ${part}`);
  };
  // Runs after a check has its answer and before the job gets it.
  const hooks: { checked?: () => Promise<void>; beforeRecord?: () => Promise<void> } = {};
  // What the job asked the checker in the last run.
  const calls: { pointers: SourcePointer[]; links: string[] } = { pointers: [], links: [] };

  const openChecker = (): LinkCheckerPort => {
    const checker = createLinkChecker({
      transport: fakes.transport,
      clock: fakes.clock,
      hosts: {
        robots: async (host) => (broken('robots', host), fakes.hosts.robots(host)),
        saveRobots: (host, body, expiresAt) => fakes.hosts.saveRobots(host, body, expiresAt),
        reserve: async (host, now, intervalMs, latest) => (
          broken('reserve', host),
          fakes.hosts.reserve(host, now, intervalMs, latest)
        ),
      },
      allowedHosts: async () => (broken('allowedHosts'), hostsOfGraph()),
      config: loadConfig({}),
    });
    const after = async <T>(answer: T): Promise<T> => {
      const hook = hooks.checked;
      hooks.checked = undefined;
      await hook?.();
      return answer;
    };
    return {
      check: async (pointer) => {
        calls.pointers.push(pointer);
        return after(await checker.check(pointer));
      },
      checkLink: async (url) => {
        calls.links.push(url);
        return after(await checker.checkLink(url));
      },
    };
  };

  // One run of the job, at the current fake time.
  const run = async (): Promise<WatchResult> => {
    calls.pointers = [];
    calls.links = [];
    const { graph: port, observations, store } = await adapters();
    const deps = {
      graph: port,
      store,
      observations: {
        ...observations,
        list: () => observations.list(),
        lift: (lifted: Parameters<ObservationsPort['lift']>[0]) => observations.lift(lifted),
        record: async (observation: Parameters<ObservationsPort['record']>[0]) => {
          const hook = hooks.beforeRecord;
          hooks.beforeRecord = undefined;
          await hook?.();
          return observations.record(observation);
        },
      },
      openChecker,
      clock: fakes.clock,
    };
    const job: () => Promise<WatchResult> = createWatchLinks(deps);
    return fakes.run(job());
  };

  return {
    ...fakes,
    routes,
    storage,
    hooks,
    calls,
    load,
    run,
    // The adapters of one process: new ones with a database, the same ones in memory.
    adapters: () => adapters(),
    // A run `hours` after the end of the previous one.
    after: (hours: number) => {
      fakes.advance(hours * HOUR);
      return run();
    },
    day: () => {
      fakes.advance(24 * HOUR);
      return run();
    },
    observed: async () => (await adapters()).observations.list(),
    statusOf: async (id: string) => (await (await adapters()).graph.statusOf(id))?.effective,
    nodeOf: async (id: string) => (await adapters()).graph.getNode(id),
  };
}
