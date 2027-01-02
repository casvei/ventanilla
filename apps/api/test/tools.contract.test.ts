// Acceptance tests of #113: the five graph tools and the evidence and trace of a session.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadGraph, parseVocabulary, type ModelEdge, type ModelNode } from '@ventanilla/graph-schema';
import { procedurePath, type PathGraph } from '@ventanilla/path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, test, vi } from 'vitest';
import { createMemorySourceCache } from '../src/adapters/memory/source-cache.ts';
import {
  contentHash,
  createMemoryGraph,
  createMemoryObservations,
  createMemorySearch,
  createReadSource,
  SOURCE_ERROR_CODES,
  type ClockPort,
  type GraphPort,
  type SearchOptions,
  type SearchPort,
  type SourceError,
  type SourcePointer,
  type SourceText,
} from '../src/index.ts';

// Lets a test see what reaches `procedurePath`; it still runs the real one.
vi.mock('@ventanilla/path', async (original) => {
  const real = await original<typeof import('@ventanilla/path')>();
  return { ...real, procedurePath: vi.fn(real.procedurePath) };
});

// A JSON value that the tests read freely.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

interface Session {
  call(name: string, args: unknown): Promise<Json>;
  evidence(id: string): Json;
  trace(): Json[];
}

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const START = Date.parse('2026-03-02T12:00:00.000Z');
const TIMEOUT = 3000;

// --- contract ---

const ajv = new Ajv2020({ strict: true });
ajv.addSchema(JSON.parse(readFileSync(`${ROOT}docs/tools/tools-1.0.0.json`, 'utf8')), 'tools');

function assertPart(part: string, value: unknown): void {
  const validate = ajv.getSchema(`tools#/$defs/${part}`)!;
  expect(validate(value), `${part}: ${JSON.stringify(validate.errors)}`).toBe(true);
}

// --- graph ---

const vocabulary = parseVocabulary(readFileSync(`${ROOT}graph/vocabulary.yaml`, 'utf8'));
if (!vocabulary.ok) throw new Error('the vocabulary does not parse');
const DIRECTIONS = Object.fromEntries(
  vocabulary.registry.relation_types.map((type) => [type.name, type.propagation]),
);

async function repositoryGraph(): Promise<PathGraph> {
  const loaded = await loadGraph(`${ROOT}graph`);
  if (!loaded.ok) throw new Error('the repository graph does not load');
  return { ...loaded.model, graph_version: vocabulary.ok ? vocabulary.registry.graph_version : '' };
}

const node = (id: string, type: string, extra: Record<string, unknown> = {}): ModelNode => ({
  id,
  type,
  title: `Title of ${id}`,
  description: `Description of ${id}`,
  url: `https://pages.example/${id}`,
  locator: `heading:${id}`,
  scope: 'state',
  status: 'ok',
  last_verified: '2026-01-10',
  ...extra,
});

const edge = (from: string, type: string, to: string): ModelEdge => ({ from, type, to });

const graphOf = (nodes: ModelNode[], edges: ModelEdge[] = [], variables: Json[] = []): PathGraph => ({
  graph_version: '1.0.0',
  nodes,
  edges,
  variables,
});

// The text of the evidence of a node of the graph.
const nodeText = (found: ModelNode): string =>
  [found.title, found.description, found.deadline_text, found.code]
    .filter((value) => typeof value === 'string' && value !== '')
    .join('\n');

// Lines of 99 characters, exactly `length` characters in all, not ending in a line break.
function linesOf(length: number): string {
  const text = `${'a'.repeat(99)}\n`.repeat(Math.ceil(length / 100) + 1).slice(0, length);
  return text.endsWith('\n') ? `${text.slice(0, -1)}a` : text;
}

// A node whose evidence text has exactly `length` characters.
const sized = (id: string, type: string, length: number): ModelNode =>
  node(id, type, { title: 'T', description: linesOf(length - 2) });

const endsAtLine = (original: string, text: string): boolean =>
  original.startsWith(text) &&
  (text.length === original.length || text.endsWith('\n') || original[text.length] === '\n');

// --- world ---

function manualClock() {
  let now = START;
  const timers = new Set<{ at: number; fire: () => void }>();
  const clock: ClockPort = {
    now: () => new Date(now),
    sleep: (ms, signal) =>
      new Promise<void>((resolve, reject) => {
        if (signal?.aborted) return reject(signal.reason);
        const timer = {
          at: now + ms,
          fire: () => {
            signal?.removeEventListener('abort', abort);
            resolve();
          },
        };
        const abort = () => {
          timers.delete(timer);
          reject(signal!.reason);
        };
        timers.add(timer);
        signal?.addEventListener('abort', abort, { once: true });
      }),
  };
  return {
    clock,
    pending: () => timers.size,
    advance(ms: number) {
      now += ms;
      for (const timer of [...timers].sort((a, b) => a.at - b.at)) {
        if (timer.at > now) continue;
        timers.delete(timer);
        timer.fire();
      }
    },
  };
}

// Lets every pending promise run. No real time passes.
async function flush(): Promise<void> {
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
}

type Reader = (pointer: SourcePointer) => Promise<SourceText | SourceError>;

const sourceText = (pointer: SourcePointer, text = `text of ${pointer.url}`): SourceText => ({
  ok: true,
  trust: 'untrusted',
  text,
  url: `${pointer.url}#read`,
  fetched_at: new Date(START).toISOString(),
  from_cache: false,
  content_hash: contentHash(text),
});

async function world(
  graph: PathGraph,
  options: { reader?: Reader; graphPort?: (real: GraphPort) => GraphPort } = {},
) {
  const { createTools } = await import('../src/app/tools/index.ts');
  const memory = createMemoryGraph();
  await memory.loadGraph(graph, DIRECTIONS);
  const time = manualClock();
  // What the next call costs: the first graph, search or reader operation moves the clock.
  let cost = 0;
  const spend = () => {
    const ms = cost;
    cost = 0;
    if (ms) time.advance(ms);
  };
  const searches: { query: string; options: SearchOptions }[] = [];
  const memorySearch = createMemorySearch(memory);
  const search: SearchPort = {
    async search(query, searchOptions) {
      spend();
      searches.push({ query, options: { ...searchOptions } });
      return memorySearch.search(query, searchOptions);
    },
  };
  const port: GraphPort = {
    getNode: async (id) => (spend(), memory.getNode(id)),
    neighbors: async (id, relation, direction) => (spend(), memory.neighbors(id, relation, direction)),
    nodesOfType: async (type) => (spend(), memory.nodesOfType(type)),
    subgraph: async (id) => (spend(), memory.subgraph(id)),
    statusOf: async (id) => (spend(), memory.statusOf(id)),
    loadGraph: (next, directions) => memory.loadGraph(next, directions),
    variables: async () => (spend(), memory.variables()),
  };
  const reader: Reader = options.reader ?? (async (pointer) => sourceText(pointer));
  const readSource = createReadSource({
    graph: memory,
    cache: createMemorySourceCache(),
    openReader: (proceed) => ({
      async read(pointer) {
        spend();
        await proceed();
        return reader(pointer);
      },
    }),
    clock: time.clock,
    ttlSeconds: 60,
  });
  const tools = createTools({
    graph: options.graphPort ? options.graphPort(port) : port,
    search,
    readSource,
    clock: time.clock,
    sourceTimeoutMs: TIMEOUT,
  }) as unknown as { openSession(): Session };
  return {
    tools,
    session: tools.openSession(),
    memory,
    time,
    searches,
    costs(ms: number) {
      cost = ms;
    },
  };
}

type World = Awaited<ReturnType<typeof world>>;

// Calls a tool, checks the shape against the contract and returns the result.
async function ok(session: Session, name: string, args: unknown): Promise<Json> {
  const out = await session.call(name, args);
  expect(out.ok, `${name}: ${JSON.stringify(out.error)}`).toBe(true);
  assertPart(`${name}_result`, out.result);
  return out.result;
}

async function failed(session: Session, name: string, args: unknown, code: string): Promise<Json> {
  const out = await session.call(name, args);
  expect(out.ok, `${name} ${code}`).toBe(false);
  assertPart('error', out.error);
  expect(out.error.code, `${name}: ${JSON.stringify(out.error)}`).toBe(code);
  return out.error;
}

const idsOf = (evidence: Json[]): string[] => evidence.map((entry) => entry.node_id);
const charactersOf = (evidence: Json[]): number =>
  evidence.reduce((sum, entry) => sum + entry.text.length, 0);
const withoutIds = (result: Json): Json => ({
  ...result,
  evidence: result.evidence.map((entry: Json) => ({ ...entry, evidence_id: undefined })),
});

async function observe(
  memory: World['memory'],
  id: string,
  status: 'needs_review' | 'link_degraded' | 'unverifiable',
  cause: string,
  effective_date?: string,
): Promise<void> {
  const found = (await memory.getNode(id))!;
  await createMemoryObservations(memory).record({
    node: id,
    pointer: { url: found.url as string, locator: found.locator as string },
    status,
    cause,
    reason: cause,
    ...(effective_date ? { effective_date } : {}),
    observed_at: new Date(START),
  });
}

describe('AC-1: results and errors follow the contract', () => {
  const PROCEDURE = 'clave-registration';

  test('#113 AC-1: every tool returns a valid result on the repository graph', async () => {
    const graph = await repositoryGraph();
    const { session, memory } = await world(graph);
    const procedure = (await memory.getNode(PROCEDURE))!;
    const args = {
      search_nodes: { query: procedure.title as string, limit: 20 },
      get_node: { id: PROCEDURE },
      neighbors: { id: PROCEDURE },
      procedure_path: { procedure_id: PROCEDURE, answers: {} },
      read_source: { node_id: PROCEDURE },
    };
    for (const [name, given] of Object.entries(args)) assertPart(`${name}_parameters`, given);

    const searched = await ok(session, 'search_nodes', args.search_nodes);
    expect(searched.nodes.map((found: Json) => found.id)).toContain(PROCEDURE);
    const got = await ok(session, 'get_node', args.get_node);
    expect(got.node).toEqual({
      id: PROCEDURE,
      type: procedure.type,
      title: procedure.title,
      scope: procedure.scope,
      status: procedure.status,
    });
    expect(idsOf(got.evidence)).toEqual([PROCEDURE]);
    const near = await ok(session, 'neighbors', args.neighbors);
    expect(near.neighbors.length).toBeGreaterThan(0);
    const path = await ok(session, 'procedure_path', args.procedure_path);
    const notebook = procedurePath(await memory.subgraph(PROCEDURE), PROCEDURE, {});
    expect(path.procedure_id).toBe(PROCEDURE);
    expect(path.steps).toEqual(notebook.steps.map((step) => step.id));
    expect(path.pending_questions).toEqual(notebook.pending_questions.map((variable) => variable.id));
    const source = await ok(session, 'read_source', args.read_source);
    expect(idsOf(source.evidence)).toEqual([PROCEDURE]);
  });

  test('#113 AC-1: arguments that do not fit the parameters are invalid_arguments, without their values', async () => {
    const { session } = await world(await repositoryGraph());
    const secret = 'zq7marker';
    const cases: Record<string, unknown[]> = {
      search_nodes: [
        {},
        { query: 7 },
        { query: secret, types: secret },
        { query: secret, types: [7] },
        { query: secret, scope: 7 },
        { query: secret, limit: 0 },
        { query: secret, limit: 1.5 },
        { query: secret, limit: '3' },
        { query: secret, [secret]: secret },
      ],
      get_node: [{}, { id: 7 }, { id: PROCEDURE, extra: secret }],
      neighbors: [{}, { id: PROCEDURE, direction: secret }, { id: PROCEDURE, relation: 7 }, { id: PROCEDURE, extra: 1 }],
      procedure_path: [
        { procedure_id: PROCEDURE },
        { answers: {} },
        { procedure_id: PROCEDURE, answers: [] },
        { procedure_id: PROCEDURE, answers: { [secret]: 7 } },
        { procedure_id: PROCEDURE, answers: {}, extra: secret },
      ],
      read_source: [{}, { node_id: 7 }, { node_id: PROCEDURE, extra: secret }],
    };
    for (const [name, invalid] of Object.entries(cases)) {
      for (const args of [...invalid, null, secret, []]) {
        const error = await failed(session, name, args, 'invalid_arguments');
        expect(String(error.detail ?? ''), `${name} ${JSON.stringify(args)}`).not.toContain(secret);
      }
    }
  });

  test('#113 AC-1: an unknown id is unknown_node, and what is not a procedure is invalid_arguments', async () => {
    const { session } = await world(await repositoryGraph());
    const id = 'no-such-node';
    await failed(session, 'get_node', { id }, 'unknown_node');
    await failed(session, 'neighbors', { id }, 'unknown_node');
    await failed(session, 'procedure_path', { procedure_id: id, answers: {} }, 'unknown_node');
    await failed(session, 'read_source', { node_id: id }, 'unknown_node');
    await failed(session, 'procedure_path', { procedure_id: 'aeat', answers: {} }, 'invalid_arguments');
  });

  test('#113 AC-1: each of the five reader errors keeps its code and the url of the reader', async () => {
    const graph = await repositoryGraph();
    for (const code of SOURCE_ERROR_CODES) {
      const url = `https://reader.example/${code.replaceAll('_', '-')}`;
      const { session } = await world(graph, {
        reader: async () => ({ ok: false, code, url, detail: 'down' }),
      });
      const error = await failed(session, 'read_source', { node_id: PROCEDURE }, code);
      expect(error.url).toBe(url);
    }
  });

  test('#113 AC-1: a failure that is not a contract error is thrown', async () => {
    const graph = await repositoryGraph();
    const down = async (): Promise<never> => {
      throw new Error('the database is down');
    };
    const { session } = await world(graph, {
      graphPort: (real) => ({ ...real, getNode: down, neighbors: down, subgraph: down, statusOf: down }),
    });
    await expect(session.call('get_node', { id: PROCEDURE })).rejects.toThrow('the database is down');
    const reading = await world(graph, { reader: down });
    await expect(reading.session.call('read_source', { node_id: PROCEDURE })).rejects.toThrow(
      'the database is down',
    );
  });

  test('#113 AC-1: nodes of search_nodes, neighbors and get_node have their effective status', async () => {
    const graph = await repositoryGraph();
    const { session, memory } = await world(graph);
    const step = graph.edges.find((e) => e.from === PROCEDURE && e.type === 'has_step')!.to;
    await observe(memory, step, 'unverifiable', 'heading_missing');
    const title = (await memory.getNode(step))!.title as string;

    const searched = await ok(session, 'search_nodes', { query: title });
    const near = await ok(session, 'neighbors', { id: PROCEDURE });
    const got = await ok(session, 'get_node', { id: step });
    const found = [...searched.nodes, ...near.neighbors.map((entry: Json) => entry.node)];
    for (const shown of [...found, got.node]) {
      expect(shown.status, shown.id).toBe((await memory.statusOf(shown.id))!.effective);
    }
    expect(found.filter((shown: Json) => shown.id === step).map((shown: Json) => shown.status)).toEqual([
      'unverifiable',
      'unverifiable',
    ]);
  });

  test('#113 AC-1: search_nodes accepts a limit of 20 and refuses 21, passing types and scope as given', async () => {
    const { session, searches } = await world(await repositoryGraph());
    await ok(session, 'search_nodes', { query: 'certificado', limit: 20 });
    await failed(session, 'search_nodes', { query: 'certificado', limit: 21 }, 'invalid_arguments');
    await ok(session, 'search_nodes', { query: 'certificado' });
    await ok(session, 'search_nodes', { query: 'certificado', types: ['Invented'], scope: 'nowhere' });
    expect(searches.map(({ options }) => [options.types, options.scope, options.limit])).toEqual([
      [undefined, undefined, 20],
      [undefined, undefined, 20],
      [['Invented'], 'nowhere', 20],
    ]);
  });

  test('#113 AC-1: neighbors gives both directions, out first, or the one asked for', async () => {
    const graph = await repositoryGraph();
    const { session, memory } = await world(graph);
    const id = graph.edges.find((e) => e.from === PROCEDURE && e.type === 'has_step')!.to;
    const expected = async (direction: 'out' | 'in') =>
      (await memory.neighbors(id, undefined, direction)).map(
        (n) => `${direction} ${n.edge.type} ${n.node.id}`,
      );
    const out = await expected('out');
    const into = await expected('in');
    expect(into.length).toBeGreaterThan(0);
    const shown = async (args: Record<string, string>) =>
      (await ok(session, 'neighbors', { id, ...args })).neighbors.map(
        (n: Json) => `${n.direction} ${n.relation} ${n.node.id}`,
      );

    const both: string[] = await shown({});
    expect(both.slice(0, out.length).sort()).toEqual([...out].sort());
    expect(both.slice(out.length).sort()).toEqual([...into].sort());
    expect((await shown({ direction: 'in' })).sort()).toEqual([...into].sort());
    expect((await shown({ direction: 'out' })).sort()).toEqual([...out].sort());
    expect(await shown({ relation: 'no_such_relation' })).toEqual([]);
    expect((await ok(session, 'search_nodes', { query: 'certificado', types: ['Nothing'] })).nodes).toEqual([]);
  });
});

describe('AC-2: the evidence of a session', () => {
  const graph = graphOf(
    [
      node('proc', 'Procedure', { fallback_url: 'https://pages.example/proc-other' }),
      node('step', 'Step', { deadline_text: 'Ten days', last_verified: undefined }),
      node('form', 'FormOrFee', { code: 'X-1', status: 'needs_review' }),
    ],
    [edge('proc', 'has_step', 'step'), edge('step', 'requires', 'form')],
  );

  test('#113 AC-2: each entry has a unique id and is looked up as it was returned', async () => {
    const { session, memory } = await world(graph);
    await observe(memory, 'step', 'needs_review', 'heading_missing', '2026-04-01');
    await observe(memory, 'step', 'link_degraded', '404');

    const entries: Json[] = [];
    for (const [name, args] of [
      ['get_node', { id: 'step' }],
      ['get_node', { id: 'form' }],
      ['procedure_path', { procedure_id: 'proc', answers: {} }],
      ['read_source', { node_id: 'step' }],
      ['get_node', { id: 'step' }],
    ] as const) {
      entries.push(...(await ok(session, name, args)).evidence);
    }
    expect(new Set(entries.map((entry) => entry.evidence_id)).size).toBe(entries.length);
    for (const entry of entries) expect(session.evidence(entry.evidence_id)).toEqual(entry);

    for (const entry of entries) {
      const found = (await memory.getNode(entry.node_id))!;
      const status = (await memory.statusOf(entry.node_id))!;
      const read = entry.trust === 'untrusted';
      expect(entry.text).toBe(read ? `text of ${found.url}` : nodeText(found));
      expect(entry.url).toBe(read ? `${found.url}#read` : found.url);
      expect(entry.fallback_url).toBe(found.fallback_url);
      expect(entry.last_verified).toBe(found.last_verified ?? null);
      expect(entry.status).toBe(status.effective);
      expect(entry.causes).toHaveLength(status.causes.length);
      expect(entry.causes).toEqual(
        expect.arrayContaining(
          status.causes.map((cause) => ({
            status: cause.status,
            reason: cause.reason,
            ...(cause.effective_date ? { effective_date: cause.effective_date } : {}),
          })),
        ),
      );
    }
    const step = entries.find((entry) => entry.node_id === 'step');
    expect(step.status).toBe('needs_review');
    expect(step.causes).toHaveLength(2);
    // A curated status with no observed cause: no cause is invented.
    const form = entries.find((entry) => entry.node_id === 'form');
    expect([form.status, form.causes]).toEqual(['needs_review', []]);
  });

  test('#113 AC-2: an id of another session, or never given, is unknown', async () => {
    const { tools, session: first } = await world(graph);
    const second = tools.openSession();
    const mine = (await ok(first, 'procedure_path', { procedure_id: 'proc', answers: {} })).evidence;
    const theirs = (await ok(second, 'get_node', { id: 'form' })).evidence;
    const theirIds = new Map<string, Json>(theirs.map((entry: Json) => [entry.evidence_id, entry]));

    for (const { evidence_id } of mine) {
      expect(second.evidence(evidence_id)).toEqual(theirIds.get(evidence_id));
    }
    const untouched = tools.openSession();
    for (const id of [mine[0].evidence_id, 'never-given', '', '__proto__', 'constructor', 'toString']) {
      expect(untouched.evidence(id) === undefined, id).toBe(true);
    }
    for (const id of ['never-given', '__proto__', 'constructor', 'toString']) {
      expect(first.evidence(id) === undefined, id).toBe(true);
    }
  });
});

describe('AC-3: answers of another procedure', () => {
  const variable = (id: string) => ({ id, type: 'boolean', question: `${id}?` });
  const requirement = (id: string, name: string) =>
    node(id, 'Requirement', { condition: { op: 'equals', var: name, value: true } });
  const graph = graphOf(
    [
      node('proc', 'Procedure'),
      node('step', 'Step'),
      requirement('if-own', 'own'),
      node('other', 'Procedure'),
      node('other-step', 'Step'),
      requirement('if-foreign', 'foreign'),
    ],
    [
      edge('proc', 'has_step', 'step'),
      edge('step', 'applies_if', 'if-own'),
      edge('other', 'has_step', 'other-step'),
      edge('other-step', 'applies_if', 'if-foreign'),
    ],
    [variable('own'), variable('foreign')],
  );

  test('#113 AC-3: only the answers of the variables of the procedure reach procedurePath', async () => {
    const { tools } = await world(graph);
    const spy = vi.mocked(procedurePath);
    const call = async (answers: Record<string, unknown>) => {
      spy.mockClear();
      const result = await ok(tools.openSession(), 'procedure_path', { procedure_id: 'proc', answers });
      expect(spy).toHaveBeenCalled();
      return { result: withoutIds(result), reached: spy.mock.calls.map((args) => args[2]) };
    };
    const alone = await call({ own: false });
    const mixed = await call({ own: false, foreign: true });

    for (const answers of mixed.reached) expect(answers).toEqual({ own: false });
    expect(mixed.result).toEqual(alone.result);
    expect(mixed.result.steps).toEqual([]);
    // A value that the variable does not accept leaves the question pending.
    const refused = await call({ own: 'perhaps' });
    expect(refused.result.pending_questions).toEqual(['own']);
  });
});

describe('AC-4: bounded results', () => {
  const stepsOf = (count: number, make = (id: string) => node(id, 'Step')) => {
    const steps = Array.from({ length: count }, (_, i) => make(`s${String(i + 1).padStart(2, '0')}`));
    return graphOf(
      [node('proc', 'Procedure'), ...steps],
      [
        ...steps.map((step) => edge('proc', 'has_step', step.id)),
        ...steps.slice(1).map((step, i) => edge(steps[i].id, 'precedes', step.id)),
      ],
    );
  };
  const path = async (graph: PathGraph) => {
    const { session } = await world(graph);
    const result = await ok(session, 'procedure_path', { procedure_id: 'proc', answers: {} });
    for (const entry of result.evidence) expect(session.evidence(entry.evidence_id)).toEqual(entry);
    return result;
  };

  test('#113 AC-4: procedure_path has at most 20 nodes of evidence and keeps every step id', async () => {
    const graph = stepsOf(25);
    const all = graph.nodes.map((found) => found.id);
    const result = await path(graph);
    expect(idsOf(result.evidence)).toEqual(all.slice(0, 20));
    expect(result.steps).toEqual(all.slice(1));
    expect(result.truncated).toBe(true);
    const exact = await path(stepsOf(19));
    expect([exact.evidence.length, exact.truncated]).toEqual([20, false]);
  });

  test('#113 AC-4: nothing is added after a text is cut or left out', async () => {
    const graph = stepsOf(3, (id) => (id === 's02' ? sized(id, 'Step', 7000) : node(id, 'Step')));
    const result = await path(graph);
    const ids = idsOf(result.evidence);
    expect(ids.slice(0, 2)).toEqual(['proc', 's01']);
    expect(ids).not.toContain('s03');
    expect(charactersOf(result.evidence)).toBeLessThanOrEqual(6000);
    for (const entry of result.evidence) {
      const original = nodeText(graph.nodes.find((found) => found.id === entry.node_id)!);
      expect(endsAtLine(original, entry.text), `${entry.node_id} is cut inside a line`).toBe(true);
    }
    expect(result.steps).toEqual(['s01', 's02', 's03']);
    expect(result.truncated).toBe(true);
  });

  test('#113 AC-4: get_node cuts at 6000 characters on the end of a line', async () => {
    const got = async (found: ModelNode) => {
      const { session } = await world(graphOf([found]));
      const result = await ok(session, 'get_node', { id: found.id });
      for (const entry of result.evidence) expect(session.evidence(entry.evidence_id)).toEqual(entry);
      return result;
    };
    const exact = await got(sized('a', 'Step', 6000));
    expect([exact.evidence[0].text.length, exact.truncated]).toEqual([6000, false]);

    const long = sized('a', 'Step', 6500);
    const cut = await got(long);
    const text: string = cut.evidence[0].text;
    expect(text.length).toBeLessThanOrEqual(6000);
    expect(text.length).toBeGreaterThan(5000);
    expect(endsAtLine(nodeText(long), text)).toBe(true);
    expect(cut.truncated).toBe(true);

    const oneLine = await got(node('a', 'Step', { title: 'x'.repeat(6001) }));
    expect([oneLine.evidence, oneLine.truncated]).toEqual([[], true]);
  });

  test('#113 AC-4: read_source cuts at 6000 characters on the end of a line', async () => {
    const read = async (text: string) => {
      const { session } = await world(graphOf([node('a', 'Step')]), {
        reader: async (pointer) => sourceText(pointer, text),
      });
      const result = await ok(session, 'read_source', { node_id: 'a' });
      for (const entry of result.evidence) expect(session.evidence(entry.evidence_id)).toEqual(entry);
      return result;
    };
    const exact = await read(linesOf(6000));
    expect([exact.evidence[0].text.length, exact.truncated]).toEqual([6000, false]);

    const long = linesOf(12688);
    const cut = await read(long);
    const text: string = cut.evidence[0].text;
    expect(text.length).toBeLessThanOrEqual(6000);
    expect(text.length).toBeGreaterThan(5000);
    expect(endsAtLine(long, text)).toBe(true);
    expect(cut.truncated).toBe(true);

    const oneLine = await read('x'.repeat(6001));
    expect([oneLine.evidence, oneLine.truncated]).toEqual([[], true]);
  });

  test.each([
    [25, undefined, 20, true],
    [20, undefined, 20, true],
    [19, undefined, 19, false],
    [8, 5, 5, true],
    [8, 8, 8, false],
  ])('#113 AC-4: search_nodes over %i matches with limit %s', async (matches, limit, length, truncated) => {
    const nodes = Array.from({ length: matches }, (_, i) => node(`n${i}`, 'Step', { title: `zebra ${i}` }));
    const { session } = await world(graphOf(nodes));
    const result = await ok(session, 'search_nodes', { query: 'zebra', ...(limit ? { limit } : {}) });
    expect([result.nodes.length, result.truncated]).toEqual([length, truncated]);
  });

  test.each([
    [12, 13, 12, 8, true],
    [12, 8, 12, 8, false],
    [25, 0, 20, 0, true],
  ])('#113 AC-4: neighbors with %i out and %i in', async (outs, ins, shownOut, shownIn, truncated) => {
    const out = Array.from({ length: outs }, (_, i) => node(`o${i}`, 'Step'));
    const into = Array.from({ length: ins }, (_, i) => node(`i${i}`, 'Step'));
    const graph = graphOf(
      [node('a', 'Step'), ...out, ...into],
      [...out.map((to) => edge('a', 'precedes', to.id)), ...into.map((from) => edge(from.id, 'precedes', 'a'))],
    );
    const { session } = await world(graph);
    const result = await ok(session, 'neighbors', { id: 'a' });
    expect(result.neighbors.map((n: Json) => n.direction)).toEqual([
      ...Array<string>(shownOut).fill('out'),
      ...Array<string>(shownIn).fill('in'),
    ]);
    expect(result.truncated).toBe(truncated);
  });

  test('#113 AC-4: procedure_path cites each node once, in the order of the path', async () => {
    const graph = graphOf(
      [
        node('proc', 'Procedure'),
        node('before', 'Procedure'),
        node('after', 'Procedure'),
        node('s1', 'Step'),
        node('s2', 'Step'),
        node('doc', 'Document'),
        node('chan', 'Channel', { kind: 'online' }),
        node('chan-two', 'Channel', { kind: 'post' }),
        node('page', 'OfficialPage'),
      ],
      [
        edge('proc', 'has_step', 's1'),
        edge('proc', 'has_step', 's2'),
        edge('s1', 'precedes', 's2'),
        edge('proc', 'requires', 'before'),
        edge('proc', 'triggers_obligation', 'after'),
        edge('s1', 'requires', 'doc'),
        edge('s2', 'requires', 'doc'),
        edge('s1', 'via', 'chan'),
        edge('s2', 'via', 'chan-two'),
        edge('s1', 'done_at', 'page'),
      ],
    );
    const result = await path(graph);
    expect(idsOf(result.evidence)).toEqual([
      'proc',
      's1',
      's2',
      'before',
      'doc',
      'chan',
      'page',
      'chan-two',
      'after',
    ]);
    expect(result.truncated).toBe(false);
  });

  test('#113 AC-4: every procedure of the repository graph fits, with evidence of every step', async () => {
    const graph = await repositoryGraph();
    const { tools } = await world(graph);
    const procedures = graph.nodes.filter((found) => found.type === 'Procedure');
    expect(procedures.length).toBeGreaterThan(0);
    let cut = 0;
    for (const { id } of procedures) {
      const session = tools.openSession();
      const result = await ok(session, 'procedure_path', { procedure_id: id, answers: {} });
      expect(result.evidence.length, id).toBeLessThanOrEqual(20);
      expect(charactersOf(result.evidence), id).toBeLessThanOrEqual(6000);
      expect(idsOf(result.evidence).slice(0, result.steps.length + 1), id).toEqual([id, ...result.steps]);
      expect(new Set(idsOf(result.evidence)).size, id).toBe(result.evidence.length);
      for (const entry of result.evidence) {
        const original = nodeText(graph.nodes.find((found) => found.id === entry.node_id)!);
        expect(endsAtLine(original, entry.text), `${id}: ${entry.node_id}`).toBe(true);
        expect(session.evidence(entry.evidence_id)).toEqual(entry);
      }
      if (result.truncated) cut++;
    }
    // The limits do cut real paths.
    expect(cut).toBeGreaterThan(0);
  });
});

describe('AC-5: the time limit and the two places of read_source', () => {
  const graph = graphOf([node('a', 'Step'), node('b', 'Step'), node('c', 'Step'), node('d', 'Step')]);

  // A reader whose reads end only when the test says so.
  function heldReader() {
    const held = new Map<string, { resolve: () => void; reject: (error: Error) => void }>();
    const started: string[] = [];
    let active = 0;
    let most = 0;
    const reader: Reader = (pointer) => {
      const id = pointer.url.split('/').at(-1)!;
      started.push(id);
      most = Math.max(most, ++active);
      return new Promise<SourceText>((resolve, reject) => {
        held.set(id, {
          resolve: () => {
            active--;
            resolve(sourceText(pointer));
          },
          reject: (error) => {
            active--;
            reject(error);
          },
        });
      });
    };
    return { reader, started, held, active: () => active, most: () => most };
  }

  function watch(work: Promise<Json>) {
    const state: { out?: Json } = {};
    void work.then((out) => {
      state.out = out;
    });
    return state;
  }

  const timedOut = (id: string) => ({
    ok: false,
    error: { code: 'timeout', url: `https://pages.example/${id}` },
  });

  const assertTimeout = (state: { out?: Json }, id: string) => {
    expect(state.out, `${id} has not returned`).toMatchObject(timedOut(id));
    assertPart('error', state.out.error);
  };

  test('#113 AC-5: a read that does not finish times out with the node url and adds no evidence', async () => {
    // The id that a session gives after nothing else, to see that a late read added no evidence.
    const nextId = async (session: Session) =>
      (await ok(session, 'get_node', { id: 'b' })).evidence[0].evidence_id as string;
    const control = await world(graph);
    const expected = await nextId(control.session);
    const deterministic = (await nextId(control.tools.openSession())) === expected;

    const source = heldReader();
    const { session, time } = await world(graph, { reader: source.reader });
    const call = watch(session.call('read_source', { node_id: 'a' }));
    await flush();
    time.advance(TIMEOUT - 1);
    await flush();
    expect(call.out === undefined, 'returned before the limit').toBe(true);
    time.advance(1);
    await flush();
    assertTimeout(call, 'a');

    source.held.get('a')!.resolve();
    await flush();
    const id = await nextId(session);
    if (deterministic) expect(id).toBe(expected);
  });

  test('#113 AC-5: a read that ends in time aborts its sleep, and a late failure is not unhandled', async () => {
    const source = heldReader();
    const { session, time } = await world(graph, { reader: source.reader });
    const quick = watch(session.call('read_source', { node_id: 'a' }));
    await flush();
    source.held.get('a')!.resolve();
    await flush();
    expect(quick.out?.ok).toBe(true);
    expect(time.pending()).toBe(0);

    const slow = watch(session.call('read_source', { node_id: 'b' }));
    await flush();
    time.advance(TIMEOUT);
    await flush();
    assertTimeout(slow, 'b');
    // Vitest fails the run on an unhandled rejection.
    source.held.get('b')!.reject(new Error('late failure'));
    await flush();
  });

  test('#113 AC-5: two reads at once for all sessions, the place held until the reader ends', async () => {
    const source = heldReader();
    const { tools, session, time } = await world(graph, { reader: source.reader });
    const other = tools.openSession();
    const first = watch(session.call('read_source', { node_id: 'a' }));
    const second = watch(other.call('read_source', { node_id: 'b' }));
    await flush();
    const third = watch(session.call('read_source', { node_id: 'c' }));
    await flush();
    expect(source.started).toEqual(['a', 'b']);

    time.advance(TIMEOUT);
    await flush();
    assertTimeout(first, 'a');
    assertTimeout(second, 'b');
    assertTimeout(third, 'c');

    // The readers of the first two go on, so their places are still taken.
    const fourth = watch(other.call('read_source', { node_id: 'd' }));
    await flush();
    expect(source.started).toEqual(['a', 'b']);
    time.advance(TIMEOUT);
    await flush();
    assertTimeout(fourth, 'd');

    source.held.get('a')!.resolve();
    source.held.get('b')!.resolve();
    await flush();
    expect(source.started).toEqual(['a', 'b']);
    expect([source.most(), source.active()]).toEqual([2, 0]);
  });

  test('#113 AC-5: the limit counts from the call, waiting for a place included', async () => {
    const source = heldReader();
    const { session, time } = await world(graph, { reader: source.reader });
    watch(session.call('read_source', { node_id: 'a' }));
    watch(session.call('read_source', { node_id: 'b' }));
    await flush();
    const third = watch(session.call('read_source', { node_id: 'c' }));
    await flush();

    time.advance(2000);
    source.held.get('a')!.resolve();
    await flush();
    expect(source.started).toEqual(['a', 'b', 'c']);
    time.advance(TIMEOUT - 2000);
    await flush();
    assertTimeout(third, 'c');
    expect(source.most()).toBe(2);
  });
});

describe('AC-6: source text is marked', () => {
  const graph = graphOf([
    node('law', 'Article', { locator: 'boe:a1' }),
    node('page', 'OfficialPage'),
    node('proc', 'Procedure', { locator: 'boe:a2' }),
  ]);

  test('#113 AC-6: read_source marks untrusted text, and informative_only only for boe locators', async () => {
    const { session } = await world(graph);
    const [law] = (await ok(session, 'read_source', { node_id: 'law' })).evidence;
    const [page] = (await ok(session, 'read_source', { node_id: 'page' })).evidence;
    expect([law.trust, law.informative_only]).toEqual(['untrusted', true]);
    expect(page.trust).toBe('untrusted');
    expect(page).not.toHaveProperty('informative_only');
    for (const entry of [law, page]) expect(session.evidence(entry.evidence_id)).toEqual(entry);
  });

  test('#113 AC-6: get_node and procedure_path carry neither field', async () => {
    const { session } = await world(graph);
    const got = await ok(session, 'get_node', { id: 'law' });
    const path = await ok(session, 'procedure_path', { procedure_id: 'proc', answers: {} });
    for (const entry of [...got.evidence, ...path.evidence]) {
      expect(entry).not.toHaveProperty('trust');
      expect(entry).not.toHaveProperty('informative_only');
    }
    expect(got.evidence.length + path.evidence.length).toBe(2);
  });
});

describe('AC-7: the trace of a session', () => {
  test('#113 AC-7: one entry per call with tool, node ids, code and milliseconds, and no user text', async () => {
    const marker = {
      query: 'zzmarkerquery',
      answer: 'zzmarkeranswer',
      id: 'zzmarker-unknown-id',
      source: 'zzmarkersource',
    };
    const graph = graphOf(
      [node('proc', 'Procedure'), node('step', 'Step', { title: 'zebra step' })],
      [edge('proc', 'has_step', 'step')],
    );
    const w = await world(graph, { reader: async (pointer) => sourceText(pointer, marker.source) });
    // tool, arguments, result code, milliseconds, node ids that the entry has.
    const calls: [string, unknown, string, number, string[]][] = [
      ['search_nodes', { query: `zebra ${marker.query}` }, 'ok', 11, ['step']],
      ['get_node', { id: 'step' }, 'ok', 13, ['step']],
      ['get_node', { id: marker.id }, 'unknown_node', 17, []],
      ['neighbors', { id: 'proc' }, 'ok', 19, ['step']],
      ['procedure_path', { procedure_id: 'proc', answers: { [marker.answer]: marker.answer } }, 'ok', 23, ['proc', 'step']],
      ['read_source', { node_id: 'step' }, 'ok', 29, ['step']],
      ['read_source', { node_id: marker.id }, 'unknown_node', 31, []],
      ['search_nodes', { query: marker.query, [marker.query]: marker.query }, 'invalid_arguments', 0, []],
    ];
    for (const [name, args, code, ms] of calls) {
      w.costs(ms);
      const out = await w.session.call(name, args);
      expect(out.ok ? 'ok' : out.error.code).toBe(code);
      w.costs(0);
    }

    const trace = w.session.trace();
    expect(trace).toHaveLength(calls.length);
    calls.forEach(([name, , code, ms, ids], i) => {
      // The Specification does not name the fields of an entry, so its values are looked up.
      const values = Object.values(trace[i]);
      expect(values, `entry ${i}`).toEqual(expect.arrayContaining([name, code, ms]));
      const lists = values.filter(Array.isArray) as string[][];
      expect(lists, `entry ${i}`).toHaveLength(1);
      expect(lists[0], `entry ${i}`).toEqual(expect.arrayContaining(ids));
    });
    const written = JSON.stringify(trace).toLowerCase();
    for (const text of Object.values(marker)) expect(written).not.toContain(text);
    expect(w.tools.openSession().trace()).toEqual([]);
  });
});
