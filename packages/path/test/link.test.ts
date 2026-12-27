import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadGraph, parseVocabulary } from '@ventanilla/graph-schema';
import { beforeAll, describe, expect, test } from 'vitest';
import {
  decodeState,
  diffNotebook,
  encodeState,
  notebookState,
  procedurePath,
  type Notebook,
  type PathGraph,
} from '../src/index.ts';

const GRAPH = new URL('../../../graph/', import.meta.url);
const ID = 'self-employed-registration';

let seed: PathGraph;

beforeAll(async () => {
  const loaded = await loadGraph(fileURLToPath(GRAPH));
  const vocabulary = parseVocabulary(readFileSync(new URL('vocabulary.yaml', GRAPH), 'utf8'));
  if (!loaded.ok || !vocabulary.ok) throw new Error('graph/ does not load');
  seed = { ...loaded.model, graph_version: vocabulary.registry.graph_version };
});

const run = (): Notebook =>
  procedurePath(seed, ID, { 'has-social-security-number': false, unknown: true });

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

// Every title, description and URL of a notebook, at any level.
function prose(value: unknown): string[] {
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, inner]) =>
    ['title', 'description', 'url', 'fallback_url'].includes(key) && typeof inner === 'string'
      ? [inner]
      : prose(inner),
  );
}

describe('notebookState', () => {
  test('AC-8: it keeps the order of the notebook and ignores ids that are not steps', () => {
    const notebook = deepFreeze(run());
    const [first, second, third] = notebook.steps;
    const state = notebookState(notebook, deepFreeze([third.id, 'not-a-step', first.id]));
    const stored = (step: typeof first, checked: boolean) => ({
      id: step.id,
      checked,
      content_hash: step.content_hash,
      status_hash: step.status_hash,
    });
    expect(state).toStrictEqual({
      procedure: ID,
      answers: { 'has-social-security-number': false },
      steps: [stored(first, true), stored(second, false), stored(third, true)],
    });
    expect(first.content_hash).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe('the link', () => {
  test('AC-8: a decoded link shows what changed in the graph', () => {
    const text = encodeState(notebookState(run(), []));
    const state = decodeState(text);
    const edited: PathGraph = {
      ...seed,
      nodes: seed.nodes.map((n) =>
        n.id === 'register-in-reta' ? { ...n, title: 'Another' } : n,
      ),
    };
    const current = procedurePath(edited, state.procedure, state.answers);
    expect(diffNotebook(state, current)).toEqual({
      steps: [{ id: 'register-in-reta', changes: ['modified'] }],
    });
  });

  test('AC-8: the state carries no title, description or URL of the notebook', () => {
    const procedures = seed.nodes.filter((n) => n.type === 'Procedure');
    expect(procedures.length).toBeGreaterThan(0);
    for (const { id } of procedures) {
      const notebook = procedurePath(seed, id, {});
      const checked = notebook.steps.map((step) => step.id);
      const text = encodeState(notebookState(notebook, checked));
      const payload = Buffer.from(text.slice(text.indexOf('.') + 1), 'base64url').toString('utf8');
      const strings = prose(notebook);
      expect(strings.length, id).toBeGreaterThan(0);
      expect(strings.filter((value) => payload.includes(value)), id).toEqual([]);
    }
  });
});
