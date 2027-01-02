// Acceptance tests of #117: the agent that answers a question in two model calls.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadGraph, parseVocabulary, type ModelEdge, type ModelNode } from '@ventanilla/graph-schema';
import { procedurePath, type PathGraph } from '@ventanilla/path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, test } from 'vitest';
import { createMemorySourceCache } from '../src/adapters/memory/source-cache.ts';
import { createTools, type ToolSession } from '../src/app/tools/index.ts';
import { validateAnswer } from '../src/app/validate-answer.ts';
import {
  createFakeLlm,
  createMemoryGraph,
  createMemoryObservations,
  createMemorySearch,
  createReadSource,
  LlmError,
  SpendLimitError,
  type LlmErrorCode,
  type LlmEvent,
  type LlmMessage,
  type LlmOptions,
  type LlmPort,
  type LlmTool,
  type SourcePointer,
} from '../src/index.ts';

// A JSON value that the tests read freely.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

// `types` uses these three keys: the specification names its content, not its keys.
interface Types {
  lifeEvent: string;
  procedure: string;
  relation: string;
}

interface Agent {
  ask(
    question: string,
    context?: { answers?: Record<string, boolean | string>; messages?: LlmMessage[] },
    options?: { signal?: AbortSignal },
  ): AsyncIterable<Json>;
}

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const TYPES: Types = { lifeEvent: 'LifeEvent', procedure: 'Procedure', relation: 'involves' };
const QUOTE = 'Consulta la información oficial';
const QUESTION = 'Que tengo que hacer';
const OUTCOMES = [
  'answer',
  'clarification',
  'out_of_coverage',
  'not_a_procedure',
  'no_source',
  'degraded_search',
];

const vocabulary = parseVocabulary(readFileSync(`${ROOT}graph/vocabulary.yaml`, 'utf8'));
if (!vocabulary.ok) throw new Error('the vocabulary does not parse');
const DIRECTIONS = Object.fromEntries(
  vocabulary.registry.relation_types.map((type) => [type.name, type.propagation]),
);

async function repositoryGraph(): Promise<PathGraph> {
  const loaded = await loadGraph(`${ROOT}graph`);
  if (!loaded.ok || !vocabulary.ok) throw new Error('the repository graph does not load');
  return { ...loaded.model, graph_version: vocabulary.registry.graph_version };
}

// --- synthetic graph ---

const node = (id: string, type: string, extra: Record<string, unknown> = {}): ModelNode => ({
  id,
  type,
  title: `Title of ${id}`,
  description: `${QUOTE} de ${id}`,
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

const stepsOf = (procedure: string, ids: string[]): ModelEdge[] =>
  ids.map((id) => edge(procedure, 'has_step', id));

// A life event with two procedures; `p1` has two steps and `p2` one.
const basic = (extra: Record<string, unknown> = {}): PathGraph =>
  graphOf(
    [
      node('life', 'LifeEvent'),
      node('p1', 'Procedure', extra),
      node('p2', 'Procedure'),
      node('s1', 'Step'),
      node('s2', 'Step'),
      node('t1', 'Step'),
    ],
    [
      edge('life', 'involves', 'p1'),
      edge('life', 'involves', 'p2'),
      ...stepsOf('p1', ['s1', 's2']),
      ...stepsOf('p2', ['t1']),
    ],
  );

// --- model scripts ---

const USAGE = { input_tokens: 10, output_tokens: 10, reasoning_tokens: 0, cost_eur: 0 };

const ending = (finish_reason: 'stop' | 'tool_calls' | 'length' | 'content_filter'): LlmEvent => ({
  type: 'end',
  usage: USAGE,
  duration_ms: 1,
  finish_reason,
});

const says = (output: unknown, finish: 'stop' | 'length' | 'content_filter' = 'stop') => ({
  events: [
    { type: 'text', text: typeof output === 'string' ? output : JSON.stringify(output) },
    ending(finish),
  ] as LlmEvent[],
});

const toolRequest = {
  events: [
    { type: 'tool_call', id: 'c1', name: 'get_node', arguments: { id: 'p1' } },
    ending('tool_calls'),
  ] as LlmEvent[],
};

const selectOutput = (extra: Record<string, unknown> = {}) => ({
  outcome: 'answer',
  ids: ['p1'],
  answers: {},
  needs_source: false,
  needs_clarification: false,
  high_risk: false,
  ...extra,
});

const select = (extra: Record<string, unknown> = {}) => says(selectOutput(extra));

const claim = (extra: Record<string, unknown> = {}) => ({
  text: 'Hay que seguir el procedimiento oficial.',
  evidence_id: 'e1',
  quote: QUOTE,
  ...extra,
});

const write = () => says({ claims: [claim()] });

type Script = Parameters<typeof createFakeLlm>[0][number];

// --- world ---

interface Call {
  name: string;
  args: Json;
  outcome: Json;
}

interface Options {
  types?: Types;
  reader?: (pointer: SourcePointer) => Promise<Json>;
  // Replaces the chat of one call, counted from 1.
  fail?: { at: number; error: Error };
  onChat?: (call: number) => void;
}

const sourceText = (pointer: SourcePointer, text = `Texto de ${pointer.locator}`) => ({
  ok: true,
  trust: 'untrusted',
  text,
  url: pointer.url,
  fetched_at: '2026-03-02T12:00:00.000Z',
  from_cache: false,
  content_hash: text,
});

async function world(graph: PathGraph, scripts: Script[], options: Options = {}) {
  const { createAgent } = (await import('../src/app/agent/index.ts')) as unknown as {
    createAgent(deps: {
      llm: LlmPort;
      graph: ReturnType<typeof createMemoryGraph>;
      tools: { openSession(): ToolSession };
      types: Types;
    }): Agent;
  };
  const memory = createMemoryGraph();
  await memory.loadGraph(graph, DIRECTIONS);
  const clock = {
    now: () => new Date('2026-03-02T12:00:00.000Z'),
    sleep: () => new Promise<void>(() => {}),
  };
  const reader = options.reader ?? (async (pointer: SourcePointer) => sourceText(pointer));
  const readSource = createReadSource({
    graph: memory,
    cache: createMemorySourceCache(),
    openReader: (proceed) => ({
      async read(pointer) {
        await proceed();
        return reader(pointer);
      },
    }),
    clock,
    ttlSeconds: 60,
  });
  const real = createTools({
    graph: memory,
    search: createMemorySearch(memory),
    readSource,
    clock,
    sourceTimeoutMs: 1000,
  });
  const calls: Call[] = [];
  const sessions: ToolSession[] = [];
  const tools = {
    openSession(): ToolSession {
      const session = real.openSession();
      sessions.push(session);
      return {
        ...session,
        async call(name, args) {
          const record: Call = { name, args: structuredClone(args), outcome: undefined };
          calls.push(record);
          const outcome = await session.call(name, args);
          record.outcome = outcome;
          return outcome;
        },
      };
    },
  };
  const fake = createFakeLlm(scripts);
  const llmOptions: (LlmOptions | undefined)[] = [];
  const llm: LlmPort = {
    chat(messages: readonly LlmMessage[], offered: readonly LlmTool[], chatOptions?: LlmOptions) {
      llmOptions.push(chatOptions);
      const number = llmOptions.length;
      const stream = fake.chat(messages, offered, chatOptions);
      options.onChat?.(number);
      if (options.fail?.at !== number) return stream;
      const { error } = options.fail;
      return (async function* (): AsyncGenerator<LlmEvent> {
        yield { type: 'text', text: '{"claims":' };
        throw error;
      })();
    },
  };
  const agent = createAgent({ llm, graph: memory, tools, types: options.types ?? TYPES });
  const named = (name: string) => calls.filter((call) => call.name === name);
  return {
    agent,
    memory,
    fake,
    llm,
    llmOptions,
    calls,
    sessions,
    named,
    pathIds: () => named('procedure_path').map((call) => call.args.procedure_id as string).sort(),
    readIds: () => named('read_source').map((call) => call.args.node_id as string).sort(),
    ask: async (question = QUESTION, context?: Parameters<Agent['ask']>[1]) => {
      const events: Json[] = [];
      for await (const event of agent.ask(question, context)) events.push(event);
      return events;
    },
  };
}

type World = Awaited<ReturnType<typeof world>>;

const ofType = (events: Json[], type: string) => events.filter((event) => event.type === type);

function outcomeOf(events: Json[]): string {
  expect(ofType(events, 'end')).toHaveLength(1);
  expect(events.at(-1).type).toBe('end');
  return events.at(-1).outcome;
}

// Escapes of a JSON encoding are undone, so that a text is found in either form.
const plain = (text: string): string => text.replaceAll('\\n', '\n').replaceAll('\\"', '"');

const promptOf = (w: World, call: number, role?: 'data'): string =>
  plain(
    (w.fake.calls[call]?.messages ?? [])
      .filter((message) => role !== 'data' || message.role !== 'system')
      .map((message) => message.content)
      .join('\n'),
  );

const occurrences = (text: string, part: string): number => text.split(part).length - 1;

// --- AC-1 ---

describe('agent events', () => {
  test('#117 AC-1: the stream has only the declared events and one typed end, last', async () => {
    const w = await world(basic(), [select(), write()]);
    const events = await w.ask();

    expect(
      events.filter(
        (event) =>
          !['progress', 'procedure', 'answer', 'clarification', 'end'].includes(event.type),
      ),
    ).toEqual([]);
    expect(OUTCOMES).toContain(outcomeOf(events));
    const steps = ofType(events, 'progress').map((event) => event.step as string);
    expect(steps.filter((step) => !['select', 'path', 'sources', 'write'].includes(step))).toEqual(
      [],
    );
    expect(steps.filter((step) => step !== 'sources')).toEqual(['select', 'path', 'write']);
    expect(ofType(events, 'clarification')).toEqual([]);
    expect(w.sessions).toHaveLength(1);
  });

  test('#117 AC-1: needs_clarification still answers, with no clarification event', async () => {
    const w = await world(basic(), [
      select({ needs_clarification: true, high_risk: true }),
      write(),
    ]);
    const events = await w.ask();
    expect(outcomeOf(events)).toBe('answer');
    expect(ofType(events, 'clarification')).toEqual([]);
  });
});

// --- AC-2 ---

const indexGraph = (): PathGraph => {
  const graph = basic();
  return {
    ...graph,
    nodes: [
      ...graph.nodes,
      node('gone', 'Procedure', { status: 'withdrawn' }),
      node('old-life', 'LifeEvent', { status: 'withdrawn' }),
    ],
    edges: [...graph.edges, edge('life', 'involves', 'gone')],
    variables: [
      { id: 'colour', question: 'De que color es', type: 'enum', values: ['red', 'blue'] },
      { id: 'flag', question: 'Tiene la marca', type: 'boolean' },
    ],
  };
};

const entryOf = (id: string) => `${id}|Title of ${id}|${QUOTE} de ${id}`;

describe('select call', () => {
  test('#117 AC-2: receives instructions, index, variables and the question, in order', async () => {
    const w = await world(indexGraph(), [select(), write()]);
    await w.ask('Pregunta unica del caso');

    const { messages, tools } = w.fake.calls[0]!;
    const prompt = promptOf(w, 0);
    expect(messages[0]!.role).toBe('system');
    expect(messages.at(-1)!.role).toBe('user');
    expect(messages.at(-1)!.content).toContain('Pregunta unica del caso');
    expect(tools).toEqual([]);
    for (const id of ['life', 'p1', 'p2']) expect(occurrences(prompt, entryOf(id)), id).toBe(1);
    for (const id of ['s1', 'gone', 'old-life']) expect(prompt).not.toContain(`${id}|`);
    const lastEntry = Math.max(...['life', 'p1', 'p2'].map((id) => prompt.indexOf(entryOf(id))));
    for (const part of ['colour', 'De que color es', 'red', 'blue', 'flag', 'Tiene la marca']) {
      expect(prompt.lastIndexOf(part), part).toBeGreaterThan(lastEntry);
    }
    expect(prompt.indexOf('Pregunta unica del caso')).toBeGreaterThan(
      prompt.indexOf('Tiene la marca'),
    );
    expect(prompt.indexOf(entryOf('life'))).toBeGreaterThan(0);
  });

  test('#117 AC-2: known answers of the context go between the variables and the question', async () => {
    const without = await world(indexGraph(), [select(), write()]);
    await without.ask('Pregunta unica del caso');
    const known = await world(indexGraph(), [select(), write()]);
    await known.ask('Pregunta unica del caso', { answers: { colour: 'blue' } });

    const prompt = promptOf(known, 0);
    expect(occurrences(prompt, 'colour')).toBeGreaterThan(
      occurrences(promptOf(without, 0), 'colour'),
    );
    expect(prompt.lastIndexOf('colour')).toBeGreaterThan(prompt.indexOf('Tiene la marca'));
    expect(prompt.lastIndexOf('colour')).toBeLessThan(prompt.indexOf('Pregunta unica del caso'));
  });

  test('#117 AC-2: what precedes the question is the same for every query on a graph', async () => {
    const w = await world(indexGraph(), [select(), write(), select(), write()]);
    await w.ask('Primera pregunta');
    await w.ask('Segunda pregunta');
    const prefix = (call: number) => w.fake.calls[call]!.messages.slice(0, -1);
    expect(prefix(2)).toEqual(prefix(0));
  });

  test('#117 AC-2: both calls set their output limit and pass the contract schema', async () => {
    const contract: Json = JSON.parse(
      readFileSync(`${ROOT}docs/tools/answer-1.0.0.json`, 'utf8'),
    );
    // References are inlined and annotations dropped, so that only the rules are compared.
    const inline = (value: Json, defs: Json): Json => {
      if (Array.isArray(value)) return value.map((item) => inline(item, defs));
      if (typeof value !== 'object' || value === null) return value;
      if (typeof value.$ref === 'string') {
        return inline(defs[value.$ref.replace('#/$defs/', '')], defs);
      }
      return Object.fromEntries(
        Object.entries(value)
          .filter(([key]) => !['$defs', '$schema', '$id', 'title', 'description'].includes(key))
          .map(([key, item]) => [key, inline(item, defs)]),
      );
    };
    const w = await world(basic(), [select(), write()]);
    await w.ask();

    expect(w.llmOptions.map((options) => options?.max_output_tokens)).toEqual([1000, 2000]);
    ['select_output', 'write_output'].forEach((part, call) => {
      const schema = w.llmOptions[call]!.output_schema!.schema as Json;
      expect(() => new Ajv2020({ strict: false }).compile(schema)).not.toThrow();
      expect(inline(schema, schema.$defs ?? {}), part).toEqual(
        inline(contract.$defs[part], contract.$defs),
      );
    });
  });

  test.each([
    ['text that is not JSON', says('SECRETSELECT is not JSON')],
    ['fenced JSON', says(`\`\`\`json\n${JSON.stringify(selectOutput())}\n\`\`\``)],
    ['a missing field', says({ outcome: 'answer', ids: ['p1'] })],
    ['an extra field', select({ extra: 1 })],
    ['a wrong type', select({ needs_source: 'no' })],
    ['no id', select({ ids: [] })],
    ['four ids', select({ ids: ['p1', 'p2', 'life', 'p1'] })],
    ['ids without an answer', says(selectOutput({ outcome: 'out_of_coverage' }))],
    ['an unknown id', select({ ids: ['p1', 'nowhere'] })],
    ['the id of a step', select({ ids: ['s1'] })],
    ['a withdrawn id', select({ ids: ['gone'] })],
    ['a cut output', says(selectOutput(), 'length')],
    ['a filtered output', says(selectOutput(), 'content_filter')],
    ['a request for tools', toolRequest],
  ] as [string, Script][])('#117 AC-2: %s is invalid output', async (_name, script) => {
    const w = await world(indexGraph(), [script, write()]);
    const events = await w.ask();

    expect(outcomeOf(events)).toBe('no_source');
    expect(w.fake.calls).toHaveLength(1);
    expect(w.calls.map((call) => call.name).filter((name) => name !== 'search_nodes')).toEqual([]);
    expect(ofType(events, 'procedure')).toEqual([]);
    expect(ofType(events, 'answer')).toEqual([]);
    expect(JSON.stringify(events)).not.toContain('SECRETSELECT');
  });

  test('#117 AC-2: an output with white space around the JSON is valid', async () => {
    const w = await world(basic(), [says(`\n  ${JSON.stringify(selectOutput())}  \n`), write()]);
    expect(outcomeOf(await w.ask())).toBe('answer');
  });
});

// --- AC-3 ---

const WORDS = 'zafiro esmeralda rubi topacio';

const sourceGraph = (): PathGraph => {
  const shared = { url: 'https://pages.example/shared', locator: 'heading:shared' };
  return graphOf(
    [
      node('life', 'LifeEvent'),
      node('p1', 'Procedure'),
      node('p2', 'Procedure'),
      node('p3', 'Procedure'),
      node('s1', 'Step', { title: 'zafiro esmeralda rubi', ...shared }),
      node('s1b', 'Step', { title: 'zafiro esmeralda rubi', ...shared }),
      node('s2', 'Step', { title: 'zafiro esmeralda' }),
      node('s3', 'Step', { title: 'zafiro' }),
      node('t1', 'Step'),
      node('x1', 'Step', { title: WORDS }),
    ],
    [
      edge('life', 'involves', 'p1'),
      edge('life', 'involves', 'p2'),
      ...stepsOf('p1', ['s1', 's1b', 's2', 's3']),
      ...stepsOf('p2', ['t1']),
      ...stepsOf('p3', ['x1']),
    ],
  );
};

const wantsSource = (extra: Record<string, unknown> = {}) =>
  select({ ids: ['life', 'p1'], needs_source: true, ...extra });

describe('data preparation', () => {
  test('#117 AC-3: asks once for the path of each procedure of a life event', async () => {
    const w = await world(sourceGraph(), [select({ ids: ['life', 'p1', 'p1'] }), write()]);
    await w.ask();
    expect(w.pathIds()).toEqual(['p1', 'p2']);
  });

  test('#117 AC-3: reads the two best sources of the chosen procedures, together', async () => {
    let open = 0;
    let most = 0;
    const w = await world(sourceGraph(), [wantsSource(), write()], {
      reader: async (pointer) => {
        most = Math.max(most, ++open);
        await new Promise((resolve) => setImmediate(resolve));
        open--;
        return sourceText(pointer);
      },
    });
    expect(outcomeOf(await w.ask(WORDS))).toBe('answer');

    const searches = w.named('search_nodes');
    expect(searches.map((call) => call.args.query)).toEqual([WORDS]);
    // `s1b` has the url and locator of `s1`; `x1` is of a procedure that was not chosen.
    expect(w.readIds()).toEqual(['s1', 's2']);
    expect(most).toBe(2);
  });

  test('#117 AC-3: a node that a cut path leaves out of the evidence can still be read', async () => {
    const ids = Array.from({ length: 25 }, (_, i) => `s${String(i + 10)}`);
    const graph = graphOf(
      [
        node('p1', 'Procedure'),
        ...ids.map((id) => node(id, 'Step', id === 's34' ? { title: 'zafiro' } : {})),
      ],
      stepsOf('p1', ids),
    );
    const w = await world(graph, [select({ needs_source: true }), write()]);
    await w.ask('zafiro');
    expect(w.readIds()).toEqual(['s34']);
  });

  test.each([
    ['needs_source is false', false, WORDS],
    ['nothing matches', true, 'amatista'],
  ])('#117 AC-3: reads nothing when %s', async (_name, needs_source, question) => {
    const w = await world(sourceGraph(), [wantsSource({ needs_source }), write()]);
    expect(outcomeOf(await w.ask(question))).toBe('answer');
    expect(w.readIds()).toEqual([]);
  });

  test('#117 AC-3: a source that cannot be read does not stop the answer', async () => {
    const w = await world(sourceGraph(), [wantsSource(), write()], {
      reader: async (pointer) => ({ ok: false, code: 'unavailable', url: pointer.url }),
    });
    expect(outcomeOf(await w.ask(WORDS))).toBe('answer');
    expect(w.readIds()).toEqual(['s1', 's2']);
  });
});

// --- AC-4 ---

const HIDDEN = {
  url: 'https://hidden.example/URLMARK',
  fallback_url: 'https://hidden.example/FALLBACKMARK',
  reviewer: 'REVIEWERMARK',
  last_verified: '2019-07-13',
};

const writeGraph = (): PathGraph =>
  graphOf(
    [
      node('p1', 'Procedure', { ...HIDDEN, locator: 'heading:LOCATORMARK' }),
      node('s1', 'Step', {
        ...HIDDEN,
        title: 'zafiro',
        url: 'https://hidden.example/BOEMARK',
        locator: 'boe:LOCATORMARK',
      }),
      node('s2', 'Step', HIDDEN),
      node('r1', 'Requirement', { condition: { op: 'equals', var: 'flag', value: true } }),
    ],
    [...stepsOf('p1', ['s1', 's2']), edge('s2', 'applies_if', 'r1')],
    [{ id: 'flag', question: 'Tiene la marca inscrita', type: 'boolean' }],
  );

const SOURCE_LINES = 'Primera linea de la fuente.\nSegunda linea de la fuente.';

async function writeWorld(scripts: Script[]) {
  const w = await world(writeGraph(), scripts, {
    reader: async (pointer) => sourceText(pointer, SOURCE_LINES),
  });
  await createMemoryObservations(w.memory).record({
    node: 's2',
    pointer: { url: HIDDEN.url, locator: 'heading:s2' },
    status: 'needs_review',
    cause: 'changed',
    reason: 'changed',
    effective_date: '2031-05-17',
    observed_at: new Date('2026-03-01T00:00:00.000Z'),
  });
  return w;
}

describe('write call', () => {
  test('#117 AC-4: gets each text with its evidence id and status, and no node metadata', async () => {
    const w = await writeWorld([select({ needs_source: true }), write()]);
    expect(outcomeOf(await w.ask('zafiro'))).toBe('answer');

    expect(w.fake.calls).toHaveLength(2);
    expect(w.fake.calls[1]!.tools).toEqual([]);
    const prompt = promptOf(w, 1);
    const data = promptOf(w, 1, 'data');
    expect(data).toContain('zafiro');
    expect(data).toContain(SOURCE_LINES);
    expect(data).toContain('Tiene la marca inscrita');
    expect(data).toContain('needs_review');
    expect(data).toContain('informative_only');
    for (const call of w.calls.filter((made) => made.name !== 'search_nodes')) {
      for (const evidence of call.outcome.result.evidence) {
        const firstLine = (evidence.text as string).split('\n')[0]!;
        const at = data.indexOf(firstLine);
        expect(at, firstLine).toBeGreaterThanOrEqual(0);
        const ids = [...data.matchAll(new RegExp(`\\b${evidence.evidence_id}\\b`, 'g'))];
        expect(
          ids.some((found) => Math.abs(found.index - at) < 300),
          `${evidence.evidence_id} near ${firstLine}`,
        ).toBe(true);
      }
    }
    for (const hidden of [
      'URLMARK',
      'FALLBACKMARK',
      'BOEMARK',
      'LOCATORMARK',
      'REVIEWERMARK',
      '2019-07-13',
      '2031-05-17',
    ]) {
      expect(prompt).not.toContain(hidden);
    }
  });

  test('#117 AC-4: gets the question and not the earlier messages', async () => {
    const w = await world(basic(), [select(), write()]);
    await w.ask('Pregunta unica del caso', {
      messages: [{ role: 'user', content: 'MENSAJEANTERIOR' }],
    });
    expect(promptOf(w, 1)).toContain('Pregunta unica del caso');
    expect(promptOf(w, 1)).not.toContain('MENSAJEANTERIOR');
  });

  test.each([
    ['both shapes', says({ claims: [claim()], insufficient: true })],
    ['insufficient false', says({ insufficient: false })],
    ['an empty object', says({})],
    ['an extra field', says({ claims: [claim()], note: 'x' })],
    ['a claim with an extra field', says({ claims: [claim({ url: 'x' })] })],
    ['text that is not JSON', says('SECRETCLAIM')],
    ['fenced JSON', says(`\`\`\`\n${JSON.stringify({ claims: [claim()] })}\n\`\`\``)],
    ['a cut output', says({ claims: [claim()] }, 'length')],
    ['a filtered output', says({ claims: [claim()] }, 'content_filter')],
  ] as [string, Script][])('#117 AC-4: %s is not accepted', async (_name, script) => {
    const w = await world(basic(), [select(), script]);
    const events = await w.ask();
    expect(outcomeOf(events)).toBe('no_source');
    expect(w.fake.calls).toHaveLength(2);
    expect(ofType(events, 'answer')).toEqual([]);
    expect(JSON.stringify(events)).not.toContain('SECRETCLAIM');
  });
});

// --- AC-5 ---

describe('procedure events', () => {
  test('#117 AC-5: one per procedure, from the graph, before sources and the write call', async () => {
    const graph = sourceGraph();
    graph.nodes.push(node('gone', 'Procedure', { status: 'withdrawn' }));
    graph.edges.push(edge('life', 'involves', 'gone'));
    const w = await world(graph, [wantsSource(), write()]);
    await createMemoryObservations(w.memory).record({
      node: 'p2',
      pointer: { url: 'https://pages.example/p2', locator: 'heading:p2' },
      status: 'needs_review',
      cause: 'changed',
      reason: 'changed',
      observed_at: new Date('2026-03-01T00:00:00.000Z'),
    });

    const seen: Json[] = [];
    for await (const event of w.agent.ask(WORDS)) {
      if (event.type !== 'procedure') continue;
      seen.push(event.procedure);
      expect(w.readIds()).toEqual([]);
      expect(w.fake.calls).toHaveLength(1);
    }

    const expected = (id: string, status: string) => ({
      id,
      title: `Title of ${id}`,
      url: `https://pages.example/${id}`,
      last_verified: '2026-01-10',
      status,
    });
    expect(seen.sort((a, b) => a.id.localeCompare(b.id))).toEqual([
      expected('p1', 'ok'),
      expected('p2', 'needs_review'),
    ]);
  });
});

// --- AC-6 ---

const CAR_QUOTE = 'Cambio de titular de un coche usado';

describe('answer over the repository graph', () => {
  test('#117 AC-6: two calls give the validated claims and a notebook', async () => {
    const graph = await repositoryGraph();
    const claims = [
      {
        text: 'Hay que cambiar el titular del coche.',
        evidence_id: 'e1',
        quote: CAR_QUOTE,
      },
    ];
    const w = await world(graph, [
      select({ ids: ['used-car-transfer'], answers: { 'has-retention-of-title': false } }),
      says({ claims }),
    ]);
    const events = await w.ask('Voy a comprar un coche usado, que tengo que hacer');

    expect(outcomeOf(events)).toBe('answer');
    expect(w.fake.calls).toHaveLength(2);
    expect(w.fake.extraCalls).toBe(0);
    const validation = validateAnswer(w.sessions[0]!, claims);
    if (!validation.ok) throw new Error('the script is not a good one');
    const answers = ofType(events, 'answer');
    expect(answers).toHaveLength(1);
    expect(answers[0].claims).toEqual(validation.answer.claims);
    const car = graph.nodes.find((found) => found.id === 'used-car-transfer')!;
    expect(answers[0].claims[0].url).toBe(car.url);
    expect(answers[0].claims[0].last_verified).toBe(car.last_verified);

    const expected = procedurePath(await w.memory.subgraph(car.id), car.id, {
      'has-retention-of-title': false,
    });
    expect(expected.steps.length).toBeGreaterThan(1);
    expect(answers[0].notebook).toEqual({
      procedure_id: car.id,
      answers: { 'has-retention-of-title': false },
      pending_questions: expected.pending_questions.map((variable) => variable.id),
    });
  });

  test.each([
    ['one step', ['t1']],
    ['no step', []],
  ])('#117 AC-6: a path with %s gives no notebook', async (_name, steps) => {
    const graph = graphOf(
      [node('p1', 'Procedure'), ...steps.map((id) => node(id, 'Step'))],
      stepsOf('p1', steps),
    );
    const w = await world(graph, [select(), write()]);
    const events = await w.ask();
    expect(outcomeOf(events)).toBe('answer');
    expect(ofType(events, 'answer')[0].notebook).toBeUndefined();
  });

  test('#117 AC-6: the notebook is of the first procedure with several steps', async () => {
    const w = await world(basic(), [select({ ids: ['p2', 'p1'] }), write()]);
    const events = await w.ask();
    expect(ofType(events, 'answer')[0].notebook.procedure_id).toBe('p1');
  });
});

// --- AC-7 ---

describe('open types', () => {
  test('#117 AC-7: invented type names find the life event and its procedure', async () => {
    const graph = graphOf(
      [node('life', 'Zorb'), node('p1', 'Quux'), node('real', 'Procedure')],
      [edge('life', 'Blip', 'p1')],
    );
    const vocabularyFree = { lifeEvent: 'Zorb', procedure: 'Quux', relation: 'Blip' };
    const { createAgent } = (await import('../src/app/agent/index.ts')) as unknown as {
      createAgent(deps: object): Agent;
    };
    const memory = createMemoryGraph();
    await memory.loadGraph(graph, { Blip: 'none' });
    const fake = createFakeLlm([select({ ids: ['life'] }), write()]);
    const asked: Json[] = [];
    const tools = createTools({
      graph: memory,
      search: createMemorySearch(memory),
      readSource: async () => undefined,
      clock: { now: () => new Date(0), sleep: async () => {} },
      sourceTimeoutMs: 1,
    });
    const agent = createAgent({
      llm: fake,
      graph: memory,
      types: vocabularyFree,
      tools: {
        openSession(): ToolSession {
          const session = tools.openSession();
          return {
            ...session,
            call: (name: string, args: unknown) => (asked.push(args), session.call(name, args)),
          };
        },
      },
    });

    const events: Json[] = [];
    for await (const event of agent.ask(QUESTION)) events.push(event);

    const prompt = plain(fake.calls[0]!.messages.map((message) => message.content).join('\n'));
    expect(prompt).toContain(entryOf('life'));
    expect(prompt).toContain(entryOf('p1'));
    expect(prompt).not.toContain('real|');
    expect(asked.map((args) => args.procedure_id)).toEqual(['p1']);
    // The path package knows only the real types, so no path is left.
    expect(outcomeOf(events)).toBe('no_source');
  });
});

// --- AC-8 ---

const NOT_ANSWERED = (events: Json[]) => {
  expect(ofType(events, 'answer')).toEqual([]);
  expect(JSON.stringify(events)).not.toContain('SECRETCLAIM');
};

const FAILURES: [string, () => Error, string][] = [
  ...(['unavailable', 'timeout', 'rate_limited'] as LlmErrorCode[]).map(
    (code): [string, () => Error, string] => [code, () => new LlmError(code), 'degraded_search'],
  ),
  ['invalid_output', () => new LlmError('invalid_output'), 'no_source'],
  ['spend_limit', () => new SpendLimitError('limit'), 'degraded_search'],
];

describe('outcomes without an answer', () => {
  describe.each([1, 2])('a failure of call %i', (at) => {
    test.each(FAILURES)('#117 AC-8: %s', async (_name, error, outcome) => {
      const w = await world(basic(), [select(), write()], { fail: { at, error: error() } });
      const events = await w.ask();
      expect(outcomeOf(events)).toBe(outcome);
      expect(w.llmOptions).toHaveLength(at);
      NOT_ANSWERED(events);
    });
  });

  test.each([
    ['insufficient', says({ insufficient: true })],
    ['a quote that is not there', says({ claims: [claim({ text: 'SECRETCLAIM', quote: 'nada de esto existe' })] })],
    ['an unknown evidence', says({ claims: [claim(), claim({ text: 'SECRETCLAIM', evidence_id: 'e99' })] })],
    ['no claim', says({ claims: [] })],
    ['a request for tools', toolRequest],
  ] as [string, Script][])('#117 AC-8: a write call with %s', async (_name, script) => {
    const w = await world(basic(), [select(), script]);
    const events = await w.ask();
    expect(outcomeOf(events)).toBe('no_source');
    expect(w.fake.calls).toHaveLength(2);
    NOT_ANSWERED(events);
  });

  test('#117 AC-8: a life event with no live procedure leaves no path', async () => {
    const graph = graphOf(
      [node('life', 'LifeEvent'), node('gone', 'Procedure', { status: 'withdrawn' })],
      [edge('life', 'involves', 'gone')],
    );
    const w = await world(graph, [select({ ids: ['life'] }), write()]);
    const events = await w.ask();
    expect(outcomeOf(events)).toBe('no_source');
    expect(w.fake.calls).toHaveLength(1);
    NOT_ANSWERED(events);
  });

  test('#117 AC-8: a failure that is not of the model is thrown', async () => {
    const failure = new Error('database down');
    const w = await world(basic(), [select(), write()]);
    w.memory.subgraph = async () => {
      throw failure;
    };
    await expect(w.ask()).rejects.toBe(failure);
  });
});

// --- AC-9 ---

// The procedure and 19 steps fill the evidence; a document of a step is one text too many.
const longGraph = (cut: boolean): PathGraph => {
  const ids = Array.from({ length: 19 }, (_, i) => `s${i + 10}`);
  return graphOf(
    [
      node('p1', 'Procedure'),
      ...ids.map((id) => node(id, 'Step')),
      ...(cut ? [node('d1', 'Document')] : []),
    ],
    [...stepsOf('p1', ids), ...(cut ? [edge('s10', 'requires', 'd1')] : [])],
  );
};

describe('cut paths', () => {
  test('#117 AC-9: a cut path of the repository graph is answered and marked', async () => {
    const id = 'used-car-transfer';
    const w = await world(await repositoryGraph(), [
      select({ ids: [id] }),
      says({ claims: [{ text: 'Hay que cambiar el titular.', evidence_id: 'e1', quote: CAR_QUOTE }] }),
    ]);
    const events = await w.ask('Voy a comprar un coche usado');

    expect(w.named('procedure_path')[0]!.outcome.result.truncated).toBe(true);
    expect(outcomeOf(events)).toBe('answer');
    const answer = ofType(events, 'answer')[0];
    expect(answer.incomplete).toBe(true);
    const all = procedurePath(await w.memory.subgraph(id), id, {}).pending_questions;
    expect(answer.notebook.pending_questions).toEqual(all.map((variable) => variable.id));
  });

  test('#117 AC-9: the write call says that a cut list is incomplete', async () => {
    const full = await world(longGraph(false), [select(), write()]);
    const cut = await world(longGraph(true), [select(), write()]);
    const fullAnswer = ofType(await full.ask(), 'answer')[0];
    const cutAnswer = ofType(await cut.ask(), 'answer')[0];

    expect(full.named('procedure_path')[0]!.outcome.result.truncated).toBe(false);
    expect(cut.named('procedure_path')[0]!.outcome.result.truncated).toBe(true);
    // Both send the same texts, so only the mark tells the prompts apart.
    expect(promptOf(cut, 1)).not.toBe(promptOf(full, 1));
    expect(fullAnswer.incomplete).toBe(false);
    expect(cutAnswer.incomplete).toBe(true);
  });

  test('#117 AC-9: a cut source text does not mark the answer', async () => {
    const long = Array.from({ length: 400 }, (_, i) => `Linea ${i} de la fuente.`).join('\n');
    const w = await world(sourceGraph(), [wantsSource(), write()], {
      reader: async (pointer) => sourceText(pointer, long),
    });
    const events = await w.ask(WORDS);
    expect(ofType(events, 'answer')[0].incomplete).toBe(false);
  });
});

// --- AC-10 ---

describe('outcomes of the select call', () => {
  test.each(['out_of_coverage', 'not_a_procedure'])(
    '#117 AC-10: %s ends the query after one call',
    async (outcome) => {
      const w = await world(basic(), [select({ outcome, ids: [] }), write()]);
      const events = await w.ask();
      expect(outcomeOf(events)).toBe(outcome);
      expect(w.fake.calls).toHaveLength(1);
      expect(ofType(events, 'procedure')).toEqual([]);
      expect(ofType(events, 'answer')).toEqual([]);
    },
  );
});

// --- AC-11 ---

const askGraph = (): PathGraph =>
  graphOf(
    [
      node('p1', 'Procedure'),
      node('s1', 'Step'),
      node('s2', 'Step'),
      node('s3', 'Step'),
      node('r-flag', 'Requirement', { condition: { op: 'equals', var: 'flag', value: true } }),
      node('r-red', 'Requirement', { condition: { op: 'equals', var: 'colour', value: 'red' } }),
    ],
    [
      ...stepsOf('p1', ['s1', 's2', 's3']),
      edge('s2', 'applies_if', 'r-flag'),
      edge('s3', 'applies_if', 'r-red'),
    ],
    [
      { id: 'colour', question: 'De que color es', type: 'enum', values: ['red', 'blue'] },
      { id: 'flag', question: 'Tiene la marca', type: 'boolean' },
    ],
  );

describe('context', () => {
  test('#117 AC-11: the select call receives the earlier messages before the question', async () => {
    const w = await world(basic(), [select(), write()]);
    await w.ask('Pregunta unica del caso', {
      messages: [
        { role: 'user', content: 'MENSAJEUNO' },
        { role: 'assistant', content: 'MENSAJEDOS' },
      ],
    });
    const last = w.fake.calls[0]!.messages.slice(-3);
    expect(last.map((message) => message.role)).toEqual(['user', 'assistant', 'user']);
    expect(last[0]!.content).toContain('MENSAJEUNO');
    expect(last[1]!.content).toContain('MENSAJEDOS');
    expect(last[2]!.content).toContain('Pregunta unica del caso');
  });

  test.each([
    ['known answers reach the path', { flag: false }, {}, { flag: false }, ['colour']],
    [
      'known and new answers are joined, and the new one wins',
      { flag: false, colour: 'red' },
      { flag: true },
      { flag: true, colour: 'red' },
      [],
    ],
    [
      'an answer that is not allowed hides no valid one',
      { colour: 'blue' },
      { colour: 'green' },
      { colour: 'blue' },
      ['flag'],
    ],
    [
      'undeclared and mistyped answers are not used',
      { ghost: true, flag: 'yes' },
      { other: 'x' },
      {},
      ['colour', 'flag'],
    ],
  ] as [string, Json, Json, Json, string[]][])(
    '#117 AC-11: %s',
    async (_name, known, selected, used, pending) => {
      const w = await world(askGraph(), [select({ answers: selected }), write()]);
      const events = await w.ask(QUESTION, { answers: known });
      expect(outcomeOf(events)).toBe('answer');
      expect(w.named('procedure_path')[0]!.args.answers).toEqual(used);
      expect(ofType(events, 'answer')[0].notebook).toEqual({
        procedure_id: 'p1',
        answers: used,
        pending_questions: pending,
      });
    },
  );
});

// --- AC-12 ---

describe('cancellation', () => {
  const REASON = new Error('stop now');

  // Consumes until the iteration throws; counts the events given after the abort.
  async function aborted(w: World, controller: AbortController) {
    let late = 0;
    let ended = false;
    let thrown: unknown;
    try {
      for await (const event of w.agent.ask(WORDS, {}, { signal: controller.signal })) {
        if (controller.signal.aborted) late++;
        if (event.type === 'end') ended = true;
      }
    } catch (error) {
      thrown = error;
    }
    expect(thrown === REASON, String(thrown)).toBe(true);
    expect(late).toBe(0);
    expect(ended).toBe(false);
  }

  test('#117 AC-12: aborted before the query', async () => {
    const w = await world(sourceGraph(), [wantsSource(), write()]);
    const controller = new AbortController();
    controller.abort(REASON);
    await aborted(w, controller);
    expect(w.llmOptions).toHaveLength(0);
  });

  test.each([1, 2])('#117 AC-12: aborted during model call %i', async (at) => {
    const controller = new AbortController();
    const waiting = { events: [], waits: true };
    const scripts = at === 1 ? [waiting] : [wantsSource(), waiting];
    const w = await world(sourceGraph(), scripts, {
      onChat: (call) => {
        if (call === at) setImmediate(() => controller.abort(REASON));
      },
    });
    await aborted(w, controller);
    expect(w.llmOptions).toHaveLength(at);
    expect(w.llmOptions.at(-1)?.signal).toBe(controller.signal);
  });

  test('#117 AC-12: aborted during a source read', async () => {
    const controller = new AbortController();
    const w = await world(sourceGraph(), [wantsSource(), write()], {
      reader: async (pointer) => {
        controller.abort(REASON);
        return sourceText(pointer);
      },
    });
    await aborted(w, controller);
    expect(w.llmOptions).toHaveLength(1);
  });
});
