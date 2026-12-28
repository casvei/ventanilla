// The `ventanilla` command line. Every command returns its output text or throws an error whose
// message is what the user reads.
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { loadGraph, parseVocabulary } from '@ventanilla/graph-schema';
import type { PathGraph } from '@ventanilla/path';
import type { Db } from './adapters/postgres/db.ts';
import { createPostgresGraph } from './adapters/postgres/graph.ts';
import { migrate } from './adapters/postgres/migrate.ts';
import { connectWhenReady } from './adapters/postgres/wait.ts';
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
}

export interface CliResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

type Command = (args: string[], deps: CliDeps) => Promise<string>;

const DEFAULT_GRAPH = fileURLToPath(new URL('../../../graph', import.meta.url));
const USAGE = 'Usage: pnpm ventanilla graph load [--graph <dir>]';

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

async function readGraph(dir: string): Promise<PathGraph> {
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
  return { ...loaded.model, graph_version: vocabulary.registry.graph_version };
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
  const graph = await readGraph(graphDirectory(args));
  const { db, close } = await openDatabase(deps);
  try {
    await migrate(db);
    await createPostgresGraph(db).loadGraph(graph);
  } finally {
    await close();
  }
  const { graph_version, nodes, edges, variables } = graph;
  return `Loaded graph ${graph_version}: ${nodes.length} nodes, ${edges.length} edges, ${variables.length} variables\n`;
};

const COMMANDS = new Map<string, Command>([['graph load', graphLoad]]);

export async function runCli(argv: string[], deps: CliDeps): Promise<CliResult> {
  try {
    const command = COMMANDS.get(argv.slice(0, 2).join(' '));
    if (!command) throw new Error(USAGE);
    return { exitCode: 0, stdout: await command(argv.slice(2), deps), stderr: '' };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { exitCode: 1, stdout: '', stderr: `${message.replace(/\n/g, ' ')}\n` };
  }
}
