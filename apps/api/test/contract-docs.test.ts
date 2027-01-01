// Acceptance tests of #109: the published contract of the tools, the model port, the answers and the evaluation.
//
// Layout of the examples in docs/tools/examples/, one document per schema, checked against the schema root:
//   <schema>.valid.json and at least two <schema>.invalid-<reason>.json
//   tools:  { <tool>: { parameters, result, error } }
//   model:  { events: [{ type, ... }], error: { code } }
//   answer: { select, write: [{ claims }, { insufficient: true }] }
//   case:   { case, report: { cases: [...], total } }
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadGraph } from '@ventanilla/graph-schema';
import { describe, expect, test } from 'vitest';
import { SOURCE_ERROR_CODES } from '../src/index.ts';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const VERSION = '1.0.0';
const SCHEMAS = ['tools', 'model', 'answer', 'case'] as const;
type Name = (typeof SCHEMAS)[number];

// A JSON value that the tests read and change freely.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

const read = (path: string): string => (existsSync(`${ROOT}${path}`) ? readFileSync(`${ROOT}${path}`, 'utf8') : '');
const json = (path: string): Json => {
  expect(existsSync(`${ROOT}${path}`), `missing ${path}`).toBe(true);
  return JSON.parse(read(path));
};
const schemaOf = (name: Name): Json => json(`docs/tools/${name}-${VERSION}.json`);
const validOf = (name: Name): Json => json(`docs/tools/examples/${name}.valid.json`);

async function compile(name: Name) {
  const schema = schemaOf(name);
  // Imported here so that, without the dependency, only the schema tests fail.
  const { Ajv2020 } = await import('ajv/dist/2020.js');
  return new Ajv2020({ strict: true }).compile(schema);
}

// Tries changed copies of the valid example. The unchanged one must pass, so a rejection means something.
async function trier(name: Name) {
  const validate = await compile(name);
  const valid = validOf(name);
  expect(validate(valid), `${name}.valid.json: ${JSON.stringify(validate.errors)}`).toBe(true);
  const run = (change: (doc: Json) => void): boolean => {
    const doc = structuredClone(valid);
    change(doc);
    return validate(doc) as boolean;
  };
  return {
    valid,
    accepts: (label: string, change: (doc: Json) => void) => expect(run(change), `${label} is rejected`).toBe(true),
    rejects: (label: string, change: (doc: Json) => void) => expect(run(change), `${label} is accepted`).toBe(false),
  };
}

// Every value a schema allows for the properties of this name, through local references and combinators.
function allowed(schema: Json, property: string): string[] {
  const found = new Set<string>();
  const resolve = (ref: string): Json =>
    ref
      .replace(/^#\/?/, '')
      .split('/')
      .filter(Boolean)
      .reduce((node, part) => node?.[part.replace(/~1/g, '/').replace(/~0/g, '~')], schema);
  const values = (node: Json, seen: Set<Json>): void => {
    if (!node || typeof node !== 'object' || seen.has(node)) return;
    seen.add(node);
    for (const value of [node.const, ...(node.enum ?? [])]) if (typeof value === 'string') found.add(value);
    if (typeof node.$ref === 'string') values(resolve(node.$ref), seen);
    for (const part of [...(node.anyOf ?? []), ...(node.oneOf ?? []), ...(node.allOf ?? [])]) values(part, seen);
  };
  const walk = (node: Json): void => {
    if (!node || typeof node !== 'object') return;
    values(node.properties?.[property], new Set());
    Object.values(node).forEach(walk);
  };
  walk(schema);
  return [...found].sort();
}

// One line of text, so a sentence may wrap.
const flat = (text: string) => text.replace(/\s+/g, ' ');
const readme = () => flat(read('docs/tools/README.md'));
const headings = () =>
  read('docs/tools/README.md')
    .split('\n')
    .filter((line) => /^#{2,4} /.test(line));

const TOOLS = ['search_nodes', 'get_node', 'neighbors', 'procedure_path', 'read_source'] as const;
const ERROR_CODES = ['unknown_node', 'invalid_arguments', 'budget_exhausted', ...SOURCE_ERROR_CODES];
const URL_EXAMPLE = 'https://www.example.org/page';

const entry = (extra: object = {}) => ({
  evidence_id: 'e1',
  node_id: 'used-car-transfer',
  text: 'Fragment of the source.',
  url: URL_EXAMPLE,
  last_verified: '2026-12-25',
  status: 'ok',
  causes: [],
  trust: 'untrusted',
  ...extra,
});
const error = (code: string) => ({
  code,
  ...((SOURCE_ERROR_CODES as readonly string[]).includes(code) ? { url: URL_EXAMPLE } : {}),
});

describe('the README and the changelog', () => {
  test('#109 AC-1: the README states the version and has one section per part', () => {
    expect(readme()).toContain('`1.0.0`');
    for (const topic of [/graph tools/i, /model port/i, /citations/i, /evaluation cases/i]) {
      expect(headings().filter((line) => topic.test(line)).length, `sections for ${topic}`).toBe(1);
    }
  });

  test('#109 AC-1: the README says which parts are common and which each project defines', () => {
    const text = readme();
    for (const statement of [/common/i, /each project/i, /node(s)? (and relation )?types?/i, /relation types?/i, /path tool/i]) {
      expect(text).toMatch(statement);
    }
  });

  test('#109 AC-1: the changelog has a 1.0.0 entry', () => {
    expect(read('docs/tools/CHANGELOG.md')).toMatch(/^## \[?v?1\.0\.0(?![\d.])/m);
  });
});

describe('the graph tools', () => {
  test('#109 AC-2: the schema is JSON Schema 2020-12 and defines parameters, result and error of each tool', async () => {
    expect(schemaOf('tools').$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    const { valid, rejects } = await trier('tools');
    for (const tool of TOOLS) {
      for (const part of ['parameters', 'result', 'error']) {
        expect(typeof valid[tool]?.[part], `${tool}.${part} in the example`).toBe('object');
        rejects(`a number as ${tool}.${part}`, (doc) => (doc[tool][part] = 0));
      }
    }
  });

  test('#109 AC-2: procedure_path is marked as the path tool of this project', () => {
    const marked: string[] = [];
    const walk = (node: Json): void => {
      if (!node || typeof node !== 'object') return;
      for (const [key, value] of Object.entries<Json>(node)) {
        if (/procedure_path/.test(key) && /project/i.test(value?.description ?? '')) marked.push(key);
        walk(value);
      }
    };
    walk(schemaOf('tools'));
    expect(marked.length, 'a procedure_path definition whose description says "project"').toBeGreaterThan(0);
  });

  test('#109 AC-2: the parameters are the fixed ones', async () => {
    const { accepts, rejects } = await trier('tools');
    const set = (tool: string, value: object) => (doc: Json) => (doc[tool].parameters = value);

    accepts('a query alone', set('search_nodes', { query: 'car' }));
    accepts('any types, scope and limit', set('search_nodes', { query: 'car', types: ['AnyType'], scope: 'any scope', limit: 5 }));
    rejects('a search without query', set('search_nodes', {}));
    rejects('a scope that is not a string', set('search_nodes', { query: 'car', scope: ['state'] }));

    accepts('get_node by id', set('get_node', { id: 'dgt' }));
    rejects('get_node without id', set('get_node', {}));

    accepts('neighbors by id', set('neighbors', { id: 'dgt' }));
    for (const direction of ['out', 'in']) {
      accepts(`direction ${direction}`, set('neighbors', { id: 'dgt', relation: 'any_relation', direction }));
    }
    rejects('direction both', set('neighbors', { id: 'dgt', direction: 'both' }));
    rejects('neighbors without id', set('neighbors', {}));

    const path = { procedure_id: 'used-car-transfer', answers: { 'any-variable': true, other: 'text' } };
    accepts('boolean and string answers', set('procedure_path', path));
    rejects('a number as answer', set('procedure_path', { ...path, answers: { 'any-variable': 1 } }));
    rejects('a path without answers', set('procedure_path', { procedure_id: path.procedure_id }));
    rejects('a path without procedure_id', set('procedure_path', { answers: {} }));

    accepts('read_source by node_id', set('read_source', { node_id: 'dgt' }));
    rejects('read_source without node_id', set('read_source', {}));

    for (const tool of TOOLS) {
      rejects(`an unknown argument of ${tool}`, (doc) => (doc[tool].parameters.unexpected = 'x'));
    }
  });

  test('#109 AC-2: a result needs truncated, and an evidence entry needs evidence_id', async () => {
    const { valid, rejects } = await trier('tools');
    for (const tool of TOOLS) {
      rejects(`a ${tool} result without truncated`, (doc) => delete doc[tool].result.truncated);
    }
    for (const tool of ['get_node', 'read_source']) {
      expect(valid[tool].result.evidence?.length, `${tool} evidence in the example`).toBeGreaterThan(0);
    }
    for (const tool of TOOLS.filter((name) => valid[name].result.evidence?.length)) {
      rejects(`${tool} evidence without evidence_id`, (doc) => delete doc[tool].result.evidence[0].evidence_id);
    }
  });

  test('#109 AC-2: an evidence entry has the fixed fields', async () => {
    const { accepts, rejects } = await trier('tools');
    const put = (value: object, tool = 'get_node') => (doc: Json) => (doc[tool].result.evidence = [value]);
    const without = (field: string) => {
      const copy: Record<string, unknown> = entry();
      delete copy[field];
      return copy;
    };
    const cause = { status: 'needs_review', reason: 'The page changed.' };
    const affected = (causes: object[]) => entry({ status: 'needs_review', causes });

    accepts('a full entry', put(entry({ fallback_url: URL_EXAMPLE, informative_only: true })));
    accepts('a null last_verified', put(entry({ last_verified: null })));
    accepts('a cause', put(affected([cause])));
    accepts('a cause with effective_date', put(affected([{ ...cause, effective_date: '2027-01-01' }])));
    for (const field of ['evidence_id', 'node_id', 'text', 'url', 'last_verified', 'status', 'causes']) {
      rejects(`an entry without ${field}`, put(without(field)));
    }
    accepts('get_node evidence without trust', put(without('trust')));
    rejects('read_source evidence without trust', put(without('trust'), 'read_source'));
    rejects('another trust value', put(entry({ trust: 'trusted' })));
    rejects('a text informative_only', put(entry({ informative_only: 'yes' })));
    rejects('a further field', put(entry({ title: 'x' })));
    rejects('causes with status ok', put(entry({ causes: [cause] })));
    rejects('a cause without status', put(affected([{ reason: 'x' }])));
    rejects('a cause without reason', put(affected([{ status: 'needs_review' }])));
    rejects('a last_verified that is not a date', put(entry({ last_verified: 'yesterday' })));
    rejects('an effective_date that is not YYYY-MM-DD', put(affected([{ ...cause, effective_date: '01/01/2027' }])));
  });

  test('#109 AC-2: the error codes are exactly the eight, and a reader error has the url', async () => {
    const { accepts, rejects } = await trier('tools');
    expect(allowed(schemaOf('tools'), 'code')).toEqual([...ERROR_CODES].sort());
    for (const code of ERROR_CODES) {
      accepts(code, (doc) => (doc.read_source.error = error(code)));
      accepts(`${code} with detail`, (doc) => (doc.read_source.error = { ...error(code), detail: 'More.' }));
    }
    for (const code of SOURCE_ERROR_CODES) {
      rejects(`${code} without url`, (doc) => (doc.read_source.error = { code }));
    }
    for (const tool of TOOLS) {
      rejects(`another code of ${tool}`, (doc) => (doc[tool].error = { code: 'not_found' }));
      rejects(`a further field in the error of ${tool}`, (doc) => (doc[tool].error = { ...error('invalid_arguments'), message: 'x' }));
    }
  });

  test('#109 AC-2: the README says what a reader error means', () => {
    expect(readme()).toMatch(/could not be read now/i);
    expect(readme()).toMatch(/never.{0,80}no longer exists/i);
  });
});

describe('the model port', () => {
  const eventOf = (doc: Json, type: string): Json => doc.events.find((event: Json) => event.type === type);

  test('#109 AC-3: text, tool_call and end are accepted, and no other event', async () => {
    const { valid, rejects } = await trier('model');
    for (const type of ['text', 'tool_call', 'end']) {
      expect(eventOf(valid, type) === undefined, `no ${type} event in the example`).toBe(false);
    }
    expect(allowed(schemaOf('model'), 'type')).toEqual(expect.arrayContaining(['end', 'text', 'tool_call']));
    rejects('another event', (doc) => doc.events.push({ type: 'thinking', text: 'x' }));
  });

  test('#109 AC-3: end carries tokens, cost, duration and finish reason', async () => {
    const { accepts, rejects } = await trier('model');
    const usage = ['input_tokens', 'output_tokens', 'reasoning_tokens', 'cost_eur'];
    for (const field of usage) {
      accepts(`a null ${field}`, (doc) => (eventOf(doc, 'end').usage[field] = null));
      accepts(`a zero ${field}`, (doc) => (eventOf(doc, 'end').usage[field] = 0));
      rejects(`usage without ${field}`, (doc) => delete eventOf(doc, 'end').usage[field]);
      rejects(`a text ${field}`, (doc) => (eventOf(doc, 'end').usage[field] = '1'));
    }
    for (const field of ['usage', 'duration_ms', 'finish_reason']) {
      rejects(`end without ${field}`, (doc) => delete eventOf(doc, 'end')[field]);
    }
    for (const reason of ['stop', 'tool_calls', 'length', 'content_filter']) {
      accepts(reason, (doc) => (eventOf(doc, 'end').finish_reason = reason));
    }
    rejects('another finish reason', (doc) => (eventOf(doc, 'end').finish_reason = 'error'));
  });

  test('#109 AC-3: the errors are exactly the four', async () => {
    const { accepts, rejects } = await trier('model');
    const codes = ['unavailable', 'timeout', 'rate_limited', 'invalid_output'];
    expect(allowed(schemaOf('model'), 'code')).toEqual([...codes].sort());
    for (const code of codes) accepts(code, (doc) => (doc.error.code = code));
    for (const code of ['refused', 'cancelled']) rejects(code, (doc) => (doc.error.code = code));
  });

  test('#109 AC-3: the README says who retries and what is not a model error', () => {
    const text = readme();
    expect(text).toMatch(/retr(y|ies).{0,100}caller|caller.{0,100}retr(y|ies)/i);
    expect(text).toMatch(/retr(y|ies).{0,150}count/i);
    expect(text).toMatch(/refus(al|ed).{0,200}(spending|limit)|(spending|limit).{0,200}refus(al|ed)/i);
    expect(text).toMatch(/cancell?ation.{0,150}not.{0,40}(model )?error|not.{0,60}model error.{0,150}cancel/i);
    expect(text).toMatch(/null.{0,120}not reported/i);
  });
});

describe('the answers with citations', () => {
  const FLAGS = ['needs_source', 'needs_clarification', 'high_risk'];
  const claim = { text: 'A sentence.', evidence_id: 'e1', quote: 'Fragment of the source.' };

  test('#109 AC-4: the select output has exactly the six fields', async () => {
    const { accepts, rejects } = await trier('answer');
    for (const field of ['outcome', 'ids', 'answers', ...FLAGS]) {
      rejects(`select without ${field}`, (doc) => delete doc.select[field]);
    }
    for (const field of FLAGS) rejects(`a text ${field}`, (doc) => (doc.select[field] = 'no'));
    rejects('a further field', (doc) => (doc.select.url = URL_EXAMPLE));

    const kind = (outcome: string, count: number) => (doc: Json) => {
      doc.select.outcome = outcome;
      doc.select.ids = ['dgt', 'notify-sale', 'check-vehicle', 'itv-card'].slice(0, count);
    };
    for (const count of [1, 3]) accepts(`answer with ${count} ids`, kind('answer', count));
    for (const count of [0, 4]) rejects(`answer with ${count} ids`, kind('answer', count));
    for (const outcome of ['out_of_coverage', 'not_a_procedure']) {
      accepts(`${outcome} without ids`, kind(outcome, 0));
      rejects(`${outcome} with an id`, kind(outcome, 1));
    }
    rejects('another outcome', kind('clarification', 0));
  });

  test('#109 AC-4: the write output is claims or insufficient, with claims of exactly three fields', async () => {
    const { valid, accepts, rejects } = await trier('answer');
    expect(valid.write?.some((output: Json) => output.claims?.length > 0), 'claims in the example').toBe(true);
    expect(valid.write?.some((output: Json) => output.insufficient === true), 'insufficient in the example').toBe(true);

    const write = (output: object) => (doc: Json) => (doc.write[0] = output);
    accepts('one claim', write({ claims: [claim] }));
    accepts('insufficient', write({ insufficient: true }));
    // How many claims are allowed belongs to the answer validation.
    accepts('no claims', write({ claims: [] }));
    accepts('many claims', write({ claims: Array(50).fill(claim) }));
    rejects('both forms', write({ claims: [claim], insufficient: true }));
    rejects('neither form', write({}));
    rejects('insufficient false', write({ insufficient: false }));
    rejects('a tool request', write({ tool_calls: [] }));
    rejects('a claim with url', write({ claims: [{ ...claim, url: URL_EXAMPLE }] }));
    for (const field of Object.keys(claim)) {
      const partial: Record<string, string> = { ...claim };
      delete partial[field];
      rejects(`a claim without ${field}`, write({ claims: [partial] }));
    }
  });

  test('#109 AC-4: the README says that the model never writes a URL', () => {
    const text = readme();
    expect(text).toMatch(/model never writes (a )?URL/i);
    expect(text).toMatch(/evidence_id.{0,200}session|session.{0,200}evidence_id/i);
  });
});

describe('the evaluation cases and the report', () => {
  test('#109 AC-5: a case has the fixed fields', async () => {
    const { accepts, rejects } = await trier('case');
    for (const field of ['id', 'question', 'expected', 'must_not_state']) {
      rejects(`a case without ${field}`, (doc) => delete doc.case[field]);
    }
    for (const field of ['outcome', 'procedures', 'nodes', 'sources', 'notebook']) {
      rejects(`expected without ${field}`, (doc) => delete doc.case.expected[field]);
    }
    accepts('no context', (doc) => delete doc.case.context);
    accepts('an empty context', (doc) => (doc.case.context = {}));
    accepts('no high_risk', (doc) => delete doc.case.expected.high_risk);
    accepts('high_risk', (doc) => (doc.case.expected.high_risk = true));
    rejects('a text high_risk', (doc) => (doc.case.expected.high_risk = 'yes'));
    for (const outcome of ['answer', 'clarification', 'out_of_coverage', 'not_a_procedure', 'no_source']) {
      accepts(outcome, (doc) => (doc.case.expected.outcome = outcome));
    }
    rejects('degraded_search', (doc) => (doc.case.expected.outcome = 'degraded_search'));

    const notebook = { procedure_id: 'used-car-transfer', answers: {}, steps: ['check-vehicle'] };
    accepts('a null notebook', (doc) => (doc.case.expected.notebook = null));
    accepts('a notebook', (doc) => (doc.case.expected.notebook = notebook));
    for (const field of Object.keys(notebook)) {
      const partial: Record<string, unknown> = { ...notebook };
      delete partial[field];
      rejects(`a notebook without ${field}`, (doc) => (doc.case.expected.notebook = partial));
    }
  });

  test('#109 AC-5: the example case has context with answers and earlier turns, and a notebook', async () => {
    const { valid } = await trier('case');
    expect(typeof valid.case.context?.answers).toBe('object');
    expect(valid.case.context?.messages?.length).toBeGreaterThan(0);
    expect(typeof valid.case.expected.notebook?.procedure_id).toBe('string');
  });

  test('#109 AC-5: the report gives its measures per case and in total', async () => {
    const { valid, accepts, rejects } = await trier('case');
    const perCase = ['claims_without_support', 'right_procedure', 'right_nodes', 'right_dont_know', 'calls', 'tokens', 'cost_eur'];
    const total = [...perCase, 'rescue_share', 'first_content_ms', 'answer_ms', 'provider_failures', 'left_out_by_cost_limit'];
    expect(valid.report.cases?.length, 'cases in the example report').toBeGreaterThan(0);
    for (const field of ['id', ...perCase]) {
      rejects(`a case of the report without ${field}`, (doc) => delete doc.report.cases[0][field]);
    }
    for (const field of total) rejects(`a total without ${field}`, (doc) => delete doc.report.total[field]);
    for (const measure of ['first_content_ms', 'answer_ms']) {
      for (const percentile of ['p50', 'p95']) {
        rejects(`${measure} without ${percentile}`, (doc) => delete doc.report.total[measure][percentile]);
      }
    }
    accepts('claims without support not reviewed in a case', (doc) => (doc.report.cases[0].claims_without_support = null));
    accepts('claims without support not reviewed in total', (doc) => (doc.report.total.claims_without_support = null));
  });
});

describe('the schemas and their examples', () => {
  const invalid = (name: Name): string[] => {
    const dir = `${ROOT}docs/tools/examples/`;
    const files = existsSync(dir) ? readdirSync(dir) : [];
    return files.filter((file) => file.startsWith(`${name}.invalid-`) && file.endsWith('.json'));
  };

  test.each(SCHEMAS)('#109 AC-6: %s compiles in strict mode, its valid example passes and the invalid ones fail', async (name) => {
    const validate = await compile(name);
    expect(validate(validOf(name)), JSON.stringify(validate.errors)).toBe(true);
    expect(invalid(name).length, `invalid examples of ${name}`).toBeGreaterThanOrEqual(2);
    for (const file of invalid(name)) {
      expect(validate(json(`docs/tools/examples/${file}`)), `${file} passes`).toBe(false);
    }
  });

  test('#109 AC-6: every graph node id in the valid examples exists in graph/', async () => {
    const loaded = await loadGraph(`${ROOT}graph`);
    if (!loaded.ok) throw new Error('the graph does not load');
    const known = new Set(loaded.model.nodes.map((node) => node.id));
    const [tools, answer, cases] = [validOf('tools'), validOf('answer'), validOf('case')];

    const used: unknown[] = [
      tools.get_node.parameters.id,
      tools.neighbors.parameters.id,
      tools.procedure_path.parameters.procedure_id,
      tools.read_source.parameters.node_id,
      ...answer.select.ids,
      ...cases.case.expected.procedures,
      ...cases.case.expected.nodes,
      // A source may be given as a URL.
      ...cases.case.expected.sources.filter((source: unknown) => !String(source).startsWith('http')),
      cases.case.expected.notebook?.procedure_id,
      ...(cases.case.expected.notebook?.steps ?? []),
    ];
    // Any node_id or procedure_id anywhere, and any id inside the results that return nodes.
    const walk = (node: Json, keys: string[]): void => {
      if (!node || typeof node !== 'object') return;
      for (const [key, value] of Object.entries(node)) {
        if (keys.includes(key) && typeof value === 'string') used.push(value);
        walk(value, keys);
      }
    };
    for (const name of SCHEMAS) walk(validOf(name), ['node_id', 'procedure_id']);
    for (const tool of ['search_nodes', 'get_node', 'neighbors']) walk(tools[tool].result, ['id']);

    expect(used.filter((id) => !known.has(id as string))).toEqual([]);
  });

  test('#109 AC-6: ajv is a dependency with the range of packages/graph-schema', () => {
    const api = json('apps/api/package.json');
    const schema = json('packages/graph-schema/package.json');
    expect(api.dependencies?.ajv).toBe(schema.devDependencies.ajv);
  });
});

describe('the limits', () => {
  test('#109 AC-7: at most three model calls per query, and what counts as one', () => {
    const text = readme();
    expect(text).toMatch(/(at most|no more than|maximum of) (three|3) (model )?calls.{0,40}(per|a|each) query/i);
    for (const call of [/select/i, /write/i, /rescue/i, /correction/i, /retr(y|ies).{0,40}(for )?any reason/i]) {
      expect(text).toMatch(call);
    }
  });

  test('#109 AC-7: what validation cannot detect', () => {
    const text = readme();
    for (const statement of [
      /(cannot|can not|does not) detect/i,
      /(wrongly|wrong).{0,20}deduced.{0,80}true quote/i,
      /omitted condition/i,
      /lost negation/i,
    ]) {
      expect(text).toMatch(statement);
    }
  });
});
