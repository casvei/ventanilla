import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { expect, test } from 'vitest';
import {
  diffNotebook,
  encodeState,
  notebookState,
  procedurePath,
  type Answers,
  type PathGraph,
} from '../src/index.ts';
import { allAnswers, load, proceduresOf, SEED } from './helpers.ts';

const root = fileURLToPath(new URL('..', import.meta.url));

// Builds the in-memory bundle, checks that it is self-contained and runs it in a new context.
async function bundleContext(): Promise<vm.Context> {
  const { build } = await import('vite');
  const dist = fileURLToPath(new URL('../dist', import.meta.url));
  const distBefore = existsSync(dist);

  const result = await build({
    configFile: false,
    root,
    logLevel: 'silent',
    build: {
      write: false,
      lib: { entry: 'src/index.ts', formats: ['iife'], name: 'VentanillaPath' },
    },
  });

  const outputs = [result].flat().flatMap((r) => ('output' in r ? r.output : []));
  expect(outputs.map((o) => o.type)).toEqual(['chunk']);
  const chunk = outputs[0] as Extract<(typeof outputs)[number], { type: 'chunk' }>;
  expect([...chunk.imports, ...chunk.dynamicImports]).toEqual([]);
  expect(existsSync(dist)).toBe(distBefore);

  const context = vm.createContext({ TextEncoder, TextDecoder, btoa, atob });
  vm.runInContext(chunk.code, context);
  return context;
}

test('AC-5: the bundled package runs without Node globals', async () => {
  const context = await bundleContext();
  const seen = vm.runInContext(
    `const error = new VentanillaPath.PathError('cycle', 'x');
     [error instanceof Error, error.code, typeof process, typeof require].join()`,
    context,
  ) as string;
  expect(seen).toBe('true,cycle,undefined,undefined');
});

interface Run {
  id: string;
  answers: Answers;
}

// Self-contained: its source also runs inside the context of the bundle.
function texts(
  path: {
    procedurePath: typeof procedurePath;
    notebookState: typeof notebookState;
    encodeState: typeof encodeState;
    diffNotebook: typeof diffNotebook;
  },
  graph: PathGraph,
  runs: Run[],
): string[][] {
  return runs.map(({ id, answers }) => {
    const notebook = path.procedurePath(graph, id, answers);
    const first = notebook.steps[0]?.id;
    const edited = {
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.id === first ? { ...node, title: `${String(node.title)} (edited)` } : node,
      ),
    };
    return [
      JSON.stringify(notebook),
      path.encodeState(path.notebookState(notebook, first ? [first] : [])),
      JSON.stringify(path.diffNotebook(notebook, path.procedurePath(edited, id, answers))),
    ];
  });
}

test('AC-3: the bundle gives the same text as the source for every procedure', async () => {
  const graph = await load(SEED);
  const runs = proceduresOf(graph).flatMap((id) => [
    { id, answers: {} },
    { id, answers: allAnswers(graph, id) },
  ]);
  const source = texts(
    { procedurePath, notebookState, encodeState, diffNotebook },
    graph,
    runs,
  );
  expect(source.some(([, , diff]) => diff.includes('"modified"'))).toBe(true);

  const context = await bundleContext();
  context.graphText = JSON.stringify(graph);
  context.runsText = JSON.stringify(runs);
  const bundled = vm.runInContext(
    `JSON.stringify((${texts.toString()})(VentanillaPath, JSON.parse(graphText), JSON.parse(runsText)))`,
    context,
  ) as string;
  expect(bundled === JSON.stringify(source), 'same texts in the bundle and in Node').toBe(true);
});
