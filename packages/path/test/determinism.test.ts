import { readdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, expect, test } from 'vitest';
import { procedurePath, type Answers, type PathGraph } from '../src/index.ts';
import { allAnswers, copyOfSeed, load, proceduresOf, SEED } from './helpers.ts';

const SHUFFLES = 200;

interface Case {
  name: string;
  procedure: string;
  answers: Answers;
  text: string;
}

let graph: PathGraph;
let cases: Case[];

const notebookText = (from: PathGraph, procedure: string, answers: Answers): string =>
  JSON.stringify(procedurePath(from, procedure, answers));

beforeAll(async () => {
  graph = await load(SEED);
  cases = proceduresOf(graph).flatMap((procedure) =>
    [
      { name: `${procedure}, no answers`, answers: {} },
      { name: `${procedure}, all answered`, answers: allAnswers(graph, procedure) },
    ].map((variant) => ({
      ...variant,
      procedure,
      text: notebookText(graph, procedure, variant.answers),
    })),
  );
});

// Mulberry32: the same seed gives the same sequence of numbers in [0, 1).
function generator(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(list: T[], random: () => number): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

test('AC-1: shuffled nodes, edges and variables give the same notebook text', () => {
  expect(cases.length).toBeGreaterThan(0);
  const random = generator(1);
  const different: string[] = [];
  for (let shuffle = 1; shuffle <= SHUFFLES; shuffle++) {
    const mixed: PathGraph = {
      ...graph,
      nodes: shuffled(graph.nodes, random),
      edges: shuffled(graph.edges, random),
      variables: shuffled(graph.variables, random),
    };
    for (const { name, procedure, answers, text } of cases) {
      if (notebookText(mixed, procedure, answers) !== text) {
        different.push(`${name}, shuffle ${shuffle}`);
      }
    }
  }
  expect(different.slice(0, 5)).toEqual([]);
});

test('AC-1: files renamed to load in reverse order give the same notebook text', async () => {
  const dir = copyOfSeed();
  const files = readdirSync(dir)
    .filter((file) => file.endsWith('.yaml') && file !== 'vocabulary.yaml')
    .sort();
  expect(files.length).toBeGreaterThan(1);
  const renamedTo = files.map((file, i) => {
    const name = `${String(files.length - 1 - i).padStart(3, '0')}-${file}`;
    renameSync(join(dir, file), join(dir, name));
    return name;
  });
  // `loadGraph` reads the files sorted by name, so that order is now the opposite one. It sorts
  // what it returns by id, so the loaded graph itself need not differ.
  expect([...renamedTo].sort()).toEqual([...renamedTo].reverse());
  const renamed = await load(dir);

  const different = cases.filter(
    ({ procedure, answers, text }) => notebookText(renamed, procedure, answers) !== text,
  );
  expect(different.map(({ name }) => name)).toEqual([]);
});
