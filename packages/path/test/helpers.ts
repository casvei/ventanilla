// The real graph and copies of it, shared by the tests over the finished package.
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGraph, parseVocabulary } from '@ventanilla/graph-schema';
import { onTestFinished } from 'vitest';
import { subgraphFor, type Answers, type PathGraph } from '../src/index.ts';

export const SEED = fileURLToPath(new URL('../../../graph/', import.meta.url));

export async function load(dir: string): Promise<PathGraph> {
  const loaded = await loadGraph(dir);
  const vocabulary = parseVocabulary(readFileSync(join(dir, 'vocabulary.yaml'), 'utf8'));
  if (!loaded.ok || !vocabulary.ok) {
    throw new Error(`${dir} does not load: ${JSON.stringify(loaded.ok ? vocabulary : loaded)}`);
  }
  return { ...loaded.model, graph_version: vocabulary.registry.graph_version };
}

// A copy of the real graph that is removed when the test ends.
export function copyOfSeed(): string {
  const dir = mkdtempSync(join(tmpdir(), 'path-graph-'));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(SEED, dir, { recursive: true });
  return dir;
}

export const proceduresOf = (graph: PathGraph): string[] =>
  graph.nodes.filter((node) => node.type === 'Procedure').map((node) => node.id);

// One answer for every variable of the subgraph of a procedure.
export const allAnswers = (graph: PathGraph, procedureId: string): Answers =>
  Object.fromEntries(
    subgraphFor(graph, procedureId).variables.map((variable) => [
      variable.id,
      variable.type === 'boolean' ? true : variable.values[0],
    ]),
  );
