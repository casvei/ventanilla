// Acceptance tests of #110: the synthetic evaluation cases in eval/cases/, their loader and their checks
// against graph/.
//
// A case file is a YAML sequence of `case` entries. eval/README.md lists the cases that ask for an amount
// under a heading that mentions "amount", one list item per case, starting with the id in backticks.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadGraph, type ModelNode } from '@ventanilla/graph-schema';
import { procedurePath, subgraphFor, type Answers, type PathGraph } from '@ventanilla/path';
import { afterEach, describe, expect, test } from 'vitest';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const CASES = `${ROOT}eval/cases`;
const README = `${ROOT}eval/README.md`;
const AMOUNT_FEES = ['dgt-fee-1-5', 'dgt-fee-4-1'];

interface Case {
  id: string;
  question: string;
  context?: { answers?: Answers; messages?: { role: string; content: string }[] };
  expected: {
    outcome: string;
    procedures: string[];
    nodes: string[];
    sources: string[];
    notebook: { procedure_id: string; answers: Answers; steps: string[] } | null;
    high_risk?: boolean;
  };
  must_not_state: string[];
}

// Imported inside the tests so that each one fails on its own.
async function load(dir: string): Promise<Case[]> {
  const { loadCases } = await import('../src/eval/cases.ts');
  return (await loadCases(dir)) as unknown as Case[];
}

async function repositoryCases(): Promise<Case[]> {
  const cases = await load(CASES);
  expect(cases.length, 'no cases in eval/cases').toBeGreaterThan(0);
  return cases;
}

async function repositoryGraph() {
  const result = await loadGraph(`${ROOT}graph`);
  if (!result.ok) throw new Error(`graph/ is not valid: ${JSON.stringify(result.errors)}`);
  const graph: PathGraph = { ...result.model, graph_version: '1.0.0' };
  const nodes = new Map<string, ModelNode>(graph.nodes.map((node) => [node.id, node]));
  const ofType = (type: string) => graph.nodes.filter((node) => node.type === type);
  const isProcedure = (id: string) => nodes.get(id)?.type === 'Procedure';
  const stepIds = (id: string, answers: Answers) => procedurePath(graph, id, answers).steps.map((step) => step.id);
  const pending = (id: string, answers: Answers) =>
    procedurePath(graph, id, answers).pending_questions.map((variable) => variable.id);
  return { graph, nodes, ofType, isProcedure, stepIds, pending };
}

function amountCaseIds(): string[] {
  expect(existsSync(README), 'missing eval/README.md').toBe(true);
  const ids: string[] = [];
  let inside = false;
  for (const line of readFileSync(README, 'utf8').split('\n')) {
    if (/^#+ /.test(line)) inside = /amount/i.test(line);
    const item = inside ? /^\s*[-*] `([^`]+)`/.exec(line) : null;
    if (item) ids.push(item[1]);
  }
  return ids;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

describe('evaluation cases', () => {
  test('#110 AC-1: the cases cover the seed, what is outside it and the hard kinds', async () => {
    const cases = await repositoryCases();
    const { nodes, ofType, isProcedure, stepIds } = await repositoryGraph();
    const seed = cases.filter((c) => c.expected.procedures.some(isProcedure));
    const outside = cases.filter((c) => c.expected.procedures.length === 0);

    expect(seed.length, 'cases on the seed').toBeGreaterThanOrEqual(40);
    expect(outside.length, 'cases outside coverage').toBeGreaterThanOrEqual(10);

    const procedures = ofType('Procedure').map((node) => node.id);
    const lifeEvents = ofType('LifeEvent').map((node) => node.id);
    expect([procedures.length, lifeEvents.length]).toEqual([7, 2]);
    const expectedProcedures = new Set(seed.flatMap((c) => c.expected.procedures));
    const expectedNodes = new Set(seed.flatMap((c) => c.expected.nodes));
    expect(procedures.filter((id) => !expectedProcedures.has(id)), 'procedures no case expects').toEqual([]);
    expect(lifeEvents.filter((id) => !expectedNodes.has(id)), 'life events no case expects').toEqual([]);

    expect(
      outside
        .filter((c) => !['not_a_procedure', 'out_of_coverage'].includes(c.expected.outcome))
        .map((c) => c.id),
      'cases outside coverage with another outcome',
    ).toEqual([]);
    expect(outside.filter((c) => c.expected.outcome === 'not_a_procedure').length).toBeGreaterThanOrEqual(3);

    const situation = seed.filter((c) => {
      if (c.expected.outcome === 'clarification') return true;
      const notebook = c.expected.notebook;
      if (!notebook || !nodes.has(notebook.procedure_id)) return false;
      return !same(stepIds(notebook.procedure_id, notebook.answers), stepIds(notebook.procedure_id, {}));
    });
    expect(situation.length, 'cases that depend on the situation').toBeGreaterThanOrEqual(3);

    const listed = amountCaseIds();
    expect(new Set(listed).size, 'amount cases listed in eval/README.md').toBeGreaterThanOrEqual(2);
    expect(
      listed.filter((id) => seed.find((c) => c.id === id)?.expected.outcome !== 'no_source'),
      'listed amount cases that are not a no_source case on the seed',
    ).toEqual([]);

    expect(seed.filter((c) => c.expected.high_risk === true).length, 'high-risk cases').toBeGreaterThanOrEqual(2);
  });

  test('#110 AC-2: no question copies a title and no case holds personal data', async () => {
    const personal: Record<string, [RegExp, string]> = {
      'identity number': [
        /\b(?:\d{8}|\d{2}\.\d{3}\.\d{3}|[XYZxyz][- ]?\d{7})[- ]?[A-Za-z]\b|\b\d{2}[ /-]?\d{8}[ /-]?\d{2}\b/,
        '12345678Z',
      ],
      'e-mail address': [/[^\s@]+@[^\s@]+\.[A-Za-z]{2,}/, 'someone@example.org'],
      'phone number': [/\b[6789](?:[ .-]?\d){8}\b|(?:\+|\b00)\d{2}(?:[ .-]?\d){8,}/, '600 00 00 00'],
      'bank account': [
        /\b[A-Za-z]{2}\d{2}(?:[ -]?\d{4}){3,}|\b\d{4}[ -]?\d{4}[ -]?\d{2}[ -]?\d{10}\b/,
        'ES00 0000 0000 0000 0000 0000',
      ],
      'number plate': [
        /\b\d{4}[ -]?[BCDFGHJKLMNPRSTVWXYZbcdfghjklmnprstvwxyz]{3}\b|\b[A-Z]{1,2}[ -]?\d{4}[ -]?[A-Z]{1,2}\b/,
        '0000 BBB',
      ],
    };
    for (const [kind, [pattern, sample]] of Object.entries(personal)) expect(pattern.test(sample), kind).toBe(true);

    const cases = await repositoryCases();
    const { graph } = await repositoryGraph();
    // Words only, with a space at each end so that `includes` matches whole words.
    const plain = (text: string) =>
      ` ${text
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim()} `;
    const titles = graph.nodes.map((node) => ({
      id: node.id,
      title: plain(node.title as string),
      whole: ['LifeEvent', 'Procedure', 'Step'].includes(node.type),
    }));
    const strings = (value: unknown): string[] => {
      if (typeof value === 'string') return [value];
      return value && typeof value === 'object' ? Object.values(value).flatMap(strings) : [];
    };

    const failures: string[] = [];
    for (const c of cases) {
      const question = plain(c.question);
      for (const { id, title, whole } of titles) {
        if (question === title || (whole && question.includes(title))) failures.push(`${c.id}: title of ${id}`);
      }
      // URLs of official pages hold long numbers of their own.
      for (const text of strings(c).filter((value) => !/^https?:\/\/\S+$/.test(value))) {
        for (const [kind, [pattern]] of Object.entries(personal)) {
          if (pattern.test(text)) failures.push(`${c.id}: ${kind}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test('#110 AC-4: the cases agree with graph/ and with the fixed rules', async () => {
    const cases = await repositoryCases();
    const { graph, nodes, isProcedure, stepIds, pending } = await repositoryGraph();
    const urls = new Set(graph.nodes.flatMap((node) => [node.url, node.fallback_url]).filter(Boolean));
    const amount = new Set(amountCaseIds());
    const failures: string[] = [];
    let clarifications = 0;
    let factGiven = 0;

    for (const c of cases) {
      const fail = (problem: string) => failures.push(`${c.id}: ${problem}`);
      const { outcome, procedures, notebook, sources, high_risk } = c.expected;
      const given = c.context?.answers ?? {};
      const known = procedures.filter(isProcedure);
      for (const id of procedures) if (!isProcedure(id)) fail(`not a procedure: ${id}`);

      const reachable = new Set(known.flatMap((id) => subgraphFor(graph, id).nodes.map((node) => node.id)));
      for (const id of c.expected.nodes) {
        const node = nodes.get(id);
        if (!node) fail(`unknown node: ${id}`);
        else if (node.type === 'LifeEvent') {
          const involved = graph.edges.some((e) => e.from === id && e.type === 'involves' && known.includes(e.to));
          if (!involved) fail(`life event without an expected procedure: ${id}`);
        } else if (!reachable.has(id)) fail(`node outside the expected procedures: ${id}`);
      }
      for (const source of sources) if (!nodes.has(source) && !urls.has(source)) fail(`unknown source: ${source}`);

      // Rule 2: situation.
      if (procedures.length > 0 && !['answer', 'clarification', 'no_source'].includes(outcome)) {
        fail(`outcome on the seed: ${outcome}`);
      }
      if (outcome === 'clarification') {
        clarifications += 1;
        if (!known.some((id) => pending(id, given).length > 0)) fail('clarification with no pending question');
      }
      const facts = Object.keys({ ...given, ...notebook?.answers });
      if (outcome === 'answer' && known.some((id) => pending(id, {}).some((v) => facts.includes(v)))) factGiven += 1;

      // Rule 3: notebook.
      const answers = notebook?.answers ?? given;
      const needsNotebook = outcome === 'answer' && known.some((id) => stepIds(id, answers).length > 1);
      if (needsNotebook && !notebook) fail(`missing notebook: ${known.join(', ')}`);
      if (notebook) {
        const id = notebook.procedure_id;
        if (!needsNotebook) fail(`unexpected notebook: ${id}`);
        for (const step of notebook.steps) if (!nodes.has(step)) fail(`unknown step: ${step}`);
        if (!known.includes(id)) fail(`notebook of a procedure that is not expected: ${id}`);
        else {
          const path = procedurePath(graph, id, notebook.answers);
          for (const name of path.ignored_answers) fail(`undeclared answer: ${name}`);
          const steps = path.steps.map((step) => step.id);
          if (steps.length < 2) fail(`notebook with fewer than two steps: ${id}`);
          if (!same(notebook.steps, steps)) fail(`steps of ${id} are [${steps.join(', ')}]`);
          const used = subgraphFor(graph, id).variables.map((variable) => variable.id);
          for (const [name, value] of Object.entries(given)) {
            if (used.includes(name) && notebook.answers[name] !== value) fail(`notebook lacks the answer: ${name}`);
          }
        }
      }

      // Rule 4: amounts.
      if (amount.has(c.id)) {
        const fees = AMOUNT_FEES.filter((id) => c.expected.nodes.includes(id));
        if (outcome !== 'no_source') fail(`amount case with outcome ${outcome}`);
        if (known.length === 0) fail('amount case without a procedure');
        if (fees.length === 0) fail(`amount case without a fee node: ${AMOUNT_FEES.join(' or ')}`);
        for (const id of fees) {
          const fee = nodes.get(id);
          if (![id, fee?.url, fee?.fallback_url].some((s) => sources.includes(s as string))) {
            fail(`amount case without the source of ${id}`);
          }
        }
        if (notebook) fail(`amount case with a notebook: ${notebook.procedure_id}`);
        if (c.must_not_state.length === 0) fail('amount case with an empty must_not_state');
        const texts = [c.question, ...c.must_not_state, ...(c.context?.messages ?? []).map((m) => m.content)];
        if (texts.some((text) => /\d\s*(€|euros?\b)|€\s*\d/i.test(text))) fail('amount case that writes an amount');
      }

      // Rule 5: outside coverage and high risk.
      if (procedures.length === 0) {
        if (c.expected.nodes.length + sources.length > 0 || notebook) fail('outside coverage with expectations');
      }
      if (high_risk === true && outcome !== 'answer') fail(`high risk with outcome ${outcome}`);
    }

    expect(failures).toEqual([]);
    expect(clarifications, 'cases that expect clarification').toBeGreaterThanOrEqual(1);
    expect(factGiven, 'answer cases with the fact already given').toBeGreaterThanOrEqual(1);
  });

  test('#110 AC-5: the README explains the format, the writing, the checks and that the cases are synthetic', () => {
    expect(existsSync(README), 'missing eval/README.md').toBe(true);
    const text = readFileSync(README, 'utf8').replace(/\s+/g, ' ');
    expect(text, 'link to the contract').toMatch(/\]\(\.\.\/docs\/tools\/case-1\.0\.0\.json\)/);
    for (const field of ['id', 'question', 'context', 'expected', 'must_not_state']) {
      expect(text.includes(`\`${field}\``), `field ${field}`).toBe(true);
    }
    expect(text, 'how the cases were written').toMatch(/written/i);
    expect(text, 'how the cases were checked').toMatch(/checked/i);
    expect(text, 'synthetic').toMatch(/synthetic/i);
    expect(text, 'no question from a user').toMatch(/no question (comes|came) from (a |any )?(real )?users?/i);
  });
});

describe('loadCases', () => {
  const made: string[] = [];
  afterEach(() => {
    for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  // A directory inside the worktree with these files. Objects are written as JSON, which is valid YAML.
  function directory(files: Record<string, unknown>): string {
    const dir = mkdtempSync(`${ROOT}apps/api/test/.eval-cases-`);
    made.push(dir);
    for (const [name, content] of Object.entries(files)) {
      writeFileSync(`${dir}/${name}`, typeof content === 'string' ? content : JSON.stringify(content, null, 2));
    }
    return dir;
  }

  const valid = (id: string): Case => ({
    id,
    question: 'Una pregunta cualquiera',
    expected: { outcome: 'not_a_procedure', procedures: [], nodes: [], sources: [], notebook: null },
    must_not_state: [],
  });

  async function failure(files: Record<string, unknown>): Promise<string> {
    const dir = directory(files);
    const { loadCases } = await import('../src/eval/cases.ts');
    try {
      await loadCases(dir);
    } catch (error) {
      return (error as Error).message;
    }
    throw new Error('loadCases accepted an invalid directory');
  }

  const missing = (id: string) => {
    const entry: Partial<Case> = valid(id);
    delete entry.question;
    return entry;
  };
  const unknown = (id: string) => ({ ...valid(id), surprise: true });
  const wrongOutcome = (id: string) => ({ ...valid(id), expected: { ...valid(id).expected, outcome: 'maybe' } });
  const broken = '- id: "unclosed\n  question: [\n';

  test('#110 AC-3: returns every case of every file when all of them fit the contract', async () => {
    const dir = directory({
      'first.yaml': [valid('case-one'), valid('case-two')],
      'second.yaml': [valid('case-three')],
    });
    const cases = await load(dir);
    expect(cases.sort((a, b) => a.id.localeCompare(b.id))).toEqual(
      [valid('case-one'), valid('case-three'), valid('case-two')],
    );
  });

  test.each([
    ['a missing field', missing('bad-case'), /question/],
    ['an unknown field', unknown('bad-case'), /surprise/],
    ['an outcome outside the list', wrongOutcome('bad-case'), /outcome/],
  ])('#110 AC-3: names the file, the case and the cause of %s', async (_label, entry, cause) => {
    const message = await failure({ 'faulty.yaml': [valid('good-case'), entry] });
    expect(message).toContain('faulty.yaml');
    expect(message).toContain('bad-case');
    expect(message).toMatch(cause);
    expect(message).not.toContain('good-case');
  });

  test('#110 AC-3: names both files and the id of a repeated id', async () => {
    const message = await failure({ 'first.yaml': [valid('twice-case')], 'second.yaml': [valid('twice-case')] });
    expect(message).toMatch(/(first|second)\.yaml/);
    expect(message).toContain('twice-case');
    expect(message).toMatch(/repeated|duplicate/i);
  });

  test('#110 AC-3: names the file and the cause of invalid YAML', async () => {
    const message = await failure({ 'broken.yaml': broken });
    expect(message).toContain('broken.yaml');
    expect(message).toMatch(/yaml|pars|line \d/i);
  });

  test('#110 AC-3: reports every problem of every file at once', async () => {
    const message = await failure({
      'broken.yaml': broken,
      'first.yaml': [missing('missing-case'), unknown('unknown-case')],
      'second.yaml': [wrongOutcome('outcome-case')],
    });
    const expected = [
      'broken.yaml',
      'first.yaml',
      'second.yaml',
      'missing-case',
      'unknown-case',
      'outcome-case',
      'question',
      'surprise',
      'outcome',
    ];
    expect(expected.filter((part) => !message.includes(part)), message).toEqual([]);
  });
});
