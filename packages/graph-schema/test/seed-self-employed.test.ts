import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { loadGraph } from '../src/index';
import type { GraphModel, ModelNode } from '../src/validate';
import { readFixture, readRepoFile, repoUrl } from './helpers';
import { bullets, openSection, REVIEWER } from './review-checks';

interface Seed {
  openItems: string[];
  evidenceFile: string;
  lifeEvent: string;
  registration: string;
  prerequisites: string[];
  obligations: string[];
  group: string;
  steps: { census: string; number: string; scheme: string };
  form: { id: string; code: string };
  documents: string[];
  agencies: { tax: string; socialSecurity: string };
  articles: { id: string; norm: string; locator: string; boeId: string }[];
  variable: string;
  requirement: string;
  officialDomains: string[];
  otherWayWord: string;
}

const seed = JSON.parse(readFixture('seed-self-employed.json')) as Seed;
const GRAPH = fileURLToPath(repoUrl('graph/'));

async function model(): Promise<GraphModel> {
  const result = await loadGraph(GRAPH);
  if (!result.ok) throw new Error(`rejected: ${JSON.stringify(result.errors)}`);
  return result.model;
}

const find = (graph: GraphModel, id: string): ModelNode | undefined =>
  graph.nodes.find((node) => node.id === id);
const typeOf = (graph: GraphModel, id: string): string | undefined => find(graph, id)?.type;
const targets = (graph: GraphModel, from: string, type: string): string[] =>
  graph.edges.filter((edge) => edge.from === from && edge.type === type).map((edge) => edge.to);
const text = (node: ModelNode, field: string): string => {
  const value = node[field];
  return typeof value === 'string' ? value : '';
};

// The node ids reachable from `start` by following outgoing edges, `start` included.
function reachable(graph: GraphModel, start: string): ModelNode[] {
  const seen = new Set([start]);
  // A Set visits the items added while it is being iterated.
  for (const id of seen) {
    for (const edge of graph.edges) if (edge.from === id) seen.add(edge.to);
  }
  return graph.nodes.filter((node) => seen.has(node.id));
}

test('T23 AC-1: the graph is valid and holds the pinned procedures and prerequisites', async () => {
  const graph = await model();
  const { registration, prerequisites, obligations } = seed;

  expect(typeOf(graph, seed.lifeEvent)).toBe('LifeEvent');
  expect(targets(graph, seed.lifeEvent, 'involves')).toContain(registration);
  for (const id of [registration, ...prerequisites, ...obligations]) {
    expect(typeOf(graph, id), id).toBe('Procedure');
  }

  const group = graph.edges
    .filter((e) => e.from === registration && e.type === 'requires' && e.one_of === seed.group)
    .map((e) => e.to);
  expect(group.sort()).toEqual([...prerequisites].sort());
  for (const id of prerequisites) {
    const others = targets(graph, id, 'requires').filter((to) => prerequisites.includes(to));
    expect(others, id).toEqual([]);
    const steps = targets(graph, id, 'has_step');
    expect(steps.length, id).toBeGreaterThan(0);
  }
});

test('T23 AC-1: the registration holds its steps, form, documents, channels and pages', async () => {
  const graph = await model();
  const { census, number, scheme } = seed.steps;
  const steps = [census, number, scheme];

  expect(targets(graph, seed.registration, 'has_step')).toEqual(expect.arrayContaining(steps));
  expect(targets(graph, number, 'precedes')).toContain(scheme);
  for (const step of steps) {
    expect(typeOf(graph, step), step).toBe('Step');
    for (const [relation, type] of [
      ['via', 'Channel'],
      ['done_at', 'OfficialPage'],
    ] as const) {
      const found = targets(graph, step, relation).map((id) => typeOf(graph, id));
      expect(found, `${step} ${relation}`).toContain(type);
    }
  }

  expect(targets(graph, census, 'requires')).toContain(seed.form.id);
  expect(typeOf(graph, seed.form.id)).toBe('FormOrFee');
  expect(find(graph, seed.form.id)?.code).toBe(seed.form.code);
  expect(targets(graph, scheme, 'requires')).toEqual(expect.arrayContaining(seed.documents));
  for (const id of seed.documents) expect(typeOf(graph, id), id).toBe('Document');
});

test('T23 AC-1: the procedures hold their agencies, articles and norms', async () => {
  const graph = await model();
  const { tax, socialSecurity } = seed.agencies;

  expect(targets(graph, seed.registration, 'competence_of')).toEqual(
    expect.arrayContaining([tax, socialSecurity]),
  );
  for (const id of seed.obligations) {
    expect(targets(graph, id, 'competence_of'), id).toContain(tax);
  }
  expect(typeOf(graph, tax)).toBe('Agency');
  expect(typeOf(graph, socialSecurity)).toBe('Agency');

  for (const { id, norm, locator, boeId } of seed.articles) {
    expect(targets(graph, seed.registration, 'regulated_by'), id).toContain(id);
    expect(typeOf(graph, id), id).toBe('Article');
    expect(find(graph, id)?.locator, id).toBe(locator);
    expect(targets(graph, id, 'part_of'), id).toEqual([norm]);
    expect(typeOf(graph, norm), norm).toBe('Norm');
    expect(find(graph, norm)?.boe_id, norm).toBe(boeId);
  }
});

test('T23 AC-2: a step applies on a declared variable and the registration triggers obligations', async () => {
  const graph = await model();

  expect(targets(graph, seed.steps.number, 'applies_if')).toContain(seed.requirement);
  expect(typeOf(graph, seed.requirement)).toBe('Requirement');
  expect(find(graph, seed.requirement)?.condition).toEqual({
    op: 'equals',
    var: seed.variable,
    value: false,
  });
  const variable = graph.variables.find((candidate) => candidate.id === seed.variable);
  expect(variable?.type).toBe('boolean');
  expect(variable?.question).toMatch(/^¿.+\?$/);
  expect(targets(graph, seed.registration, 'triggers_obligation')).toEqual(
    expect.arrayContaining(seed.obligations),
  );
});

const isOfficial = (url: string): boolean => {
  const { protocol, hostname } = new URL(url);
  return (
    protocol === 'https:' &&
    seed.officialDomains.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`))
  );
};

// The node rules that `node` breaks.
function brokenRules(node: ModelNode): string[] {
  const url = text(node, 'url');
  const fallback = text(node, 'fallback_url');
  const needsFallback = node.type === 'Procedure' || node.type === 'OfficialPage';
  const rules: [string, boolean][] = [
    ['status', node.status === 'ok' || node.status === 'needs_review'],
    [
      'reviewer',
      node.status === 'ok'
        ? REVIEWER.test(text(node, 'reviewer'))
        : text(node, 'reviewer').trim() === '',
    ],
    ['last_verified', /^\d{4}-\d{2}-\d{2}$/.test(text(node, 'last_verified'))],
    ['scope', node.scope === 'state'],
    ['url host', url !== '' && isOfficial(url)],
    ['locator', text(node, 'locator').trim() !== ''],
    ['fallback_url present', !needsFallback || fallback !== ''],
    [
      'fallback_url official, distinct and not a home page',
      fallback === '' ||
        (isOfficial(fallback) && fallback !== url && !['', '/'].includes(new URL(fallback).pathname)),
    ],
  ];
  return rules.filter(([, holds]) => !holds).map(([rule]) => `${node.id}: ${rule}`);
}

test('T23 AC-3: every node reachable from the life event meets the node rules', async () => {
  const graph = await model();
  const nodes = reachable(graph, seed.lifeEvent);

  expect(nodes.map((node) => node.id)).toEqual(
    expect.arrayContaining([seed.lifeEvent, seed.registration, ...seed.obligations]),
  );
  expect(nodes.flatMap(brokenRules)).toEqual([]);
});

function evidence(): string {
  const found = existsSync(repoUrl(seed.evidenceFile));
  expect(found, `${seed.evidenceFile} exists`).toBe(true);
  return readRepoFile(seed.evidenceFile);
}

const rows = (content: string): string[] =>
  content.split('\n').filter((line) => line.startsWith('| https'));
const rowUrl = (row: string): string => row.split('|')[1]!.trim();

test('T23 AC-4: the evidence table lists every url and fallback_url of the graph', async () => {
  const graph = await model();
  const listed = rows(evidence()).map(rowUrl);

  // Distinct locators per url; a fallback_url has no locator of its own and needs one row.
  const locators = new Map<string, Set<string>>();
  const fallbacks: string[] = [];
  for (const node of reachable(graph, seed.lifeEvent)) {
    const url = text(node, 'url');
    locators.set(url, (locators.get(url) ?? new Set()).add(text(node, 'locator')));
    if (text(node, 'fallback_url') !== '') fallbacks.push(text(node, 'fallback_url'));
  }

  expect(locators.size).toBeGreaterThan(0);
  expect([...locators.keys(), ...fallbacks].filter((url) => !listed.includes(url))).toEqual([]);
  const short = [...locators].filter(
    ([url, found]) => listed.filter((candidate) => candidate === url).length < found.size,
  );
  expect(short.map(([url]) => url)).toEqual([]);
});

test('T23 AC-5: the command line validates the graph and reports the life event', async () => {
  const graph = await model();
  expect(typeOf(graph, seed.lifeEvent)).toBe('LifeEvent');

  const entry = fileURLToPath(repoUrl('packages/graph-schema/bin/graph.ts'));
  const result = spawnSync(process.execPath, [entry, 'validate', GRAPH], { encoding: 'utf8' });
  expect(result.status).toBe(0);
  // The total is not pinned: other life events share the directory.
  expect(result.stdout).toMatch(/— [1-9]\d* life events, .* 0 errors\n$/);
});

test('T23 AC-6: every evidence row records status 200, the locator found and a date', () => {
  const found = rows(evidence());

  expect(found.length).toBeGreaterThan(0);
  const bad = found.filter(
    (row) => !/^\| https:\/\/[^ |]+ \|[^|]+\| 200 \| found \| \d{4}-\d{2}-\d{2} \|$/.test(row),
  );
  expect(bad).toEqual([]);
});

test('T23 AC-7: the evidence and the descriptions state the identification accepted', async () => {
  const section = /^## Identification accepted$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(evidence());
  expect(section !== null, 'section "## Identification accepted"').toBe(true);
  expect(section?.[1]).toMatch(/https:\/\//);

  const graph = await model();
  const descriptions = reachable(graph, seed.registration).map((node) => text(node, 'description'));
  expect(descriptions.join('\n').toLowerCase()).toContain(seed.otherWayWord);
});

test('T23 AC-6: the fixed open items stay needs_review and are open items', async () => {
  const graph = await model();
  const file = `docs/review/${seed.lifeEvent}.md`;
  expect(seed.openItems.length).toBeGreaterThan(0);
  for (const id of seed.openItems) {
    const node = graph.nodes.find((candidate) => candidate.id === id);
    expect(node?.status, id).toBe('needs_review');
    expect(node?.reviewer ?? '', id).toBe('');
  }

  expect(existsSync(repoUrl(file)), `${file} exists`).toBe(true);
  const listed = bullets(openSection(readRepoFile(file)) ?? '').map((bullet) => bullet.id);
  expect(listed).toEqual(expect.arrayContaining(seed.openItems));
});
