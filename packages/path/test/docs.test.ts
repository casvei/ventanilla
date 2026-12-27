import { existsSync, readFileSync } from 'node:fs';
import type { Condition, ModelEdge, ModelNode } from '@ventanilla/graph-schema';
import { expect, test } from 'vitest';
import * as api from '../src/index.ts';
import {
  diffNotebook,
  notebookState,
  procedurePath,
  type PathError,
  type PathGraph,
  type StepChange,
} from '../src/index.ts';

// A missing file reads as empty, so each test says what is not there.
const read = (path: string): string => {
  const url = new URL(`../../../${path}`, import.meta.url);
  return existsSync(url) ? readFileSync(url, 'utf8') : '';
};

const undocumented = (names: string[]): string[] => {
  const doc = read('docs/path/README.md');
  return names.filter((name) => !doc.includes(`\`${name}\``));
};

// The type checker fails if a code or a change is missing here.
const CODES: Record<PathError['code'], true> = {
  unknown_procedure: true,
  cycle: true,
  malformed_state: true,
  unsupported_state_version: true,
};
const CHANGES: Record<StepChange, true> = {
  added: true,
  removed: true,
  withdrawn: true,
  modified: true,
  status_changed: true,
};

const node = (id: string, type: string, extra: Record<string, string> = {}): ModelNode => ({
  id,
  type,
  title: id,
  description: id,
  url: `https://example.org/${id}`,
  locator: 'page',
  status: 'ok',
  ...extra,
});
const edge = (from: string, type: string, to: string, one_of?: string): ModelEdge =>
  one_of === undefined ? { from, type, to } : { from, type, to, one_of };
const gate = (id: string, name: string): ModelNode => {
  const condition: Condition = { op: 'equals', var: name, value: true };
  return { id, type: 'Requirement', status: 'ok', condition };
};

// A graph that fills every list of the notebook.
const full: PathGraph = {
  graph_version: '1.0.0',
  nodes: [
    node('proc', 'Procedure'),
    node('pre', 'Procedure'),
    node('opt-a', 'Procedure'),
    node('opt-b', 'Procedure'),
    node('duty', 'Procedure'),
    node('step', 'Step'),
    node('gone', 'Step', { status: 'withdrawn' }),
    node('doc', 'Document'),
    node('form', 'FormOrFee'),
    node('chan', 'Channel', { kind: 'online' }),
    node('page', 'OfficialPage'),
    gate('if-open', 'open'),
    gate('if-known', 'known'),
  ],
  edges: [
    edge('proc', 'requires', 'pre'),
    edge('proc', 'requires', 'opt-a', 'way'),
    edge('proc', 'requires', 'opt-b', 'way'),
    edge('proc', 'has_step', 'step'),
    edge('proc', 'has_step', 'gone'),
    edge('proc', 'triggers_obligation', 'duty'),
    edge('step', 'requires', 'doc'),
    edge('step', 'requires', 'form'),
    edge('step', 'via', 'chan'),
    edge('step', 'done_at', 'page'),
    edge('proc', 'applies_if', 'if-open'),
    ...['pre', 'opt-a', 'duty', 'step', 'doc', 'chan'].map((id) =>
      edge(id, 'applies_if', 'if-open'),
    ),
    edge('form', 'applies_if', 'if-known'),
  ],
  variables: [
    { id: 'open', question: 'Open?', type: 'boolean' },
    { id: 'known', question: 'Known?', type: 'boolean' },
    { id: 'kind', question: 'Kind?', type: 'enum', values: ['one'] },
  ],
};
// An enum question that stays pending, so `values` is one of the keys.
full.nodes.push({
  id: 'if-kind',
  type: 'Requirement',
  status: 'ok',
  condition: { op: 'equals', var: 'kind', value: 'one' },
});
full.edges.push(edge('step', 'applies_if', 'if-kind'));

// Every key at every level. `answers` is kept as a key, but its own keys are variable ids.
function walk(value: unknown, name: string, keys: Set<string>, lists: Map<string, number>): void {
  if (Array.isArray(value)) {
    lists.set(name, (lists.get(name) ?? 0) + value.length);
    for (const inner of value) walk(inner, name, keys, lists);
  } else if (typeof value === 'object' && value !== null) {
    for (const [key, inner] of Object.entries(value)) {
      keys.add(key);
      if (key !== 'answers') walk(inner, key, keys, lists);
    }
  }
}

test('AC-6: every key of the notebook, its state and its diff is documented', () => {
  const notebook = procedurePath(full, 'proc', { known: true, stray: true });
  const state = notebookState(notebook, ['step']);
  const diff = diffNotebook({ steps: [] }, notebook);

  const keys = new Set<string>();
  const lists = new Map<string, number>();
  for (const result of [notebook, state, diff]) walk(result, '', keys, lists);
  expect([...lists].filter(([, length]) => length === 0)).toEqual([]);
  expect([...keys]).toEqual(expect.arrayContaining(['code', 'kind', 'values', 'changes']));

  expect(undocumented([...keys])).toEqual([]);
});

test('AC-6: every error code and every change is documented', () => {
  expect(undocumented([...Object.keys(CODES), ...Object.keys(CHANGES)])).toEqual([]);
});

test('AC-6: every function that the package exports is documented', () => {
  const functions = Object.entries(api)
    .filter(([, value]) => typeof value === 'function')
    .map(([name]) => name);
  expect(functions).toContain('procedurePath');
  expect(undocumented(functions)).toEqual([]);
});

test('AC-7: the changelog has a section for version 1 of the state format', () => {
  expect(read('docs/path/CHANGELOG.md').split('\n')).toContain('## State format 1');
});

test('AC-7: the root README links the contract and documents the benchmark', () => {
  const readme = read('README.md');
  expect(readme.includes('docs/path/README.md'), 'link to docs/path/README.md').toBe(true);
  expect(readme.includes('pnpm path:bench'), 'pnpm path:bench').toBe(true);
});
