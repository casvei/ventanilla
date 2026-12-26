import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { loadGraph } from '../src/index';
import type { GraphModel, ModelNode } from '../src/validate';
import { readRepoFile, repoUrl } from './helpers';
import {
  cellMessages,
  COLUMNS,
  fileMessages,
  openItemMessages,
  rowMessages,
  statusMessages,
} from './review-checks';

async function model(): Promise<GraphModel> {
  const result = await loadGraph(fileURLToPath(repoUrl('graph/')));
  if (!result.ok) throw new Error(`rejected: ${JSON.stringify(result.errors)}`);
  return result.model;
}

// The nodes reachable from `start` by following outgoing edges, `start` included.
function reachable(graph: GraphModel, start: string): ModelNode[] {
  const seen = new Set([start]);
  // A Set visits the items added while it is being iterated.
  for (const id of seen) {
    for (const edge of graph.edges) if (edge.from === id) seen.add(edge.to);
  }
  return graph.nodes.filter((node) => seen.has(node.id));
}

const lifeEvents = (graph: GraphModel): string[] =>
  graph.nodes.filter((node) => node.type === 'LifeEvent').map((node) => node.id);

const reviewFiles = (): string[] =>
  existsSync(repoUrl('docs/review/')) ? readdirSync(repoUrl('docs/review/')) : [];

// Runs `check` on the checklist of every life event; each message names its file.
async function checklistMessages(
  check: (content: string, nodes: ModelNode[]) => string[],
): Promise<string[]> {
  const graph = await model();
  const ids = lifeEvents(graph);
  expect(ids.length).toBeGreaterThan(0);
  return ids.flatMap((id) => {
    const file = `docs/review/${id}.md`;
    if (!existsSync(repoUrl(file))) return [`${file}: missing checklist`];
    return check(readRepoFile(file), reachable(graph, id)).map((message) => `${file}: ${message}`);
  });
}

// In-memory data.
const sample = (id: string, status: string, extra: Record<string, unknown> = {}): ModelNode =>
  ({
    id,
    type: 'Step',
    status,
    url: `https://example.org/${id}`,
    last_verified: '2000-01-02',
    ...extra,
  }) as unknown as ModelNode;

const open = sample('node-a', 'needs_review');
const reviewed = sample('node-b', 'ok', { reviewer: 'someone' });
const nodes = [open, reviewed];

const row = (node: ModelNode, over: Partial<Record<string, string>> = {}): string => {
  const values: Record<string, string> = {
    Node: `\`${node.id}\``,
    Type: node.type,
    Status: String(node.status),
    'What it states': 'States a thing.',
    'Official page': String(node.url),
    'Checked on': String(node.last_verified),
    ...over,
  };
  return `| ${COLUMNS.map((column) => values[column]).join(' | ')} |`;
};

const checklist = (rows: string[], openItems: string): string =>
  [
    '# Sample',
    '',
    `| ${COLUMNS.join(' | ')} |`,
    `|${COLUMNS.map(() => '---').join('|')}|`,
    ...rows,
    '',
    '## Open items',
    '',
    openItems,
    '',
  ].join('\n');

const bullet = '- `node-a`: the fee is not confirmed; see the official page.';
const good = checklist([row(open), row(reviewed)], bullet);

describe('review checklist rows', () => {
  test('AC-1: every life event has a checklist and no other file is there', async () => {
    expect(fileMessages(reviewFiles(), lifeEvents(await model()))).toEqual([]);
  });

  test('AC-1: each checklist has one row per reachable node and no other', async () => {
    expect(await checklistMessages(rowMessages)).toEqual([]);
  });

  test('AC-1: the check reports a missing checklist and an unknown file', () => {
    expect(fileMessages(['README.md', 'other.md'], ['event-a'])).toEqual([
      'event-a.md: missing checklist',
      'other.md: not the id of a LifeEvent',
    ]);
  });

  test('AC-1: the check reports missing, extra and repeated rows', () => {
    expect(rowMessages(good, nodes)).toEqual([]);
    expect(rowMessages(checklist([row(open)], bullet), nodes)).toEqual(['node-b: missing row']);
    expect(rowMessages(good, [open])).toEqual(['node-b: extra row']);
    expect(rowMessages(checklist([row(open), row(open), row(reviewed)], bullet), nodes)).toEqual([
      'node-a: repeated row',
    ]);
    expect(rowMessages(`${good}\n| Other |\n`, nodes)).toEqual(['expected one table, found 2']);
  });
});

describe('review checklist cells', () => {
  test('AC-2: each cell matches its node', async () => {
    expect(await checklistMessages(cellMessages)).toEqual([]);
  });

  test('AC-2: the check reports wrong, empty and split cells', () => {
    expect(cellMessages(good, nodes)).toEqual([]);
    for (const [column, value] of [
      ['Type', 'Other'],
      ['Status', 'ok'],
      ['What it states', ''],
      ['Official page', `[page](${String(open.url)})`],
      ['Checked on', '2000-01-03'],
    ] as const) {
      const content = checklist([row(open, { [column]: value })], bullet);
      expect(cellMessages(content, nodes)).toEqual([`node-a: wrong ${column}`]);
    }
    const split = checklist([row(open, { 'What it states': 'a | b' })], bullet);
    expect(cellMessages(split, nodes)).toEqual(['node-a: 7 cells, not 6']);
  });
});

describe('review open items', () => {
  test('AC-3: each checklist lists exactly its open nodes', async () => {
    expect(await checklistMessages(openItemMessages)).toEqual([]);
  });

  test('AC-3: the check reports missing, extra and empty open items', () => {
    const rows = [row(open), row(reviewed)];
    expect(openItemMessages(good, nodes)).toEqual([]);
    expect(openItemMessages(checklist(rows, 'None.'), nodes)).toEqual(['node-a: missing open item']);
    expect(openItemMessages(checklist(rows, `${bullet}\n- \`node-b\`: x`), nodes)).toEqual([
      'node-b: open item of no open node',
    ]);
    expect(openItemMessages(checklist(rows, '- `node-a`:'), nodes)).toEqual([
      'node-a: empty open item',
    ]);
    // The section ends at the next heading.
    const later = checklist(rows, `## Notes\n\n${bullet}`);
    expect(openItemMessages(later, nodes)).toEqual(['node-a: missing open item']);
  });

  test('AC-3: with no open node the section says only "None."', () => {
    const rows = [row(reviewed)];
    expect(openItemMessages(checklist(rows, 'None.'), nodes)).toEqual([]);
    expect(openItemMessages(checklist(rows, 'Nothing.'), nodes)).toEqual([
      'no open node: the section must say only "None."',
    ]);
  });
});

describe('review node status', () => {
  test('AC-4: every node is ok with a reviewer, or needs_review without one', async () => {
    const graph = await model();
    expect(graph.nodes.flatMap(statusMessages)).toEqual([]);
  });

  test('AC-4: the check reports a wrong status and a wrong reviewer', () => {
    expect(nodes.flatMap(statusMessages)).toEqual([]);
    expect(statusMessages(sample('node-c', 'withdrawn'))).toEqual([
      'node-c: status is neither ok nor needs_review',
    ]);
    expect(statusMessages(sample('node-c', 'needs_review', { reviewer: 'someone' }))).toEqual([
      'node-c: needs_review with reviewer',
    ]);
    for (const reviewer of [undefined, 'Some Name', 'someone@example.org']) {
      expect(statusMessages(sample('node-c', 'ok', { reviewer }))).toEqual(['node-c: reviewer']);
    }
  });
});

describe('review procedure page', () => {
  test('AC-8: the graph page links to the procedure page', () => {
    expect(readRepoFile('docs/graph/README.md')).toContain('review/README.md');
    expect(existsSync(repoUrl('docs/review/README.md')), 'docs/review/README.md exists').toBe(true);
  });
});
