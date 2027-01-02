// The `ventanilla` command line. Every command returns its output text or throws an error whose
// message is what the user reads.
import { lookup } from 'node:dns/promises';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { loadGraph, parseVocabulary } from '@ventanilla/graph-schema';
import type { PathGraph } from '@ventanilla/path';
import { parse } from 'yaml';
import { createMemoryHostAccess } from './adapters/memory/host-access.ts';
import { createGithubIssueNotifier, type GithubHttp } from './adapters/notifier/github-issue.ts';
import { readManualChecks } from './adapters/notifier/manual-checks.ts';
import { createNotifier } from './adapters/notifier/notifier.ts';
import { auditDatabase } from './adapters/postgres/audit.ts';
import type { Db } from './adapters/postgres/db.ts';
import { createPostgresGraph, sourceHosts } from './adapters/postgres/graph.ts';
import { createPostgresHostAccess } from './adapters/postgres/host-access.ts';
import { withJobLock, type Job } from './adapters/postgres/job-lock.ts';
import { migrate } from './adapters/postgres/migrate.ts';
import { createPostgresNoticeStore } from './adapters/postgres/notice-store.ts';
import { createPostgresObservations } from './adapters/postgres/observations.ts';
import { SCHEMA_POLICY } from './adapters/postgres/schema-policy.ts';
import { createPostgresSearch } from './adapters/postgres/search.ts';
import { createPostgresSourceCache, purgeExpired } from './adapters/postgres/source-cache.ts';
import { connectWhenReady } from './adapters/postgres/wait.ts';
import { endRun, lastRuns, recentErrors, startRun } from './adapters/postgres/watch-runs.ts';
import { createPostgresWatchStore } from './adapters/postgres/watch-store.ts';
import { againstUrl, loopbackBase, type Lookup } from './adapters/sources/against.ts';
import { createBoeChanges, parseSummary } from './adapters/sources/boe-changes.ts';
import { createFetcher, type Transport } from './adapters/sources/fetch-source.ts';
import { createLinkChecker } from './adapters/sources/link-checker.ts';
import { createSourceReader } from './adapters/sources/reader.ts';
import type { Directions } from './app/observations.ts';
import { createReadSource } from './app/read-source.ts';
import { pendingLines } from './app/summary-text.ts';
import { watchDaily } from './app/watch-daily.ts';
import { createWatchBoe, isoDay } from './app/watch-boe.ts';
import { createWatchLinks } from './app/watch-links.ts';
import { watchStatusText } from './app/watch-status.ts';
import { createWatchSummary } from './app/watch-summary.ts';
import { loadConfig, loadWatchConfig } from './config.ts';
import { startServer } from './http/server.ts';
import type { ClockPort } from './ports/clock.ts';
import type { CheckLinkResult, CheckResult, LinkCheckerPort } from './ports/link-checker.ts';
import type { NotifierPort } from './ports/notifier.ts';

export interface Connection {
  db: Db;
  close(): Promise<void>;
}

export interface CliDeps {
  env: Record<string, string | undefined>;
  clock: ClockPort;
  connect: (url: string) => Promise<Connection>;
  transport: Transport;
  // Resolves the name of `--against`.
  lookup?: Lookup;
  // Reaches the API of GitHub. Only the entry point gives the real one.
  github?: GithubHttp;
  // What only `watch daily` and `serve` need from their process: they print while they run and
  // they are stopped.
  service?: {
    print(output: { stdout: string; stderr: string }): void;
    stopSignal(): AbortSignal;
  };
}

export interface CliResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

// A command returns its output text, or its own exit code with the text it printed.
interface CommandOutput {
  exitCode: number;
  stdout: string;
  stderr?: string;
}
type Command = (args: string[], deps: CliDeps) => Promise<string | CommandOutput>;

const DEFAULT_GRAPH = fileURLToPath(new URL('../../../graph', import.meta.url));
const MANUAL_CHECKS = fileURLToPath(new URL('../../../docs/sources/manual-checks.yaml', import.meta.url));
const USAGE =
  'Usage: pnpm ventanilla graph load [--graph <dir>] | pnpm ventanilla read-source <node_id> | pnpm ventanilla db:audit | pnpm ventanilla check-pointers --base <dir> --head <dir> | pnpm ventanilla watch links [--against <base URL> [--as-of <ISO time>]] | pnpm ventanilla watch boe [--date <YYYY-MM-DD> | --summary <file>] | pnpm ventanilla watch daily | pnpm ventanilla watch status | pnpm ventanilla serve';
// The wait before the second reading of an unavailable pointer, for the whole run.
const RETRY_MS = 30_000;
const WARNINGS = ['blocked', 'not_checked'];

// The server a URL names, without the user and the password.
function serverName(url: string): string {
  const { hostname, port, pathname } = new URL(url);
  return `host ${hostname}, port ${port || 5432}, database ${decodeURIComponent(pathname.slice(1))}`;
}

async function openDatabase({ env, clock, connect }: CliDeps): Promise<Connection> {
  const url = loadConfig(env).databaseUrl;
  try {
    return await connectWhenReady(connect, clock, url);
  } catch (error) {
    // An error for several addresses has a code and an empty message.
    const { message, code } = error as { message?: string; code?: string };
    throw new Error(`cannot connect to PostgreSQL at ${serverName(url)}: ${message || code}`, { cause: error });
  }
}

// Connects, migrates and deletes the expired rows, then runs `work` with the number of cache
// entries deleted; always closes.
async function withDatabase<T>(deps: CliDeps, work: (db: Db, purged: number) => Promise<T>): Promise<T> {
  const { db, close } = await openDatabase(deps);
  try {
    await migrate(db);
    const purged = await purgeExpired(db, deps.clock.now());
    return await work(db, purged);
  } finally {
    await close();
  }
}

// What a watch job printed, and why its notice failed, if it did.
interface JobOutput {
  exitCode: number;
  stdout: string;
  error?: unknown;
}

// `withDatabase` for a watch job, which runs in one process at a time. The run is recorded with the
// time of `deps.clock`; a refused one is not.
function withJob(deps: CliDeps, job: Job, work: (db: Db) => Promise<JobOutput>): Promise<CommandOutput> {
  return withDatabase(deps, (db) =>
    withJobLock(db, job, async () => {
      const id = await startRun(db, job, deps.clock.now());
      const end = (failed: boolean, noticeFailed: boolean) =>
        endRun(db, id, { at: deps.clock.now(), failed, noticeFailed });
      let output: JobOutput;
      try {
        output = await work(db);
      } catch (thrown) {
        // The database may be what failed: the first error is the one to tell.
        await end(true, false).catch(() => {});
        throw thrown;
      }
      const { exitCode, stdout, error } = output;
      // Output and exit code are the job's: a failed closing update is dropped, the run shows as not finished.
      await end(exitCode !== 0, error !== undefined).catch(() => {});
      return { exitCode, stdout, stderr: notSent(error) };
    }),
  );
}

async function readGraph(dir: string): Promise<{ graph: PathGraph; directions: Directions }> {
  const isDirectory = await stat(dir).then(
    (info) => info.isDirectory(),
    (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false;
      throw error;
    },
  );
  if (!isDirectory) throw new Error(`${dir}: no such directory`);
  const invalid = `${dir} is not a valid graph; run pnpm graph validate ${dir} to see the errors`;
  const loaded = await loadGraph(dir);
  if (!loaded.ok) throw new Error(invalid);
  const vocabulary = parseVocabulary(await readFile(join(dir, 'vocabulary.yaml'), 'utf8'));
  if (!vocabulary.ok) throw new Error(invalid);
  const { graph_version, relation_types } = vocabulary.registry;
  return {
    graph: { ...loaded.model, graph_version },
    directions: Object.fromEntries(relation_types.map((r) => [r.name, r.propagation])),
  };
}

function graphDirectory(args: string[]): string {
  try {
    const { values } = parseArgs({ args, options: { graph: { type: 'string' } } });
    return values.graph ?? DEFAULT_GRAPH;
  } catch {
    throw new Error(USAGE);
  }
}

const graphLoad: Command = async (args, deps) => {
  const { graph, directions } = await readGraph(graphDirectory(args));
  await withDatabase(deps, (db) => createPostgresGraph(db).loadGraph(graph, directions));
  const { graph_version, nodes, edges, variables } = graph;
  return `Loaded graph ${graph_version}: ${nodes.length} nodes, ${edges.length} edges, ${variables.length} variables\n`;
};

const readSourceCommand: Command = async (args, deps) => {
  const [nodeId, ...rest] = args;
  if (nodeId === undefined || rest.length > 0) throw new Error(USAGE);
  const { env, clock, transport } = deps;
  const config = loadConfig(env);
  return withDatabase(deps, async (db) => {
    const fetchSource = createFetcher({
      transport,
      clock,
      hosts: createPostgresHostAccess(db),
      allowedHosts: () => sourceHosts(db),
      config,
    });
    const readSource = createReadSource({
      graph: createPostgresGraph(db),
      cache: createPostgresSourceCache(db),
      openReader: createSourceReader({ fetchSource, clock }).openReader,
      clock,
      ttlSeconds: config.sourceCacheTtlSeconds,
    });

    const start = clock.now().getTime();
    const result = await readSource(nodeId);
    const elapsed = clock.now().getTime() - start;
    if (!result) {
      throw new Error(`Unknown node: ${nodeId}. Load the graph with pnpm ventanilla graph load`);
    }
    const { node, source } = result;
    if (!source.ok) throw new Error(`source_${source.code}: ${node.url}: ${source.detail}`);
    return [
      node.title,
      source.url,
      `last_verified: ${node.last_verified ?? 'never'} · status: ${node.status}`,
      `cache: ${source.from_cache ? 'hit' : 'miss'} (${elapsed} ms)`,
      '',
      source.text,
      '',
    ].join('\n');
  });
};

// The schema of the database against the policy and the vocabulary; prints the tables and the cache.
const dbAudit: Command = async (args, deps) => {
  if (args.length > 0) throw new Error(USAGE);
  const vocabulary = parseVocabulary(await readFile(join(DEFAULT_GRAPH, 'vocabulary.yaml'), 'utf8'));
  if (!vocabulary.ok) throw new Error(`${DEFAULT_GRAPH}: no valid vocabulary`);
  return withDatabase(deps, async (db, purged) => {
    const { tables, findings } = await auditDatabase(db, vocabulary.registry);
    if (findings.length > 0) {
      throw new Error(findings.map(({ column, problem }) => `${column} ${problem}`).join('; '));
    }
    const lines = [...tables]
      .sort((a, b) => (a.name < b.name ? -1 : 1))
      .map(({ name, rows }) => {
        const classes = Object.hasOwn(SCHEMA_POLICY, name)
          ? [...new Set(Object.values(SCHEMA_POLICY[name]!.columns))].sort()
          : [];
        return `${name} ${rows} rows: ${classes.join(', ') || 'no class'}`;
      });
    const alive = tables.find(({ name }) => name === 'source_cache')?.rows ?? 0;
    lines.push(`cache: ${alive} entries alive, ${purged} deleted`, 'OK');
    return `${lines.join('\n')}\n`;
  });
};

interface Pointer {
  id: string;
  file: string;
  url: string;
  // Undefined for a fallback_url, which is checked with no zone.
  locator?: string;
}

// The folder of each node of a graph directory, by node id: the files are read for this only.
async function nodeFiles(dir: string, prefix = ''): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  for (const entry of await readdir(join(dir, prefix), { withFileTypes: true })) {
    const path = `${prefix}${entry.name}`;
    if (entry.isDirectory()) {
      for (const [id, file] of await nodeFiles(dir, `${path}/`)) files.set(id, file);
    } else if (/\.ya?ml$/.test(entry.name) && path !== 'vocabulary.yaml') {
      const { nodes = [] } = (parse(await readFile(join(dir, path), 'utf8')) ?? {}) as {
        nodes?: { id: string }[];
      };
      for (const { id } of nodes) files.set(id, path);
    }
  }
  return files;
}

// The pointers that are new or changed against the base, by node id: (url, locator) is one pointer
// and fallback_url another. A node that the base does not have is new.
function changedPointers(
  base: PathGraph['nodes'],
  head: PathGraph['nodes'],
  files: Map<string, string>,
): Pointer[] {
  const before = new Map(base.map((node) => [node.id, node]));
  return head.flatMap((node) => {
    const old = before.get(node.id);
    const file = files.get(node.id) ?? '';
    const pointers: Pointer[] = [];
    if (
      typeof node.url === 'string' &&
      typeof node.locator === 'string' &&
      (!old || old.url !== node.url || old.locator !== node.locator)
    ) {
      pointers.push({ id: node.id, file, url: node.url, locator: node.locator });
    }
    if (
      typeof node.fallback_url === 'string' &&
      (!old || old.fallback_url !== node.fallback_url)
    ) {
      pointers.push({ id: node.id, file, url: node.fallback_url });
    }
    return pointers;
  });
}

const checkPointers: Command = async (args, deps) => {
  let values: { base?: string; head?: string };
  try {
    ({ values } = parseArgs({
      args,
      options: { base: { type: 'string' }, head: { type: 'string' } },
    }));
  } catch {
    throw new Error(USAGE);
  }
  if (!values.base || !values.head) throw new Error(USAGE);
  const before = await readGraph(values.base);
  const after = await readGraph(values.head);
  const pointers = changedPointers(before.graph.nodes, after.graph.nodes, await nodeFiles(values.head));
  if (pointers.length === 0) return 'No new pointers\n';

  const { clock, transport } = deps;
  const hosts = createMemoryHostAccess();
  // The hosts the head graph declares: a temporary redirect may lead only to these.
  const declared = new Set(
    after.graph.nodes
      .flatMap(({ url, fallback_url }) => [url, fallback_url])
      .flatMap((value) => {
        const host = typeof value === 'string' ? URL.parse(value)?.hostname : undefined;
        return host ? [host] : [];
      }),
  );
  // A checker caches each page of its run, so the second reading needs a new one.
  const checkerFor = (): LinkCheckerPort =>
    createLinkChecker({
      transport,
      clock,
      hosts,
      allowedHosts: async () => declared,
      config: loadConfig(deps.env),
    });
  const read = (
    checker: LinkCheckerPort,
    { url, locator }: Pointer,
  ): Promise<CheckResult | CheckLinkResult> =>
    locator === undefined ? checker.checkLink(url) : checker.check({ url, locator });

  const readings: { pointer: Pointer; result: CheckResult | CheckLinkResult }[] = [];
  const checker = checkerFor();
  for (const pointer of pointers) readings.push({ pointer, result: await read(checker, pointer) });

  const again = readings.filter(({ result }) => result.outcome === 'unavailable');
  if (again.length > 0) {
    await clock.sleep(RETRY_MS);
    const retry = checkerFor();
    for (const reading of again) reading.result = await read(retry, reading.pointer);
  }

  const lines = readings.flatMap(({ pointer: { id, file, url }, result }) => {
    if (result.outcome === 'ok') return [];
    const cause = 'to' in result ? `${result.outcome} to ${result.to}` : result.outcome;
    const level = WARNINGS.includes(result.outcome) ? 'WARN' : 'FAIL';
    return [`${level} ${file} ${id} ${url} ${cause}`];
  });
  return {
    exitCode: lines.some((line) => line.startsWith('FAIL')) ? 1 : 0,
    stdout: lines.map((line) => `${line}\n`).join(''),
  };
};

// The time of `--as-of`: a date, a time, and Z or an offset.
function isoTime(value: string): number {
  const day = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.exec(value)?.[1];
  // Date.parse takes 30 February for 2 March.
  const midnight = Date.parse(`${day}T00:00:00Z`);
  const time = Date.parse(value);
  if (Number.isNaN(time + midnight) || new Date(midnight).toISOString().slice(0, 10) !== day) {
    throw new Error('--as-of must be an ISO time with a date, a time and Z or an offset');
  }
  return time;
}

// The clock of a run that starts at `start` and runs on.
function startingAt(clock: ClockPort, start: number): ClockPort {
  const offset = start - clock.now().getTime();
  return {
    now: () => new Date(clock.now().getTime() + offset),
    sleep: (ms, signal) => clock.sleep(ms, signal),
  };
}

// The notifier of a watch job and what it wrote. Building it refuses a report directory inside the
// clone and a bad issue channel, so it is built before anything is read. A trial run opens no issue.
function watchNotifier({ env, clock, github }: CliDeps, trial = false) {
  let text = '';
  const { reportDir, github: channel } = loadWatchConfig(env);
  const files = createNotifier({
    reportDir,
    write: (written) => {
      text += `${written}\n`;
    },
  });
  if (channel && !github) {
    throw new Error('WATCH_GITHUB_TOKEN is set and this process has no way to reach GitHub');
  }
  const issue =
    channel && !trial ? createGithubIssueNotifier({ ...channel, clock, http: github!, reportDir }) : undefined;
  const notifier: NotifierPort = {
    async notify(summary) {
      // The issue comes last: the reports are written even when it fails.
      await files.notify(summary);
      await issue?.notify(summary);
    },
  };
  return { notifier, written: () => text };
}

// The standard error line of a notice that failed; empty when none did.
function notSent(error: unknown): string {
  if (error === undefined) return '';
  const reason = error instanceof Error ? error.message : String(error);
  return `The notice was not sent, the next run will send it: ${reason.replace(/\n/g, ' ')}\n`;
}

const watchLinks: Command = async (args, deps) => {
  let values: { against?: string; 'as-of'?: string };
  try {
    ({ values } = parseArgs({
      args,
      options: { against: { type: 'string' }, 'as-of': { type: 'string' } },
    }));
  } catch {
    throw new Error(USAGE);
  }
  const { against, 'as-of': asOf } = values;
  let { clock, transport } = deps;
  if (against !== undefined) {
    const base = await loopbackBase(
      against,
      deps.lookup ?? ((hostname) => lookup(hostname, { all: true })),
    );
    transport = (url, options) => deps.transport(againstUrl(base, url), options);
  }
  if (asOf !== undefined) {
    if (against === undefined) throw new Error('--as-of needs --against');
    clock = startingAt(clock, isoTime(asOf));
  }
  const { notifier, written } = watchNotifier(deps, against !== undefined);
  const config = loadConfig(deps.env);

  return withJob({ ...deps, clock }, 'watch links', async (db) => {
    const graph = createPostgresGraph(db);
    const store = createPostgresWatchStore(db);
    const observations = createPostgresObservations(db);
    const read = new Map<string, number>();
    const count = <T extends { outcome: string }>(result: T): T => {
      read.set(result.outcome, (read.get(result.outcome) ?? 0) + 1);
      return result;
    };
    const openChecker = (): LinkCheckerPort => {
      const checker = createLinkChecker({
        transport,
        clock,
        hosts: createPostgresHostAccess(db),
        allowedHosts: () => sourceHosts(db),
        config,
      });
      return {
        check: async (pointer) => count(await checker.check(pointer)),
        checkLink: async (url) => count(await checker.checkLink(url)),
      };
    };
    const summarize = createWatchSummary({
      graph,
      observations,
      store,
      notices: createPostgresNoticeStore(db),
      notifier,
      manualChecks: () => readManualChecks(MANUAL_CHECKS),
    });

    const started_at = clock.now();
    const watch = await createWatchLinks({ graph, store, observations, openChecker, clock })();
    const run = { job: 'link', started_at, ended_at: clock.now(), watch };
    const { error } = await summarize(run);

    const outcomes = [...read].map(([outcome, times]) => `${outcome} ${times}`).join(', ');
    // A written summary has its pending readings already.
    const summary = written();
    const lines = [`Readings: ${outcomes || 'none'}`, ...(summary ? [] : pendingLines(watch.pending))];
    return { exitCode: 0, stdout: `${summary}${lines.join('\n')}\n`, error };
  });
};

// The summary of `--summary`; the error names the file.
async function readSummary(file: string) {
  const xml = await readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => {
    throw new Error(`${file}: cannot be read (${error.code})`, { cause: error });
  });
  const summary = parseSummary(xml);
  if (!summary) throw new Error(`${file}: not a BOE summary`);
  return summary;
}

const watchBoe: Command = async (args, deps) => {
  let values: { date?: string; summary?: string };
  try {
    ({ values } = parseArgs({
      args,
      options: { date: { type: 'string' }, summary: { type: 'string' } },
    }));
  } catch {
    throw new Error(USAGE);
  }
  const { date, summary: file } = values;
  if (date !== undefined && file !== undefined) {
    throw new Error('watch boe takes --date or --summary, not both');
  }
  if (date !== undefined && !(/^\d{4}-\d{2}-\d{2}$/.test(date) && isoDay(date.replaceAll('-', '')))) {
    throw new Error('--date must be a day that exists, as YYYY-MM-DD');
  }
  const { notifier, written } = watchNotifier(deps, file !== undefined);
  const summary = file === undefined ? undefined : await readSummary(file);
  const config = loadConfig(deps.env);
  const { clock, transport } = deps;

  return withJob(deps, 'watch boe', async (db) => {
    const fetchSource = createFetcher({
      transport,
      clock,
      hosts: createPostgresHostAccess(db),
      allowedHosts: () => sourceHosts(db),
      config,
    });
    const watch = createWatchBoe({
      changes: createBoeChanges({ fetchSource }),
      graph: createPostgresGraph(db),
      store: createPostgresWatchStore(db),
      observations: createPostgresObservations(db),
      notices: createPostgresNoticeStore(db),
      notifier,
      manualChecks: () => readManualChecks(MANUAL_CHECKS),
      clock,
    });
    const { text, failed, error } = await watch({ date, summary });
    return { exitCode: failed ? 1 : 0, stdout: `${written()}${text}`, error };
  });
};

// The aggregates of the watch, from the database only. It takes no job lock, so it answers while a
// job runs.
const watchStatus: Command = async (args, deps) => {
  if (args.length > 0) throw new Error(USAGE);
  const listed = (await readManualChecks(MANUAL_CHECKS)).length;
  return withDatabase(deps, async (db) => {
    const graph = createPostgresGraph(db);
    const { nodes, links } = await createPostgresWatchStore(db).read();
    const statuses = [];
    for (const { id } of nodes) {
      const status = await graph.statusOf(id);
      // A load may have removed the node since the nodes were read.
      if (status) statuses.push(status);
    }
    const runs = await lastRuns(db);
    const errors = await recentErrors(db, deps.clock.now());
    return watchStatusText({ runs, errors, nodes, links, statuses, listed });
  });
};

// Runs the two watch jobs once a day until it is stopped. Each run is the command by hand.
const watchDailyCommand: Command = async (args, deps) => {
  if (args.length > 0) throw new Error(USAGE);
  // A bad value is refused now, with no connection, and not once a day.
  loadConfig(deps.env);
  watchNotifier(deps);
  const { dailyAt } = loadWatchConfig(deps.env);
  const { print, stopSignal } = deps.service!;
  await watchDaily({
    jobs: ['watch links', 'watch boe'].map((name) => ({ name, run: () => runCli(name.split(' '), deps) })),
    clock: deps.clock,
    at: dailyAt,
    print,
    signal: stopSignal(),
  });
  return '';
};

// The HTTP API, until it is stopped.
const serve: Command = async (args, deps) => {
  if (args.length > 0) throw new Error(USAGE);
  // A bad value is refused now, with no connection.
  const { apiHost: host, apiPort: port } = loadConfig(deps.env);
  const { print, stopSignal } = deps.service!;
  await withDatabase(deps, async (db) => {
    const { done } = await startServer({
      host,
      port,
      graph: createPostgresGraph(db),
      search: createPostgresSearch(db),
      checkDatabase: () => db.query('select 1'),
      clock: deps.clock,
      signal: stopSignal(),
    }).catch((error: NodeJS.ErrnoException) => {
      throw new Error(`cannot listen on API_HOST and API_PORT: ${error.code}`, { cause: error });
    });
    print({ stdout: `Listening on http://${host}:${port}\n`, stderr: '' });
    await done;
  });
  return '';
};

// A name is one word or two.
const COMMANDS = new Map<string, Command>([
  ['graph load', graphLoad],
  ['read-source', readSourceCommand],
  ['db:audit', dbAudit],
  ['check-pointers', checkPointers],
  ['watch links', watchLinks],
  ['watch boe', watchBoe],
  ['watch daily', watchDailyCommand],
  ['watch status', watchStatus],
  ['serve', serve],
]);

export async function runCli(argv: string[], deps: CliDeps): Promise<CliResult> {
  try {
    const words = [2, 1].find((count) => COMMANDS.has(argv.slice(0, count).join(' '))) ?? 0;
    const command = COMMANDS.get(argv.slice(0, words).join(' '));
    if (!command) throw new Error(USAGE);
    const output = await command(argv.slice(words), deps);
    return typeof output === 'string'
      ? { exitCode: 0, stdout: output, stderr: '' }
      : { stderr: '', ...output };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { exitCode: 1, stdout: '', stderr: `${message.replace(/\n/g, ' ')}\n` };
  }
}
