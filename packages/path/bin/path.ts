// Command line of the procedure path: reads the graph and the arguments, prints the library's
// results as text or JSON. Every user mistake is one message on stderr and exit 1.
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { loadGraph, parseVocabulary } from '@ventanilla/graph-schema';
import {
  decodeState,
  diffNotebook,
  encodeState,
  notebookState,
  procedurePath,
  subgraphFor,
  type Answers,
  type PathGraph,
} from '@ventanilla/path';
import { renderDiff, renderNotebook } from './text.ts';

const DEFAULT_GRAPH = fileURLToPath(new URL('../../../graph', import.meta.url));
const VOCABULARY = 'vocabulary.yaml';

const USAGE = `Usage:
  pnpm path <procedure> [--answers <variable>=<value>]... [--graph <dir>] [--json]
  pnpm path diff <old-graph> <new-graph> <procedure> [--answers <variable>=<value>]... [--json]
  pnpm path encode <procedure> [--answers <variable>=<value>]... [--graph <dir>] [--checked <step>]...
  pnpm path decode <state>`;

type Form = 'procedure' | 'diff' | 'encode' | 'decode';

// The options each form accepts, and how many arguments follow the form word.
const OPTIONS: Record<Form, string[]> = {
  procedure: ['answers', 'graph', 'json'],
  diff: ['answers', 'json'],
  encode: ['answers', 'graph', 'checked'],
  decode: [],
};
const ARGUMENTS: Record<Form, number> = { procedure: 1, diff: 3, encode: 1, decode: 1 };

interface Command {
  form: Form;
  args: string[];
  answers: string[];
  graph: string | undefined;
  checked: string[];
  json: boolean;
}

function usage(reason: string): Error {
  return new Error(`${reason}\n${USAGE}`);
}

const OPTIONS_SPEC = {
  answers: { type: 'string', multiple: true },
  graph: { type: 'string', multiple: true },
  checked: { type: 'string', multiple: true },
  json: { type: 'boolean' },
} as const;

function parseOptions(argv: string[]) {
  try {
    return parseArgs({ args: argv, allowPositionals: true, strict: true, options: OPTIONS_SPEC });
  } catch (error) {
    throw usage((error as Error).message);
  }
}

function parseCommand(argv: string[]): Command {
  const { values, positionals } = parseOptions(argv);
  if (positionals.length === 0) throw usage('No arguments given.');

  const [first, ...rest] = positionals;
  const form: Form = first === 'diff' || first === 'encode' || first === 'decode' ? first : 'procedure';
  const args = form === 'procedure' ? positionals : rest;

  const given = Object.keys(values).filter((name) => values[name as keyof typeof values] !== undefined);
  const stray = given.find((name) => !OPTIONS[form].includes(name));
  if (stray !== undefined) throw usage(`--${stray} does not apply to ${form}.`);
  if (args.length !== ARGUMENTS[form]) throw usage(`Wrong number of arguments for ${form}.`);
  if ((values.graph ?? []).length > 1) throw usage('--graph is given more than once.');

  return {
    form,
    args,
    answers: values.answers ?? [],
    graph: values.graph?.[0],
    checked: [...new Set(values.checked ?? [])],
    json: values.json === true,
  };
}

// A directory is a graph; a missing one and a file are both "no such directory".
async function requireDirectory(dir: string): Promise<void> {
  const isDirectory = await stat(dir).then(
    (info) => info.isDirectory(),
    (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false;
      throw error;
    },
  );
  if (!isDirectory) throw new Error(`${dir}: no such directory`);
}

async function loadDirectory(dir: string): Promise<PathGraph> {
  await requireDirectory(dir);
  const invalid = `${dir} is not a valid graph; run pnpm graph validate ${dir} to see the errors`;
  const loaded = await loadGraph(dir);
  if (!loaded.ok) throw new Error(invalid);
  const vocabulary = parseVocabulary(await readFile(join(dir, VOCABULARY), 'utf8'));
  if (!vocabulary.ok) throw new Error(invalid);
  return { ...loaded.model, graph_version: vocabulary.registry.graph_version };
}

function requireProcedure(graph: PathGraph, id: string, dir?: string): void {
  if (graph.nodes.some((node) => node.id === id && node.type === 'Procedure')) return;
  const ids = graph.nodes
    .filter((node) => node.type === 'Procedure')
    .map((node) => node.id)
    .sort();
  const where = dir === undefined ? '' : ` in ${dir}`;
  throw new Error(`unknown procedure "${id}"${where}; available procedures: ${ids.join(', ')}`);
}

type Variable = PathGraph['variables'][number];

// The value a declaration accepts for the given text, or undefined.
function valueOf(variable: Variable, raw: string): boolean | string | undefined {
  if (variable.type === 'boolean') return raw === 'true' ? true : raw === 'false' ? false : undefined;
  return variable.values.includes(raw) ? raw : undefined;
}

// The answers as the library takes them. A variable must be used by the procedure in one of the
// graphs, and a value must be accepted by one of the declarations.
function parseAnswers(pairs: string[], graphs: PathGraph[], procedure: string): Answers {
  const used = new Set(
    graphs.flatMap((graph) => subgraphFor(graph, procedure).variables.map((variable) => variable.id)),
  );
  const answers: Answers = {};
  for (const pair of pairs) {
    const at = pair.indexOf('=');
    if (at < 0) throw new Error(`--answers expects <variable>=<value>, got "${pair}"`);
    const variable = pair.slice(0, at);
    const raw = pair.slice(at + 1);
    if (Object.hasOwn(answers, variable)) throw new Error(`variable "${variable}" is given twice`);
    if (!used.has(variable)) {
      const uses = used.size > 0 ? [...used].sort().join(', ') : 'none';
      throw new Error(`variable "${variable}" is not used by ${procedure}; it uses ${uses}`);
    }

    const declared = graphs.flatMap((graph) => graph.variables.filter((found) => found.id === variable));
    const value = declared
      .map((declaration) => valueOf(declaration, raw))
      .find((found) => found !== undefined);
    if (value === undefined) {
      const accepted = [
        ...new Set(declared.flatMap((d) => (d.type === 'boolean' ? ['true', 'false'] : d.values))),
      ];
      const list = accepted.map((text) => JSON.stringify(text)).join(', ');
      throw new Error(`value "${raw}" is not accepted for ${variable}; accepted values: ${list}`);
    }
    answers[variable] = value;
  }
  return answers;
}

const jsonText = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

async function run(argv: string[]): Promise<string> {
  const command = parseCommand(argv);

  if (command.form === 'decode') return jsonText(decodeState(command.args[0]));

  if (command.form === 'diff') {
    const [oldDir, newDir, procedure] = command.args;
    const oldGraph = await loadDirectory(oldDir);
    const newGraph = await loadDirectory(newDir);
    requireProcedure(oldGraph, procedure, oldDir);
    requireProcedure(newGraph, procedure, newDir);
    const answers = parseAnswers(command.answers, [oldGraph, newGraph], procedure);
    const before = procedurePath(oldGraph, procedure, answers);
    const after = procedurePath(newGraph, procedure, answers);
    const changes = diffNotebook(before, after);
    if (command.json) return jsonText(changes);
    // The title from the new notebook; the old one when the step is missing there.
    const titles = new Map(
      [...before.steps, ...after.steps].map((step) => [step.id, step.title] as const),
    );
    return renderDiff(changes, titles);
  }

  const [procedure] = command.args;
  const graph = await loadDirectory(command.graph ?? DEFAULT_GRAPH);
  requireProcedure(graph, procedure);
  const answers = parseAnswers(command.answers, [graph], procedure);
  const notebook = procedurePath(graph, procedure, answers);

  if (command.form === 'encode') {
    const steps = notebook.steps.map((step) => step.id);
    for (const checked of command.checked) {
      if (!steps.includes(checked)) {
        const list = steps.length > 0 ? steps.join(', ') : 'none';
        throw new Error(`step "${checked}" is not a step of ${procedure}; its steps: ${list}`);
      }
    }
    return `${encodeState(notebookState(notebook, command.checked))}\n`;
  }

  return command.json ? jsonText(notebook) : renderNotebook(notebook);
}

async function main(argv: string[]): Promise<void> {
  // Nothing is written until the whole output is built.
  const output = await run(argv);
  process.stdout.write(output);
}

main(process.argv.slice(2)).catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
