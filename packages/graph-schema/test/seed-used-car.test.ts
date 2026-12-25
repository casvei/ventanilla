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
  sharedEvidenceFile: string;
  evidenceSections: string[];
  lifeEvent: string;
  otherLifeEvent: string;
  transfer: string;
  insurance: string;
  insuranceStep: string;
  group: string;
  identification: string[];
  steps: string[];
  stepsWithChannel: string[];
  precedes: [string, string][];
  requires: Record<string, string[]>;
  forms: Record<string, string | null>;
  notReused: string;
  agency: string;
  unlinkedAgency: string;
  conditions: { step: string; variable: string; requirement: string }[];
  articles: Record<string, { id: string; norm: string; locator: string; boeId: string }[]>;
  deadlines: Record<string, string>;
  descriptions: Record<string, string[]>;
  feeAmount: string;
  officialDomains: string[];
}

const seed = JSON.parse(readFixture('seed-used-car.json')) as Seed;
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
const text = (node: ModelNode | undefined, field: string): string => {
  const value = node?.[field];
  return typeof value === 'string' ? value : '';
};

// The nodes reachable from `start` by following outgoing edges, `start` included.
function reachable(graph: GraphModel, start: string): ModelNode[] {
  const seen = new Set([start]);
  // A Set visits the items added while it is being iterated.
  for (const id of seen) {
    for (const edge of graph.edges) if (edge.from === id) seen.add(edge.to);
  }
  return graph.nodes.filter((node) => seen.has(node.id));
}

test('T24 AC-1: the graph is valid and holds the life event, procedures and steps', async () => {
  const graph = await model();

  expect(typeOf(graph, seed.lifeEvent)).toBe('LifeEvent');
  expect(targets(graph, seed.lifeEvent, 'involves')).toEqual(
    expect.arrayContaining([seed.transfer, seed.insurance]),
  );
  expect(typeOf(graph, seed.transfer)).toBe('Procedure');
  expect(typeOf(graph, seed.insurance)).toBe('Procedure');
  expect(targets(graph, seed.transfer, 'has_step')).toEqual(expect.arrayContaining(seed.steps));
  expect(targets(graph, seed.insurance, 'has_step')).toContain(seed.insuranceStep);
  for (const step of [...seed.steps, seed.insuranceStep]) {
    expect(typeOf(graph, step), step).toBe('Step');
  }
  for (const [from, to] of seed.precedes) {
    expect(targets(graph, from, 'precedes'), from).toContain(to);
  }
  for (const step of [...targets(graph, seed.transfer, 'has_step'), seed.insuranceStep]) {
    const pages = targets(graph, step, 'done_at').map((id) => typeOf(graph, id));
    expect(pages, step).toContain('OfficialPage');
  }
  for (const step of seed.stepsWithChannel) {
    const channels = targets(graph, step, 'via').map((id) => typeOf(graph, id));
    expect(channels, step).toContain('Channel');
  }
});

test('T24 AC-1: the steps require their documents and forms', async () => {
  const graph = await model();

  for (const [step, required] of Object.entries(seed.requires)) {
    expect(targets(graph, step, 'requires'), step).toEqual(expect.arrayContaining(required));
    for (const id of required) {
      expect(typeOf(graph, id), id).toBe(id in seed.forms ? 'FormOrFee' : 'Document');
    }
  }
  for (const [id, code] of Object.entries(seed.forms)) {
    expect(find(graph, id)?.code, id).toBe(code ?? undefined);
  }
  expect(reachable(graph, seed.lifeEvent).map((node) => node.id)).not.toContain(seed.notReused);
});

test('T24 AC-1: the transfer accepts either identification', async () => {
  const graph = await model();

  const group = graph.edges
    .filter((e) => e.from === seed.transfer && e.type === 'requires' && e.one_of === seed.group)
    .map((e) => e.to);
  expect(group.sort()).toEqual([...seed.identification].sort());
});

test('T24 AC-1: the conditional steps depend on declared boolean variables', async () => {
  const graph = await model();

  for (const { step, variable, requirement } of seed.conditions) {
    expect(targets(graph, step, 'applies_if'), step).toContain(requirement);
    expect(typeOf(graph, requirement), requirement).toBe('Requirement');
    expect(find(graph, requirement)?.condition, requirement).toEqual({
      op: 'equals',
      var: variable,
      value: true,
    });
    const declared = graph.variables.find((candidate) => candidate.id === variable);
    expect(declared?.type, variable).toBe('boolean');
    expect(declared?.question, variable).toMatch(/^¿.+\?$/);
  }
});

test('T24 AC-1: the procedures hold their agency, articles and norms', async () => {
  const graph = await model();

  expect(targets(graph, seed.transfer, 'competence_of')).toContain(seed.agency);
  expect(targets(graph, seed.transfer, 'competence_of')).not.toContain(seed.unlinkedAgency);
  expect(typeOf(graph, seed.agency)).toBe('Agency');
  for (const [procedure, articles] of Object.entries(seed.articles)) {
    for (const { id, norm, locator, boeId } of articles) {
      expect(targets(graph, procedure, 'regulated_by'), id).toContain(id);
      expect(typeOf(graph, id), id).toBe('Article');
      expect(find(graph, id)?.locator, id).toBe(locator);
      expect(targets(graph, id, 'part_of'), id).toEqual([norm]);
      expect(typeOf(graph, norm), norm).toBe('Norm');
      expect(find(graph, norm)?.boe_id, norm).toBe(boeId);
    }
  }
});

test('T24 AC-2: both life events reach the same identification nodes, not duplicated', async () => {
  const graph = await model();
  const sharedBy = (lifeEvent: string): string[] =>
    reachable(graph, lifeEvent)
      .map((node) => node.id)
      .filter((id) => seed.identification.includes(id))
      .sort();

  const expected = [...seed.identification].sort();
  expect(sharedBy(seed.otherLifeEvent)).toEqual(expected);
  expect(sharedBy(seed.lifeEvent)).toEqual(expected);
  for (const id of seed.identification) {
    expect(typeOf(graph, id), id).toBe('Procedure');
    for (const field of ['url', 'title']) {
      const same = graph.nodes.filter(
        (node) => node.type === 'Procedure' && node[field] === find(graph, id)?.[field],
      );
      expect(same.map((node) => node.id), `${id} ${field}`).toEqual([id]);
    }
  }
});

const isOfficial = (url: string): boolean => {
  const { hostname } = new URL(url);
  return seed.officialDomains.some(
    (domain) => hostname === domain || hostname.endsWith(`.${domain}`),
  );
};

const isRow = (line: string): boolean => line.startsWith('| https');
const cells = (row: string): string[] =>
  row
    .split('|')
    .slice(1, -1)
    .map((cell) => cell.trim());
const rows = (content: string): string[] => content.split('\n').filter(isRow);
const prose = (content: string): string =>
  content
    .split('\n')
    .filter((line) => !isRow(line))
    .join('\n');

function evidence(): string {
  const found = existsSync(repoUrl(seed.evidenceFile));
  expect(found, `${seed.evidenceFile} exists`).toBe(true);
  return readRepoFile(seed.evidenceFile);
}

// The node rules that `node` breaks. `reasons` is the evidence text outside the tables.
function brokenRules(node: ModelNode, reasons: string): string[] {
  const url = text(node, 'url');
  const fallback = text(node, 'fallback_url');
  const needsFallback = node.type === 'Procedure' || node.type === 'OfficialPage';
  const allowed = (pointer: string): boolean =>
    pointer.startsWith('https://') &&
    (isOfficial(pointer) || reasons.includes(new URL(pointer).hostname));
  const prosaic = ['title', 'description', 'deadline_text'].map((field) => text(node, field));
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
    ['url', allowed(url)],
    ['locator', text(node, 'locator').trim() !== ''],
    ['locator "page" without a reason', node.locator !== 'page' || reasons.includes(url)],
    ['fallback_url present', !needsFallback || fallback !== ''],
    [
      'fallback_url official, distinct and not a home page',
      fallback === '' ||
        (allowed(fallback) && fallback !== url && new URL(fallback).pathname !== '/'),
    ],
    ['fee amount', !new RegExp(seed.feeAmount, 'i').test(prosaic.join('\n'))],
  ];
  return rules.filter(([, holds]) => !holds).map(([rule]) => `${node.id}: ${rule}`);
}

test('T24 AC-3: every node reachable from the life event meets the node rules', async () => {
  const graph = await model();
  const nodes = reachable(graph, seed.lifeEvent);
  const reasons = existsSync(repoUrl(seed.evidenceFile))
    ? prose(readRepoFile(seed.evidenceFile))
    : '';

  expect(nodes.map((node) => node.id)).toEqual(
    expect.arrayContaining([seed.lifeEvent, seed.transfer, seed.insurance]),
  );
  expect(nodes.flatMap((node) => brokenRules(node, reasons))).toEqual([]);
});

test('T24 AC-3: deadlines and descriptions state what the rules ask for', async () => {
  const graph = await model();

  for (const [id, pattern] of Object.entries(seed.deadlines)) {
    expect(text(find(graph, id), 'deadline_text'), id).toMatch(new RegExp(pattern, 'i'));
  }
  for (const [id, patterns] of Object.entries(seed.descriptions)) {
    for (const pattern of patterns) {
      expect(text(find(graph, id), 'description'), id).toMatch(new RegExp(pattern, 'i'));
    }
  }
});

test('T24 AC-4: the command line validates the graph and reports both life events', () => {
  const entry = fileURLToPath(repoUrl('packages/graph-schema/bin/graph.ts'));
  const result = spawnSync(process.execPath, [entry, 'validate', GRAPH], { encoding: 'utf8' });

  expect(result.status).toBe(0);
  expect(result.stdout).toMatch(/— \d+ life events, .* 0 errors\n$/);
  // A lower bound: the total is not pinned, later life events share the directory.
  const count = Number(/— (\d+) life events/.exec(result.stdout)?.[1]);
  expect(count).toBeGreaterThanOrEqual(2);
});

test('T24 AC-5: the evidence tables list every url and fallback_url of the life event', async () => {
  const graph = await model();
  const listed = [...rows(evidence()), ...rows(readRepoFile(seed.sharedEvidenceFile))].map(
    (row) => cells(row)[0]!,
  );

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

test('T24 AC-5: every new evidence row is well formed and repeats no pair', () => {
  const found = rows(evidence());
  const pair = (row: string): string => cells(row).slice(0, 2).join(' ');

  expect(found.length).toBeGreaterThan(0);
  const bad = found.filter(
    (row) => !/^\| https:\/\/[^ |]+ \|[^|]+\| 200 \| found \| \d{4}-\d{2}-\d{2} \|$/.test(row),
  );
  expect(bad).toEqual([]);
  const seen = rows(readRepoFile(seed.sharedEvidenceFile)).map(pair);
  const repeated = found.map(pair).filter((key) => seen.push(key) > seen.indexOf(key) + 1);
  expect(repeated).toEqual([]);
});

test('T24 AC-6: the evidence file records the e-office and the identification accepted', () => {
  const content = evidence();

  for (const title of seed.evidenceSections) {
    const section = new RegExp(`^## ${title}$([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm').exec(content);
    expect(section !== null, `section "## ${title}"`).toBe(true);
    expect(section?.[1], title).toMatch(/https:\/\//);
  }
});

test('T24 AC-6: the fixed open items stay needs_review and are open items', async () => {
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
