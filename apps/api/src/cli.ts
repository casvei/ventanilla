// The `ventanilla` command line. Every command returns its output text or throws an error whose
// message is what the user reads.
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { loadGraph, parseVocabulary } from '@ventanilla/graph-schema';
import type { PathGraph } from '@ventanilla/path';
import { parse } from 'yaml';
import { createMemoryHostAccess } from './adapters/memory/host-access.ts';
import { auditDatabase } from './adapters/postgres/audit.ts';
import type { Db } from './adapters/postgres/db.ts';
import { createPostgresGraph, sourceHosts } from './adapters/postgres/graph.ts';
import { createPostgresHostAccess } from './adapters/postgres/host-access.ts';
import { migrate } from './adapters/postgres/migrate.ts';
import { SCHEMA_POLICY } from './adapters/postgres/schema-policy.ts';
import { createPostgresSourceCache, purgeExpired } from './adapters/postgres/source-cache.ts';
import { connectWhenReady } from './adapters/postgres/wait.ts';
import { createFetcher, type Transport } from './adapters/sources/fetch-source.ts';
import { createLinkChecker } from './adapters/sources/link-checker.ts';
import { createSourceReader } from './adapters/sources/reader.ts';
import type { Directions } from './app/observations.ts';
import { createReadSource } from './app/read-source.ts';
import { loadConfig } from './config.ts';
import type { ClockPort } from './ports/clock.ts';
import type { CheckLinkResult, CheckResult, LinkCheckerPort } from './ports/link-checker.ts';

export interface Connection {
  db: Db;
  close(): Promise<void>;
}

export interface CliDeps {
  env: Record<string, string | undefined>;
  clock: ClockPort;
  connect: (url: string) => Promise<Connection>;
  transport: Transport;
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
}
type Command = (args: string[], deps: CliDeps) => Promise<string | CommandOutput>;

const DEFAULT_GRAPH = fileURLToPath(new URL('../../../graph', import.meta.url));
const USAGE =
  'Usage: pnpm ventanilla graph load [--graph <dir>] | pnpm ventanilla read-source <node_id> | pnpm ventanilla db:audit | pnpm ventanilla check-pointers --base <dir> --head <dir>';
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

// A name is one word or two.
const COMMANDS = new Map<string, Command>([
  ['graph load', graphLoad],
  ['read-source', readSourceCommand],
  ['db:audit', dbAudit],
  ['check-pointers', checkPointers],
]);

export async function runCli(argv: string[], deps: CliDeps): Promise<CliResult> {
  try {
    const words = [2, 1].find((count) => COMMANDS.has(argv.slice(0, count).join(' '))) ?? 0;
    const command = COMMANDS.get(argv.slice(0, words).join(' '));
    if (!command) throw new Error(USAGE);
    const output = await command(argv.slice(words), deps);
    return typeof output === 'string'
      ? { exitCode: 0, stdout: output, stderr: '' }
      : { ...output, stderr: '' };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { exitCode: 1, stdout: '', stderr: `${message.replace(/\n/g, ' ')}\n` };
  }
}
