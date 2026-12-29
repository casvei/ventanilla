// The `ventanilla` command line. Every command returns its output text or throws an error whose
// message is what the user reads.
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { loadGraph, parseVocabulary } from '@ventanilla/graph-schema';
import type { PathGraph } from '@ventanilla/path';
import { auditDatabase } from './adapters/postgres/audit.ts';
import type { Db } from './adapters/postgres/db.ts';
import { createPostgresGraph, sourceHosts } from './adapters/postgres/graph.ts';
import { createPostgresHostAccess } from './adapters/postgres/host-access.ts';
import { migrate } from './adapters/postgres/migrate.ts';
import { SCHEMA_POLICY } from './adapters/postgres/schema-policy.ts';
import { createPostgresSourceCache, purgeExpired } from './adapters/postgres/source-cache.ts';
import { connectWhenReady } from './adapters/postgres/wait.ts';
import { createFetcher, type Transport } from './adapters/sources/fetch-source.ts';
import { createSourceReader } from './adapters/sources/reader.ts';
import type { Directions } from './app/observations.ts';
import { createReadSource } from './app/read-source.ts';
import { loadConfig } from './config.ts';
import type { ClockPort } from './ports/clock.ts';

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

type Command = (args: string[], deps: CliDeps) => Promise<string>;

const DEFAULT_GRAPH = fileURLToPath(new URL('../../../graph', import.meta.url));
const USAGE =
  'Usage: pnpm ventanilla graph load [--graph <dir>] | pnpm ventanilla read-source <node_id> | pnpm ventanilla db:audit';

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

// A name is one word or two.
const COMMANDS = new Map<string, Command>([
  ['graph load', graphLoad],
  ['read-source', readSourceCommand],
  ['db:audit', dbAudit],
]);

export async function runCli(argv: string[], deps: CliDeps): Promise<CliResult> {
  try {
    const words = [2, 1].find((count) => COMMANDS.has(argv.slice(0, count).join(' '))) ?? 0;
    const command = COMMANDS.get(argv.slice(0, words).join(' '));
    if (!command) throw new Error(USAGE);
    return { exitCode: 0, stdout: await command(argv.slice(words), deps), stderr: '' };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { exitCode: 1, stdout: '', stderr: `${message.replace(/\n/g, ' ')}\n` };
  }
}
