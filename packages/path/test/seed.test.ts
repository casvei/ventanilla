import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadGraph, parseVocabulary } from '@ventanilla/graph-schema';
import { beforeAll, describe, expect, test } from 'vitest';
import { procedurePath, type Answers, type Notebook, type PathGraph } from '../src/index.ts';

const GRAPH = new URL('../../../graph/', import.meta.url);

let graph: PathGraph;

beforeAll(async () => {
  const loaded = await loadGraph(fileURLToPath(GRAPH));
  const vocabulary = parseVocabulary(readFileSync(new URL('vocabulary.yaml', GRAPH), 'utf8'));
  if (!loaded.ok || !vocabulary.ok) throw new Error('graph/ does not load');
  graph = { ...loaded.model, graph_version: vocabulary.registry.graph_version };
});

describe('official pages of the real graph', () => {
  test('AC-8: every page of every step has a fallback_url different from its url', () => {
    const procedures = graph.nodes.filter((node) => node.type === 'Procedure');
    const pages = procedures.flatMap((procedure) =>
      procedurePath(graph, procedure.id, {}).steps.flatMap((step) =>
        step.official_pages.map((page) => ({ at: `${procedure.id}/${step.id}`, ...page })),
      ),
    );
    expect(pages.length).toBeGreaterThan(0);
    expect(
      pages.filter((page) => !page.fallback_url || page.fallback_url === page.url).map((p) => p.at),
    ).toEqual([]);
  });
});

describe('self-employed-registration', () => {
  const run = (answers: Answers): Notebook =>
    procedurePath(graph, 'self-employed-registration', answers);
  const steps = (notebook: Notebook): string[] => notebook.steps.map((step) => step.id);
  const ALL = ['file-census-registration', 'request-social-security-number', 'register-in-reta'];

  test('AC-13: one prerequisite group and the two obligations', () => {
    const notebook = run({});
    expect(
      notebook.prerequisites.map((choice) => [choice.one_of, choice.options.map((o) => o.id)]),
    ).toEqual([['identification', ['clave-registration', 'digital-certificate']]]);
    expect(notebook.obligations.map((o) => o.id)).toEqual([
      'income-tax-instalment',
      'vat-quarterly-return',
    ]);
  });

  test('AC-13: without a social security number the step to ask for it is there', () => {
    expect(steps(run({ 'has-social-security-number': false }))).toEqual(ALL);
  });

  test('AC-13: with a social security number that step is absent', () => {
    expect(steps(run({ 'has-social-security-number': true }))).toEqual([ALL[0], ALL[2]]);
  });

  test('AC-13: with no answers that step is unknown and its question the only one', () => {
    const notebook = run({});
    expect(steps(notebook)).toEqual(ALL);
    expect(notebook.steps[1].applies).toBe('unknown');
    expect(notebook.pending_questions.map((q) => q.id)).toEqual(['has-social-security-number']);
  });
});
