import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadGraph, parseVocabulary, type ModelEdge, type ModelNode } from '@ventanilla/graph-schema';
import { beforeAll, describe, expect, expectTypeOf, test } from 'vitest';
import { canonicalJson, hash } from '../src/hash.ts';
import * as entry from '../src/index.ts';
import {
  diffNotebook,
  procedurePath,
  type Notebook,
  type NotebookDiff,
  type NotebookStep,
  type PathGraph,
  type StepChange,
} from '../src/index.ts';

const HEX = /^[0-9a-f]{16}$/;
const OMITTED = ['status', 'last_verified', 'applies', 'pending', 'content_hash', 'status_hash'];

// A step as "Step hashes" says it is hashed.
const content = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(content);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !OMITTED.includes(key))
      .map(([key, inner]) => [key, content(inner)]),
  );
};

const statusLines = (step: NotebookStep): string =>
  [
    ...new Set(
      [
        step,
        ...step.requirements.flatMap((choice) => choice.options),
        ...step.channels,
        ...step.official_pages,
      ]
        .filter((element) => element.status !== 'ok')
        .map((element) => `${element.id} ${element.status}`),
    ),
  ]
    .sort()
    .join('\n');

function expectHashes(step: NotebookStep): void {
  expect(step.content_hash, step.id).toMatch(HEX);
  expect(step.status_hash, step.id).toMatch(HEX);
  expect(step.content_hash, step.id).toBe(hash(canonicalJson(content(step))));
  expect(step.status_hash, step.id).toBe(hash(statusLines(step)));
}

const node = (id: string, type: string, status = 'ok'): ModelNode => ({
  id,
  type,
  title: `Title of ${id}`,
  description: `Description of ${id}`,
  url: `https://example.org/${id}`,
  locator: 'page',
  status,
  last_verified: '2026-01-01',
});

const edge = (from: string, type: string, to: string, one_of?: string): ModelEdge =>
  one_of === undefined ? { from, type, to } : { from, type, to, one_of };

const small = (status: (id: string) => string): PathGraph => ({
  graph_version: '9.8.7',
  nodes: [
    node('proc', 'Procedure'),
    node('step', 'Step', status('step')),
    node('bare', 'Step', status('bare')),
    node('quiet', 'Step'),
    node('doc', 'Document', status('doc')),
    node('form', 'FormOrFee', status('form')),
    { ...node('chan', 'Channel', status('chan')), kind: 'online' },
    node('page', 'OfficialPage', status('page')),
  ],
  edges: [
    edge('proc', 'has_step', 'step'),
    edge('proc', 'has_step', 'bare'),
    edge('proc', 'has_step', 'quiet'),
    edge('step', 'requires', 'doc'),
    edge('step', 'requires', 'doc', 'either'),
    edge('step', 'requires', 'form', 'either'),
    edge('step', 'via', 'chan'),
    edge('step', 'done_at', 'page'),
  ],
  variables: [],
});

const STATUSES: Record<string, string> = {
  step: 'needs_review',
  bare: 'needs_review',
  doc: 'link_degraded',
  form: 'needs_review',
  chan: 'link_degraded',
  page: 'link_degraded',
};

const stepOf = (graph: PathGraph, id: string): NotebookStep => {
  const found = procedurePath(graph, 'proc', {}).steps.find((step) => step.id === id);
  if (!found) throw new Error(`no step ${id}`);
  return found;
};

describe('step hashes', () => {
  const bad = (): PathGraph => small((id) => STATUSES[id]);
  const good = (): PathGraph => small(() => 'ok');

  test('AC-5: each step carries the hash of its content and of its statuses', () => {
    const steps = procedurePath(bad(), 'proc', {}).steps;
    expect(steps.map((step) => step.id)).toEqual(['bare', 'quiet', 'step']);
    steps.forEach(expectHashes);
  });

  test('AC-5: the status lines leave out ok, repeat nothing and are sorted', () => {
    expect(stepOf(bad(), 'step').status_hash).toBe(
      hash(
        'chan link_degraded\ndoc link_degraded\nform needs_review\n' +
          'page link_degraded\nstep needs_review',
      ),
    );
    // A step without `done_at` is its own official page.
    expect(stepOf(bad(), 'bare').status_hash).toBe(hash('bare needs_review'));
    expect(stepOf(bad(), 'quiet').status_hash).toBe('488bdcb81aee8d83');
  });

  test('AC-5: the content hash ignores statuses and the date of the last review', () => {
    const later = good();
    later.nodes = later.nodes.map((n) => ({ ...n, last_verified: '2026-02-02' }));
    for (const id of ['step', 'bare']) {
      expect(stepOf(later, id).content_hash).toBe(stepOf(bad(), id).content_hash);
    }
  });
});

type Hashes = { id: string; content_hash: string; status_hash: string };

const hashes = (id: string, content_hash = 'aa', status_hash = 'bb'): Hashes => ({
  id,
  content_hash,
  status_hash,
});

// `diffNotebook` reads only the steps and the withdrawn ones.
const notebookOf = (steps: Hashes[], withdrawn_steps: string[] = []): Notebook =>
  ({ steps, withdrawn_steps }) as unknown as Notebook;

const strip = (notebook: Notebook): { steps: Hashes[] } => ({
  steps: notebook.steps.map(({ id, content_hash, status_hash }) => ({
    id,
    content_hash,
    status_hash,
  })),
});

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

describe('diffNotebook', () => {
  const previous = (): Notebook =>
    notebookOf(['z-gone', 'same', 'text', 'state', 'both', 'a-gone'].map((id) => hashes(id)));
  const current = (): Notebook =>
    notebookOf(
      [
        hashes('both', 'cc', 'dd'),
        hashes('new'),
        hashes('same'),
        hashes('state', 'aa', 'dd'),
        hashes('text', 'cc'),
      ],
      ['a-gone'],
    );
  const EXPECTED = {
    steps: [
      { id: 'both', changes: ['modified', 'status_changed'] },
      { id: 'new', changes: ['added'] },
      { id: 'state', changes: ['status_changed'] },
      { id: 'text', changes: ['modified'] },
      { id: 'z-gone', changes: ['removed'] },
      { id: 'a-gone', changes: ['withdrawn'] },
    ],
  };

  test('AC-6: it lists the changed steps, current ones first, then the missing ones', () => {
    expect(diffNotebook(deepFreeze(previous()), deepFreeze(current()))).toStrictEqual(EXPECTED);
  });

  test('AC-6: the previous notebook needs only ids and hashes', () => {
    expect(diffNotebook(strip(previous()), current())).toStrictEqual(EXPECTED);
  });

  test('AC-6: the entry point exports it with its types, and not the hash', () => {
    expect(Object.keys(entry)).toEqual(
      expect.arrayContaining(['subgraphFor', 'diffNotebook', 'notebookState']),
    );
    expect(Object.keys(entry)).not.toContain('hash');
    expect(Object.keys(entry)).not.toContain('canonicalJson');
    // Checked by `typecheck`, not by Vitest.
    expectTypeOf<NotebookDiff>().toEqualTypeOf<{
      steps: { id: string; changes: StepChange[] }[];
    }>();
    expectTypeOf<StepChange>().toEqualTypeOf<
      'added' | 'removed' | 'withdrawn' | 'modified' | 'status_changed'
    >();
  });
});

const GRAPH = new URL('../../../graph/', import.meta.url);

let seed: PathGraph;

beforeAll(async () => {
  const loaded = await loadGraph(fileURLToPath(GRAPH));
  const vocabulary = parseVocabulary(readFileSync(new URL('vocabulary.yaml', GRAPH), 'utf8'));
  if (!loaded.ok || !vocabulary.ok) throw new Error('graph/ does not load');
  seed = { ...loaded.model, graph_version: vocabulary.registry.graph_version };
});

const run = (graph: PathGraph): Notebook =>
  procedurePath(graph, 'self-employed-registration', {});

const patch = (id: string, fields: Record<string, string>): PathGraph => {
  expect(seed.nodes.some((n) => n.id === id)).toBe(true);
  return { ...seed, nodes: seed.nodes.map((n) => (n.id === id ? { ...n, ...fields } : n)) };
};

const withoutStep = (): PathGraph => {
  const edges = seed.edges.filter((e) => !(e.type === 'has_step' && e.to === 'register-in-reta'));
  expect(edges.length).toBe(seed.edges.length - 1);
  return { ...seed, edges };
};

const reta = (...changes: StepChange[]): NotebookDiff => ({
  steps: [{ id: 'register-in-reta', changes }],
});

const EDITS: [name: string, edit: () => PathGraph, result: NotebookDiff][] = [
  ['none', () => seed, { steps: [] }],
  ['title', () => patch('register-in-reta', { title: 'Another' }), reta('modified')],
  [
    'status of an official page',
    () => patch('aeat-census-filing-page', { status: 'link_degraded' }),
    { steps: [{ id: 'file-census-registration', changes: ['status_changed'] }] },
  ],
  [
    'last_verified and reviewer',
    () => patch('register-in-reta', { last_verified: '2027-01-01', reviewer: 'someone' }),
    { steps: [] },
  ],
  [
    'title and status',
    () => patch('register-in-reta', { title: 'Another', status: 'needs_review' }),
    reta('modified', 'status_changed'),
  ],
  ['withdrawn', () => patch('register-in-reta', { status: 'withdrawn' }), reta('withdrawn')],
  ['has_step taken out', withoutStep, reta('removed')],
  [
    'new requirement',
    () => ({
      ...seed,
      edges: [...seed.edges, edge('register-in-reta', 'requires', 'modelo-036')],
    }),
    reta('modified'),
  ],
];

describe('the seed', () => {
  test('AC-5: every step of every procedure carries its hashes', () => {
    const steps = seed.nodes
      .filter((n) => n.type === 'Procedure')
      .flatMap((procedure) => procedurePath(seed, procedure.id, {}).steps);
    expect(steps.length).toBeGreaterThan(0);
    steps.forEach(expectHashes);
  });

  test.each(EDITS)('AC-7: edit "%s"', (_name, edit, result) => {
    const before = run(seed);
    const after = run(edit());
    expect(diffNotebook(before, after)).toEqual(result);
    expect(diffNotebook(strip(before), after)).toEqual(result);
  });

  test('AC-7: swapping the notebooks of a removed step gives an added one', () => {
    expect(diffNotebook(run(withoutStep()), run(seed))).toEqual(reta('added'));
  });
});
