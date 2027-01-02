// Contract suite of #114 that every LlmPort adapter runs. It is not a test file, so that another
// adapter can import it without running the cases of the fake again.
import { expect, test } from 'vitest';
import {
  LlmError,
  type LlmErrorCode,
  type LlmEvent,
  type LlmMessage,
  type LlmPort,
  type LlmTool,
} from '../src/ports/llm.ts';

/** What the adapter under test has to do in one call. */
export interface LlmScenario {
  /** The events to give, in order. */
  events: LlmEvent[];
  /** What follows them: the end of the stream, a failure, or silence until the signal aborts. */
  then: 'finish' | 'wait' | { fail: LlmErrorCode; providerBody: string };
}

/** Builds an adapter that plays the scenario on its first call. */
export type LlmAdapterFactory = (scenario: LlmScenario) => LlmPort | Promise<LlmPort>;

/** A rule rejects when the adapter breaks it. */
export type LlmRule = (make: LlmAdapterFactory) => Promise<void>;

export const CODES = [
  'unavailable',
  'timeout',
  'rate_limited',
  'invalid_output',
] as const satisfies readonly LlmErrorCode[];

export const MESSAGE_MARKER = 'marker-in-the-messages-7f3a';
export const BODY_MARKER = 'marker-in-the-provider-body-c91e';

const TEXT: LlmEvent = { type: 'text', text: 'The office ' };
const CALL: LlmEvent = { type: 'tool_call', id: 'call-1', name: 'search', arguments: { query: 'x' } };
const END: LlmEvent = {
  type: 'end',
  usage: { input_tokens: 10, output_tokens: 5, reasoning_tokens: null, cost_eur: null },
  duration_ms: 20,
  finish_reason: 'stop',
};

const MESSAGES: LlmMessage[] = [{ role: 'user', content: `Question ${MESSAGE_MARKER}` }];
const TOOLS: LlmTool[] = [{ name: 'search', description: 'Searches', parameters: { type: 'object' } }];

// Turns of the event loop that an adapter has to react to an abort. No time has to pass.
const TURNS = 100;
const turn = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

type Outcome = { result: IteratorResult<LlmEvent> } | { error: unknown };

const outcomeOf = (next: Promise<IteratorResult<LlmEvent>>): Promise<Outcome> =>
  next.then(
    (result) => ({ result }),
    (error: unknown) => ({ error }),
  );

async function open(make: LlmAdapterFactory, scenario: LlmScenario, signal?: AbortSignal) {
  const port = await make(scenario);
  // chat() itself never throws: every failure arrives from the iteration.
  return port.chat(MESSAGES, TOOLS, { signal })[Symbol.asyncIterator]();
}

async function drain(stream: AsyncIterator<LlmEvent>): Promise<{ events: LlmEvent[]; error?: unknown }> {
  const events: LlmEvent[] = [];
  try {
    for (let next = await stream.next(); !next.done; next = await stream.next()) events.push(next.value);
  } catch (error) {
    return { events, error };
  }
  return { events };
}

async function read(stream: AsyncIterator<LlmEvent>, expected: LlmEvent[]): Promise<void> {
  for (const event of expected) {
    const next = await stream.next();
    expect(next.done ? undefined : next.value).toEqual(event);
  }
}

// The stream must fail with the reason of the signal, and give nothing else afterwards.
async function expectCancelled(
  stream: AsyncIterator<LlmEvent>,
  pending: Promise<Outcome>,
  reason: Error,
): Promise<void> {
  let settled = false;
  void pending.then(() => (settled = true));
  for (let i = 0; i < TURNS && !settled; i++) await turn();
  expect(settled, 'the stream did not react to the abort').toBe(true);

  const outcome = await pending;
  expect('result' in outcome, 'the stream went on, or ended without an error').toBe(false);
  const error = 'error' in outcome ? outcome.error : undefined;
  expect(error === reason, `not the reason of the signal: ${String(error)}`).toBe(true);

  const after = await outcomeOf(stream.next());
  expect('result' in after && !after.result.done, 'an event after the abort').toBe(false);
}

export const completeAnswer: LlmRule = async (make) => {
  for (const events of [
    [END],
    [TEXT, CALL, END],
    [CALL, TEXT, END],
  ]) {
    const { events: seen, error } = await drain(await open(make, { events, then: 'finish' }));
    expect(error === undefined, `a complete answer failed: ${String(error)}`).toBe(true);
    expect(seen.filter((event) => event.type === 'end')).toHaveLength(1);
    expect(seen.at(-1)?.type).toBe('end');
    // The values of `end` are measured by the adapter; the other events are the ones given.
    expect(seen.slice(0, -1)).toEqual(events.slice(0, -1));
  }
};

export const failedAnswer: LlmRule = async (make) => {
  for (const code of CODES) {
    for (const events of [[], [TEXT, CALL]]) {
      const then = { fail: code, providerBody: 'provider failure' };
      const { events: seen, error } = await drain(await open(make, { events, then }));
      expect(seen).toEqual(events);
      expect(error instanceof LlmError, `${code}: not an LlmError: ${String(error)}`).toBe(true);
      expect((error as LlmError).code).toBe(code);
    }
  }
};

export const abortBeforeTheCall: LlmRule = async (make) => {
  const controller = new AbortController();
  const reason = new Error('cancelled by the caller');
  controller.abort(reason);
  const stream = await open(make, { events: [TEXT, END], then: 'finish' }, controller.signal);
  await expectCancelled(stream, outcomeOf(stream.next()), reason);
};

export const abortBetweenEvents: LlmRule = async (make) => {
  const events = [TEXT, CALL, END];
  for (const given of [1, 2]) {
    const controller = new AbortController();
    const reason = new Error('cancelled by the caller');
    const stream = await open(make, { events, then: 'finish' }, controller.signal);
    await read(stream, events.slice(0, given));
    controller.abort(reason);
    await expectCancelled(stream, outcomeOf(stream.next()), reason);
  }
};

export const abortWhileWaiting: LlmRule = async (make) => {
  for (const events of [[], [TEXT]]) {
    const controller = new AbortController();
    const reason = new Error('cancelled by the caller');
    const stream = await open(make, { events, then: 'wait' }, controller.signal);
    await read(stream, events);
    let settled = false;
    const pending = outcomeOf(stream.next());
    void pending.then(() => (settled = true));
    for (let i = 0; i < TURNS; i++) await turn();
    expect(settled, 'the stream did not wait for the next event').toBe(false);
    controller.abort(reason);
    await expectCancelled(stream, pending, reason);
  }
};

export const abortAfterTheEnd: LlmRule = async (make) => {
  const controller = new AbortController();
  const stream = await open(make, { events: [TEXT, END], then: 'finish' }, controller.signal);
  await read(stream, [TEXT]);
  const end = await stream.next();
  expect(end.done ? undefined : end.value.type).toBe('end');
  controller.abort(new Error('too late'));
  const { events, error } = await drain(stream);
  expect(error === undefined, `failed after the end: ${String(error)}`).toBe(true);
  expect(events).toEqual([]);
};

// Every string that can be reached from a value, hidden and inherited error fields included.
function textsOf(value: unknown, seen = new Set<unknown>()): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value !== 'object' || value === null || seen.has(value)) return [];
  seen.add(value);
  const keys = new Set<PropertyKey>(Reflect.ownKeys(value));
  if (value instanceof Error) for (const key of ['name', 'message', 'stack', 'cause']) keys.add(key);
  return [...keys].flatMap((key) => [
    String(key),
    ...textsOf((value as Record<PropertyKey, unknown>)[key], seen),
  ]);
}

export const errorsGiveTheCodeOnly: LlmRule = async (make) => {
  for (const code of CODES) {
    const then = { fail: code, providerBody: `{"error":"${BODY_MARKER}"}` };
    const { error } = await drain(await open(make, { events: [], then }));
    expect(error instanceof LlmError, `${code}: not an LlmError`).toBe(true);
    const failure = error as LlmError;
    expect(failure.code).toBe(code);
    const all = [...textsOf(failure), JSON.stringify(failure), String(failure)].join('\n');
    expect(all.includes(MESSAGE_MARKER), `${code}: the error shows the messages`).toBe(false);
    expect(all.includes(BODY_MARKER), `${code}: the error shows the provider body`).toBe(false);
    expect(failure.cause === undefined, `${code}: the error has a cause`).toBe(true);
    expect(JSON.stringify(failure)).toBe(JSON.stringify({ code }));
    const standard = ['name', 'message', 'stack'];
    expect(Reflect.ownKeys(failure).filter((key) => !standard.includes(String(key)))).toEqual(['code']);
  }
};

export function describeLlmPort(adapter: string, make: LlmAdapterFactory): void {
  const rules: [string, LlmRule][] = [
    ['AC-3: a complete answer has one end, as its last event', completeAnswer],
    ['AC-3: a failed answer has no end and fails with each code', failedAnswer],
    ['AC-3: an abort before the call stops the stream', abortBeforeTheCall],
    ['AC-3: an abort between two events stops the stream', abortBetweenEvents],
    ['AC-3: an abort while waiting stops the stream', abortWhileWaiting],
    ['AC-3: an abort after the end changes nothing', abortAfterTheEnd],
    ['AC-4: an error gives its code and nothing of the call or the provider', errorsGiveTheCodeOnly],
  ];
  for (const [title, rule] of rules) {
    test(`#114 ${title} (${adapter})`, () => rule(make));
  }
}
