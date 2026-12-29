// Smoke run of the graph's official sources: each distinct boe: pointer and the first page of each
// HTML host, read one after another through the app's fetcher and readers. No database.
// Prints one line per source and exits 1 when an article fails or fewer than five are read.
// Run: make smoke.
import { fileURLToPath } from 'node:url';
import { type GraphModel, loadGraph } from '@ventanilla/graph-schema';
import { createMemoryHostAccess } from '../src/adapters/memory/host-access.ts';
import { createFetcher, type Transport } from '../src/adapters/sources/fetch-source.ts';
import { createSourceReader } from '../src/adapters/sources/reader.ts';
import { transport } from '../src/adapters/sources/transport.ts';
import { systemClock } from '../src/adapters/system-clock.ts';
import { type Config, loadConfig } from '../src/config.ts';
import type { ClockPort } from '../src/ports/clock.ts';
import type { SourceError, SourcePointer, SourceText } from '../src/ports/source-reader.ts';

const GRAPH_DIR = fileURLToPath(new URL('../../../graph', import.meta.url));
const ARTICLES_NEEDED = 5;

export interface SmokeDeps {
  graph: GraphModel;
  transport: Transport;
  clock: ClockPort;
  config: Config;
}

// Page requests of the read in progress. Latency runs from each request to the end of its body.
interface Timing {
  requests: number;
  ms: number;
}

const hostOf = (url: unknown): string | undefined =>
  typeof url === 'string' ? URL.parse(url)?.hostname : undefined;

// Each distinct boe: pointer, and the first non-boe pointer of each host.
function sourcesOf(graph: GraphModel): { articles: SourcePointer[]; pages: SourcePointer[] } {
  const articles = new Map<string, SourcePointer>();
  const pages = new Map<string, SourcePointer>();
  for (const { url, locator } of graph.nodes) {
    if (typeof url !== 'string' || typeof locator !== 'string') continue;
    if (locator.startsWith('boe:')) {
      articles.set(`${url} ${locator}`, { url, locator });
      continue;
    }
    const host = hostOf(url);
    if (host !== undefined && !pages.has(host)) pages.set(host, { url, locator });
  }
  return { articles: [...articles.values()], pages: [...pages.values()] };
}

// Same semantics as sourceHosts in the database: the hosts of url and fallback_url.
function allowedHostsOf(graph: GraphModel): Set<string> {
  const hosts = graph.nodes
    .flatMap(({ url, fallback_url }) => [url, fallback_url])
    .map(hostOf)
    .filter((host): host is string => host !== undefined);
  return new Set(hosts);
}

// Measures the page requests; robots.txt is not timed.
function timed(inner: Transport, clock: ClockPort, timing: Timing): Transport {
  return async (url, options) => {
    if (new URL(url).pathname === '/robots.txt') return inner(url, options);
    timing.requests++;
    const started = clock.now().getTime();
    let stopped = false;
    const stop = () => {
      if (!stopped) timing.ms += clock.now().getTime() - started;
      stopped = true;
    };
    const response = await inner(url, options).catch((error: unknown) => {
      stop();
      throw error;
    });
    const { body } = response;
    return {
      ...response,
      body: {
        [Symbol.asyncIterator]: () => {
          const iterator = body[Symbol.asyncIterator]();
          return {
            async next() {
              try {
                const step = await iterator.next();
                if (step.done) stop();
                return step;
              } catch (error) {
                stop();
                throw error;
              }
            },
            async return() {
              stop();
              return iterator.return?.() ?? { done: true, value: undefined };
            },
          };
        },
      },
    };
  };
}

// One line: the source, its result, the latency of its page requests, then its size or detail.
function lineOf(
  { url, locator }: SourcePointer,
  result: SourceText | SourceError,
  latency: string,
): string {
  const source = `${url} ${locator}`;
  return result.ok
    ? `${source} | ok | ${latency} | ${result.text.length} chars`
    : `${source} | ${result.code} | ${latency} | ${result.detail}`;
}

export async function runSmoke(deps: SmokeDeps): Promise<{ exitCode: number; stdout: string }> {
  const { graph, clock, config } = deps;
  const { articles, pages } = sourcesOf(graph);
  const allowed = allowedHostsOf(graph);
  const timing: Timing = { requests: 0, ms: 0 };
  const fetchSource = createFetcher({
    transport: timed(deps.transport, clock, timing),
    clock,
    hosts: createMemoryHostAccess(),
    allowedHosts: async () => allowed,
    config,
  });
  const reader = createSourceReader({ fetchSource, clock }).openReader(async () => true);

  const lines: string[] = [];
  const read = async (pointer: SourcePointer) => {
    timing.requests = 0;
    timing.ms = 0;
    const result = await reader.read(pointer);
    const latency = timing.requests === 0 ? '-' : `${timing.ms} ms`;
    lines.push(lineOf(pointer, result, latency));
    return result;
  };

  let articlesRead = 0;
  let articleFailed = false;
  for (const pointer of articles) {
    const result = await read(pointer);
    if (result.ok) articlesRead++;
    else if (result.code !== 'blocked_by_robots') articleFailed = true;
  }
  for (const pointer of pages) await read(pointer);

  const exitCode = articleFailed || articlesRead < ARTICLES_NEEDED ? 1 : 0;
  return { exitCode, stdout: lines.map((line) => `${line}\n`).join('') };
}

if (import.meta.main) {
  const loaded = await loadGraph(GRAPH_DIR);
  if (!loaded.ok) {
    process.stderr.write(loaded.errors.map(({ file, line, message }) => `${file}:${line} ${message}\n`).join(''));
    process.exitCode = 1;
  } else {
    const result = await runSmoke({
      graph: loaded.model,
      transport,
      clock: systemClock,
      config: loadConfig(process.env),
    });
    process.stdout.write(result.stdout);
    process.exitCode = result.exitCode;
  }
}
