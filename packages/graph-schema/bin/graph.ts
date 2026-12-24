import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { parseVocabulary, validate, type GraphError } from '../src/index.ts';
import { listFiles } from '../src/load.ts';

const USAGE = 'Usage: pnpm graph validate [--json] <dir|file>...';
const VOCABULARY = 'vocabulary.yaml';
const DEFAULT_NAME = 'graph/vocabulary.yaml';
const DEFAULT_URL = new URL('../../../graph/vocabulary.yaml', import.meta.url);

// The node types counted in the OK line, each with its plural noun.
const COUNTED = [
  ['LifeEvent', 'life events'],
  ['Procedure', 'procedures'],
  ['Step', 'steps'],
] as const;

type Outcome = { ok: true; line: string } | { ok: false; errors: GraphError[] };

function parseArgs(argv: string[]): { json: boolean; paths: string[] } | undefined {
  const [subcommand, ...rest] = argv;
  const paths = rest.filter((arg) => arg !== '--json');
  if (subcommand !== 'validate' || paths.length === 0) return undefined;
  if (paths.some((arg) => arg.startsWith('-'))) return undefined;
  return { json: rest.includes('--json'), paths };
}

async function kindOf(path: string): Promise<'dir' | 'file' | 'missing'> {
  try {
    return (await stat(path)).isDirectory() ? 'dir' : 'file';
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === 'ENOENT' || code === 'ENOTDIR') return 'missing';
    throw error;
  }
}

// The text of the directory's own vocabulary, or undefined when it has none.
async function readOwnVocabulary(dir: string): Promise<string | undefined> {
  try {
    return await readFile(join(dir, VOCABULARY), 'utf8');
  } catch (error) {
    if ((error as { code?: string }).code === 'ENOENT') return undefined;
    throw error;
  }
}

async function readGraphFiles(dir: string) {
  const paths = await listFiles(dir);
  return Promise.all(
    paths.map(async (file) => ({ file, text: await readFile(join(dir, file), 'utf8') })),
  );
}

// Validates one argument as one graph and names its errors as the output shows them.
async function check(arg: string, isDir: boolean): Promise<Outcome> {
  const prefix = `${arg.replace(/\/+$/, '')}/`;
  const own = isDir ? await readOwnVocabulary(arg) : undefined;
  const vocabulary = own ?? (await readFile(DEFAULT_URL, 'utf8'));
  const vocabularyFile = own === undefined ? DEFAULT_NAME : `${prefix}${VOCABULARY}`;
  const name = (file: string): string => (isDir ? `${prefix}${file}` : file);
  const files = isDir
    ? await readGraphFiles(arg)
    : [{ file: arg, text: await readFile(arg, 'utf8') }];

  const parsed = parseVocabulary(vocabulary);
  const result = validate({ vocabulary, files });
  // An invalid vocabulary is the only error source then, and all its errors name the vocabulary.
  const errors = (result.ok ? [] : result.errors).map(({ file, line, path, code, message }) => ({
    file: parsed.ok ? name(file) : vocabularyFile,
    line,
    path,
    code,
    message,
  }));
  if (!parsed.ok || !result.ok) return { ok: false, errors };

  const counts = COUNTED.map(([type, noun]) => {
    const count = result.model.nodes.filter((node) => node.type === type).length;
    return `${count} ${noun}`;
  });
  const line = `OK graph ${parsed.registry.graph_version} — ${counts.join(', ')}, 0 errors\n`;
  return { ok: true, line };
}

// Line breaks inside a path or message become one space in text output.
const flat = (text: string): string => text.replace(/\n/g, ' ');

function formatError({ file, line, path, message }: GraphError): string {
  const where = path === '' ? `${file}:${line}` : `${file}:${line} ${flat(path)}`;
  return `${where}: ${flat(message)}\n`;
}

async function main(argv: string[]): Promise<void> {
  const options = parseArgs(argv);
  if (!options) {
    process.stderr.write(`${USAGE}\n`);
    process.exitCode = 1;
    return;
  }
  const { json, paths } = options;

  const kinds = await Promise.all(paths.map(kindOf));
  const missing = paths.filter((_, i) => kinds[i] === 'missing');
  if (missing.length > 0) {
    process.stderr.write(missing.map((path) => `${path}: no such file or directory\n`).join(''));
    process.exitCode = 1;
    return;
  }

  const outcomes = await Promise.all(paths.map((path, i) => check(path, kinds[i] === 'dir')));
  if (json) {
    const errors = outcomes.flatMap((outcome) => (outcome.ok ? [] : outcome.errors));
    process.stdout.write(`${JSON.stringify(errors, null, 2)}\n`);
  } else {
    const text = outcomes.map((outcome) =>
      outcome.ok ? outcome.line : outcome.errors.map(formatError).join(''),
    );
    process.stdout.write(text.join(''));
  }
  process.exitCode = outcomes.every((outcome) => outcome.ok) ? 0 : 1;
}

main(process.argv.slice(2)).catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
