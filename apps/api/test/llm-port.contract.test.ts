// Acceptance tests of #114: the model port, its fake adapter and the contract suite.
// The type assertions are checked by `typecheck`, not by Vitest.
import { readdirSync, readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, test } from 'vitest';
import { createFakeLlm } from '../src/adapters/llm/fake.ts';
import * as api from '../src/index.ts';
import {
  LLM_ERROR_CODES,
  LlmError,
  type LlmErrorCode,
  type LlmEvent,
  type LlmMessage,
  type LlmOptions,
  type LlmPort,
  type LlmTool,
} from '../src/ports/llm.ts';
import {
  abortAfterTheEnd,
  abortBeforeTheCall,
  abortBetweenEvents,
  abortWhileWaiting,
  BODY_MARKER,
  CODES,
  completeAnswer,
  describeLlmPort,
  errorsGiveTheCodeOnly,
  failedAnswer,
  MESSAGE_MARKER,
  type LlmAdapterFactory,
  type LlmRule,
  type LlmScenario,
} from './llm-port-scenarios.ts';

type Script = Parameters<typeof createFakeLlm>[0][number];

type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Both<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const same = <T extends true>(value: T): T => value;

const FIXTURES = new URL('./fixtures/llm/', import.meta.url);
const recorded = (): [string, Script[]][] =>
  readdirSync(FIXTURES)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => [file, JSON.parse(readFileSync(new URL(file, FIXTURES), 'utf8')) as Script[]]);

const MESSAGES: LlmMessage[] = [{ role: 'user', content: 'When does the office open?' }];
const TOOLS: LlmTool[] = [{ name: 'search', description: 'Searches', parameters: { type: 'object' } }];
const END: LlmEvent = {
  type: 'end',
  usage: { input_tokens: 1, output_tokens: 1, reasoning_tokens: null, cost_eur: null },
  duration_ms: 1,
  finish_reason: 'stop',
};
const text = (value: string): LlmEvent => ({ type: 'text', text: value });

async function collect(stream: AsyncIterable<LlmEvent>): Promise<LlmEvent[]> {
  const events: LlmEvent[] = [];
  for await (const event of stream) events.push(event);
  return events;
}

async function failureOf(stream: AsyncIterable<LlmEvent>): Promise<unknown> {
  try {
    await collect(stream);
  } catch (error) {
    return error;
  }
  throw new Error('the stream did not fail');
}

describe('port', () => {
  test('#114 AC-1: chat() through LlmPort gives the events of the contract', async () => {
    type Usage = {
      input_tokens: number | null;
      output_tokens: number | null;
      reasoning_tokens: number | null;
      cost_eur: number | null;
    };
    type Event<T extends LlmEvent['type']> = Extract<LlmEvent, { type: T }>;
    same<Equals<LlmEvent['type'], 'text' | 'tool_call' | 'end'>>(true);
    same<Equals<keyof Event<'text'>, 'type' | 'text'>>(true);
    same<Equals<keyof Event<'tool_call'>, 'type' | 'id' | 'name' | 'arguments'>>(true);
    same<Equals<keyof Event<'end'>, 'type' | 'usage' | 'duration_ms' | 'finish_reason'>>(true);
    same<Equals<Event<'text'>['text'], string>>(true);
    same<Equals<Event<'tool_call'>['id'], string>>(true);
    same<Equals<Event<'tool_call'>['name'], string>>(true);
    const args: Event<'tool_call'>['arguments'] = { id: 'n-1' };
    const argsAreAnObject: object = args;
    same<Both<Event<'end'>['usage'], Usage>>(true);
    same<Equals<keyof Event<'end'>['usage'], keyof Usage>>(true);
    same<Equals<Event<'end'>['duration_ms'], number>>(true);
    same<Equals<Event<'end'>['finish_reason'], 'stop' | 'tool_calls' | 'length' | 'content_filter'>>(true);
    same<Equals<LlmErrorCode, (typeof CODES)[number]>>(true);

    type Call = { id: string; name: string; arguments: Record<string, unknown> };
    type Written =
      | { role: 'system' | 'user'; content: string }
      | { role: 'assistant'; content: string; tool_calls?: Call[] }
      | { role: 'tool'; tool_call_id: string; content: string };
    type Readable =
      | { role: 'system' | 'user'; content: string }
      | { role: 'assistant'; content: string; tool_calls?: readonly { id: string; name: string; arguments: object }[] }
      | { role: 'tool'; tool_call_id: string; content: string };
    const written: Written[] = [
      { role: 'system', content: 'Answer briefly.' },
      { role: 'user', content: 'Hello' },
      { role: 'assistant', content: '', tool_calls: [{ id: 'call-1', name: 'search', arguments: {} }] },
      { role: 'tool', tool_call_id: 'call-1', content: '[]' },
    ];
    const messages: LlmMessage[] = written;
    const readable: Readable[] = messages;
    same<Equals<keyof LlmTool, 'name' | 'description' | 'parameters'>>(true);
    same<Equals<keyof LlmOptions, 'signal' | 'max_output_tokens' | 'output_schema'>>(true);
    const noOptions: LlmOptions = {};
    const options: LlmOptions = {
      signal: new AbortController().signal,
      max_output_tokens: 100,
      output_schema: { name: 'answer', schema: { type: 'object' } },
    };

    const events: LlmEvent[] = [
      text('Let me look. '),
      { type: 'tool_call', id: 'call-2', name: 'search', arguments: args },
      END,
    ];
    const port: LlmPort = createFakeLlm([{ events }, { events: [END] }]);
    const stream: AsyncIterable<LlmEvent> = port.chat(messages, TOOLS, options);

    expect(typeof stream[Symbol.asyncIterator]).toBe('function');
    expect(await collect(stream)).toEqual(events);
    expect(await collect(port.chat(readable as Written[], TOOLS, noOptions))).toEqual([END]);
    expect(argsAreAnObject).toEqual({ id: 'n-1' });
  });

  test('#114 AC-1: every recorded event and error is valid against the published contract', () => {
    const schema = JSON.parse(
      readFileSync(new URL('../../../docs/tools/model-1.0.0.json', import.meta.url), 'utf8'),
    ) as { $defs: { error: { properties: { code: { enum: string[] } } } } };
    const ajv = new Ajv2020({ strict: true, allErrors: true });
    ajv.addSchema(schema, 'model');
    const isEvent = ajv.getSchema('model#/$defs/event')!;
    const isError = ajv.getSchema('model#/$defs/error')!;

    const types = new Set<string>();
    const codes = new Set<string>();
    for (const [file, scripts] of recorded()) {
      expect(scripts.length, file).toBeGreaterThan(0);
      for (const script of scripts) {
        expect(
          Object.keys(script).filter((key) => !['events', 'error', 'waits'].includes(key)),
          file,
        ).toEqual([]);
        for (const event of script.events) {
          expect(isEvent(event), `${file}: ${JSON.stringify(event)}`).toBe(true);
          types.add(event.type);
        }
        if (script.error) {
          expect(isError(script.error), `${file}: ${JSON.stringify(script.error)}`).toBe(true);
          codes.add(script.error.code);
        }
      }
    }
    expect([...types].sort()).toEqual(['end', 'text', 'tool_call']);
    expect([...codes].sort()).toEqual([...schema.$defs.error.properties.code.enum].sort());
    expect([...LLM_ERROR_CODES].sort()).toEqual([...schema.$defs.error.properties.code.enum].sort());
  });

  test('#114 AC-1: the package exports the port and the fake', () => {
    same<Equals<api.LlmPort, LlmPort>>(true);
    same<Equals<api.LlmEvent, LlmEvent>>(true);
    same<Equals<api.LlmMessage, LlmMessage>>(true);
    same<Equals<api.LlmTool, LlmTool>>(true);
    same<Equals<api.LlmOptions, LlmOptions>>(true);
    expect(api.LlmError === LlmError).toBe(true);
    expect(api.LLM_ERROR_CODES === LLM_ERROR_CODES).toBe(true);
    expect(api.createFakeLlm === createFakeLlm).toBe(true);
  });
});

describe('fake adapter', () => {
  test('#114 AC-2: each call plays the next recorded script, unchanged', async () => {
    const files = recorded();
    expect(files.length).toBeGreaterThan(0);
    for (const [file, scripts] of files) {
      const fake = createFakeLlm(structuredClone(scripts));
      for (const [i, script] of scripts.entries()) {
        const where = `${file}[${i}]`;
        const controller = new AbortController();
        const stream = fake.chat(MESSAGES, TOOLS, { signal: controller.signal });
        if (script.waits) {
          const iterator = stream[Symbol.asyncIterator]();
          for (const event of script.events) {
            expect((await iterator.next()).value, where).toEqual(event);
          }
          const pending = iterator.next();
          const reason = new Error(where);
          controller.abort(reason);
          await expect(pending).rejects.toBe(reason);
          continue;
        }
        const seen: LlmEvent[] = [];
        let failure: unknown;
        try {
          for await (const event of stream) seen.push(event);
        } catch (error) {
          failure = error;
        }
        expect(seen, where).toEqual(script.events);
        if (script.error) expect((failure as LlmError).code, where).toBe(script.error.code);
        else expect(failure === undefined, `${where}: ${String(failure)}`).toBe(true);
      }
      expect(fake.calls).toHaveLength(scripts.length);
      expect(fake.extraCalls).toBe(0);
    }
  });

  test('#114 AC-2: a call takes its script when chat() is called, also if it is aborted', async () => {
    const fake = createFakeLlm([
      { events: [text('first'), END] },
      { events: [text('second'), END] },
      { events: [text('third'), END] },
    ]);
    const controller = new AbortController();
    const reason = new Error('cancelled');
    controller.abort(reason);

    const first = fake.chat(MESSAGES, TOOLS, { signal: controller.signal });
    const second = fake.chat(MESSAGES, TOOLS, {});
    const third = fake.chat(MESSAGES, TOOLS, {});

    expect(await collect(third)).toEqual([text('third'), END]);
    expect(await collect(second)).toEqual([text('second'), END]);
    await expect(collect(first)).rejects.toBe(reason);
  });

  test('#114 AC-2: it keeps the messages and tools of each call as they were', async () => {
    const fake = createFakeLlm([{ events: [END] }, { events: [END] }]);
    const messages = structuredClone(MESSAGES);
    const tools = structuredClone(TOOLS);

    const first = fake.chat(messages, tools, {
      max_output_tokens: 1,
      output_schema: { name: 'answer', schema: { type: 'object' } },
    });
    messages.push({ role: 'assistant', content: 'Nine.' });
    tools.length = 0;
    const second = fake.chat(messages, tools, {});
    messages[0] = { role: 'user', content: 'changed' };
    messages.length = 1;

    expect(await collect(first)).toEqual([END]);
    expect(await collect(second)).toEqual([END]);
    expect(fake.calls).toEqual([
      { messages: MESSAGES, tools: TOOLS },
      { messages: [...MESSAGES, { role: 'assistant', content: 'Nine.' }], tools: [] },
    ]);
  });

  test('#114 AC-2: a call without a script fails outside the model errors and is remembered', async () => {
    const fake = createFakeLlm([{ events: [END] }]);
    await collect(fake.chat(MESSAGES, TOOLS, {}));
    expect(fake.extraCalls).toBe(0);

    const extra = fake.chat(MESSAGES, TOOLS, {});
    const error = await failureOf(extra);

    expect(error instanceof Error).toBe(true);
    expect(error instanceof LlmError).toBe(false);
    const code = (error as { code?: unknown }).code;
    expect((CODES as readonly unknown[]).includes(code)).toBe(false);

    // A caller that hides the error cannot hide the call.
    await collect(fake.chat(MESSAGES, [], {})).catch(() => {});
    expect(fake.extraCalls).toBe(2);
    expect(fake.calls).toHaveLength(3);
    expect(fake.calls[2]).toEqual({ messages: MESSAGES, tools: [] });
  });

  test('#114 AC-2: the fake reads no file and imports no test library', () => {
    const source = readFileSync(new URL('../src/adapters/llm/fake.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/['"](vitest|node:test|node:fs|node:fs\/promises)['"]/);
  });
});

const scriptOf = ({ events, then }: LlmScenario): Script => {
  if (then === 'finish') return { events };
  if (then === 'wait') return { events, waits: true };
  return { events, error: { code: then.fail } };
};
const fakeAdapter: LlmAdapterFactory = (scenario) => createFakeLlm([scriptOf(scenario)]);

describeLlmPort('fake', fakeAdapter);

// The fake with one thing broken: in what it is asked to do, or in the stream it gives back.
const withScenario =
  (change: (scenario: LlmScenario) => LlmScenario): LlmAdapterFactory =>
  (scenario) =>
    fakeAdapter(change(scenario));

type Chat = (inner: LlmPort, ...args: Parameters<LlmPort['chat']>) => AsyncIterable<LlmEvent>;
const withChat =
  (chat: Chat): LlmAdapterFactory =>
  async (scenario) => {
    const inner = await fakeAdapter(scenario);
    return { chat: (...args) => chat(inner, ...args) };
  };

const ignoringSignal = withChat((inner, messages, tools, options) =>
  inner.chat(messages, tools, { ...options, signal: undefined }),
);

const rethrowing = (change: (error: unknown, messages: readonly LlmMessage[]) => unknown) =>
  withChat((inner, messages, tools, options) => {
    const stream = inner.chat(messages, tools, options);
    return (async function* () {
      try {
        yield* stream;
      } catch (error) {
        throw change(error, messages);
      }
    })();
  });

// An LlmError made by the fake, so that no constructor is assumed.
const llmError = (code: LlmErrorCode): Promise<unknown> =>
  failureOf(createFakeLlm([{ events: [], error: { code } }]).chat(MESSAGES, TOOLS, {}));

const faulty: [string, LlmRule, LlmAdapterFactory][] = [
  [
    'two end events',
    completeAnswer,
    withScenario((s) => ({ ...s, events: [...s.events, ...s.events.filter((e) => e.type === 'end')] })),
  ],
  [
    'no end event',
    completeAnswer,
    withScenario((s) => ({ ...s, events: s.events.filter((e) => e.type !== 'end') })),
  ],
  [
    'an event after end',
    completeAnswer,
    withScenario((s) => ({ ...s, events: [...s.events, text('late')] })),
  ],
  [
    'end before a failure',
    failedAnswer,
    withScenario((s) => (typeof s.then === 'object' ? { ...s, events: [...s.events, END] } : s)),
  ],
  [
    'a failure that looks like a complete answer',
    failedAnswer,
    withScenario((s) => ({ events: [...s.events, END], then: 'finish' })),
  ],
  [
    'one code for every failure',
    failedAnswer,
    withScenario((s) =>
      typeof s.then === 'object' ? { ...s, then: { ...s.then, fail: 'unavailable' } } : s,
    ),
  ],
  ['an untyped failure', failedAnswer, rethrowing(() => new Error('boom'))],
  ['no abort before the call', abortBeforeTheCall, ignoringSignal],
  [
    'chat() that throws on an aborted signal',
    abortBeforeTheCall,
    withChat((inner, messages, tools, options) => {
      options?.signal?.throwIfAborted();
      return inner.chat(messages, tools, options);
    }),
  ],
  ['a cancellation reported as a model error', abortBeforeTheCall, rethrowing(() => new Error('wrapped'))],
  ['no abort between events', abortBetweenEvents, ignoringSignal],
  ['no abort while waiting', abortWhileWaiting, ignoringSignal],
  [
    'a stream that ends quietly on abort',
    abortWhileWaiting,
    withChat((inner, messages, tools, options) => {
      const stream = inner.chat(messages, tools, options);
      return (async function* () {
        try {
          yield* stream;
        } catch (error) {
          if (!options?.signal?.aborted) throw error;
        }
      })();
    }),
  ],
  [
    'a failure on an abort after end',
    abortAfterTheEnd,
    withChat((inner, messages, tools, options) => {
      const stream = inner.chat(messages, tools, options);
      return (async function* () {
        yield* stream;
        options?.signal?.throwIfAborted();
      })();
    }),
  ],
];

describe('contract suite', () => {
  test.each(faulty)('#114 AC-3: the check fails for an adapter with %s', async (_, rule, make) => {
    await expect(rule(make)).rejects.toThrow();
  });

  test('#114 AC-3: every code is tried before the first event and after some', async () => {
    const tried = new Set<string>();
    await failedAnswer((scenario) => {
      if (typeof scenario.then === 'object') {
        tried.add(`${scenario.then.fail} ${scenario.events.length > 0 ? 'after' : 'before'}`);
      }
      return fakeAdapter(scenario);
    });
    expect([...tried].sort()).toEqual(CODES.flatMap((code) => [`${code} after`, `${code} before`]).sort());
  });
});

describe('errors', () => {
  test.each(CODES)('#114 AC-4: a failure with %s says nothing about the call', async (code) => {
    const fake = createFakeLlm([
      { events: [], error: { code } },
      { events: [text('x')], error: { code } },
    ]);
    const marked: LlmMessage[] = [{ role: 'user', content: MESSAGE_MARKER }];
    const error = (await failureOf(fake.chat(marked, TOOLS, {}))) as LlmError;
    const other = (await failureOf(fake.chat(MESSAGES, [], {}))) as LlmError;

    expect(error instanceof LlmError && error instanceof Error).toBe(true);
    expect(error.code).toBe(code);
    const shown = [error.message, error.stack, JSON.stringify(error)].join('\n');
    expect(shown.includes(MESSAGE_MARKER)).toBe(false);
    expect('cause' in error).toBe(false);
    expect(JSON.stringify(error)).toBe(`{"code":"${code}"}`);
    // The message depends only on the code.
    expect(error.message.length).toBeGreaterThan(0);
    expect(error.message).toBe(other.message);
  });

  const leak = (
    change: (error: LlmError, content: string) => void,
  ): LlmAdapterFactory =>
    rethrowing((error, messages) => {
      change(error as LlmError, messages[0]!.content);
      return error;
    });

  const leaks: [string, LlmAdapterFactory][] = [
    ['the message', leak((error, content) => (error.message = content))],
    ['the stack', leak((error, content) => (error.stack = `${error.stack}\n${content}`))],
    ['the cause', leak((error, content) => (error.cause = new Error(content)))],
    ['another property', leak((error, content) => Object.assign(error, { detail: content }))],
    [
      'a hidden property',
      leak((error, content) => Object.defineProperty(error, 'raw', { value: content })),
    ],
    ['the JSON form', leak((error, content) => Object.assign(error, { toJSON: () => content }))],
    [
      'the provider body',
      (scenario) => {
        const { then } = scenario;
        if (typeof then !== 'object') return fakeAdapter(scenario);
        return {
          chat: () => ({
            [Symbol.asyncIterator]: (): AsyncIterator<LlmEvent> => ({
              next: async () => {
                const error = (await llmError(then.fail)) as LlmError;
                error.message = then.providerBody;
                throw error;
              },
            }),
          }),
        };
      },
    ],
  ];

  test.each(leaks)('#114 AC-4: the suite fails for an error that shows it in %s', async (_, make) => {
    await expect(errorsGiveTheCodeOnly(make)).rejects.toThrow();
  });

  test('#114 AC-4: the suite puts the second marker in the provider body', async () => {
    const bodies: string[] = [];
    await errorsGiveTheCodeOnly((scenario) => {
      if (typeof scenario.then === 'object') bodies.push(scenario.then.providerBody);
      return fakeAdapter(scenario);
    });
    expect(bodies).toHaveLength(CODES.length);
    expect(bodies.every((body) => body.includes(BODY_MARKER))).toBe(true);
  });
});

// The suite sends no max_output_tokens, so the wrapper runs it on a model declared free.
const limitedAdapter: LlmAdapterFactory = async (scenario) =>
  api.createLimitedLlm({
    llm: await fakeAdapter(scenario),
    model: 'free-model',
    usage: api.createMemoryLlmUsage(),
    clock: { now: () => new Date('2027-01-15T12:00:00.000Z'), sleep: async () => {} },
    config: api.loadLlmConfig({ LLM_PRICES: 'free-model=free' }),
  });

describe('#115 AC-13: the contract suite on the spend limit wrapper', () => {
  describeLlmPort('limited', limitedAdapter);

  test('#115 AC-13: a refusal arrives while iterating, and spend_limit is no model error code', async () => {
    const port = api.createLimitedLlm({
      llm: createFakeLlm([{ events: [END] }]),
      model: 'unpriced-model',
      usage: api.createMemoryLlmUsage(),
      clock: { now: () => new Date('2027-01-15T12:00:00.000Z'), sleep: async () => {} },
      config: api.loadLlmConfig({}),
    });
    const stream = port.chat(MESSAGES, TOOLS);
    const error = await failureOf(stream);
    expect((error as { code?: string }).code).toBe('spend_limit');
    expect(error instanceof api.SpendLimitError).toBe(true);
    expect(error instanceof LlmError).toBe(false);
    expect([...LLM_ERROR_CODES] as string[]).not.toContain('spend_limit');
  });
});
