// Shared cases of #115: the monthly spend limit of the model. It is not a test file, so that the
// in-memory store, PGlite and a real server run the same cases.
//
// Money is observed in micro-euros. The model `unit` costs 1 EUR per million output tokens and nothing
// for input, so the worst case of a call is `max_output_tokens` micro-euros.
import { describe, expect, test } from 'vitest';
import {
  createFakeLlm,
  createLimitedLlm,
  createMemoryLlmUsage,
  createPostgresLlmUsage,
  loadLlmConfig,
  SpendLimitError,
  type Db,
  type LlmEvent,
  type LlmMessage,
  type LlmOptions,
  type LlmPort,
  type LlmTool,
} from '../src/index.ts';

export type Usage = ReturnType<typeof createMemoryLlmUsage>;
type Script = Parameters<typeof createFakeLlm>[0][number];
type Reported = Partial<Extract<LlmEvent, { type: 'end' }>['usage']>;

const PRICES =
  'unit=0/1,unit-b=0/1,priced=2/3,input=1/0,tiny=0.000001/0.000001,free-model=free';
const NOON = '2027-01-15T12:00:00.000Z';

const MESSAGES: LlmMessage[] = [{ role: 'user', content: 'When does the office open? marker-5d1e' }];
const TEXT: LlmEvent = { type: 'text', text: 'The office ' };

const end = (usage: Reported = {}): LlmEvent => ({
  type: 'end',
  usage: { input_tokens: null, output_tokens: null, reasoning_tokens: null, cost_eur: null, ...usage },
  duration_ms: 1,
  finish_reason: 'stop',
});

// Gives one event and then nothing: the call is never settled.
const OPEN: Script = { events: [TEXT], waits: true };

const eur = (micro: number): string =>
  `${Math.floor(micro / 1_000_000)}.${String(micro % 1_000_000).padStart(6, '0')}`;

function clockAt(iso: string) {
  let now = new Date(iso);
  return {
    now: () => new Date(now),
    sleep: async () => {},
    set: (next: string) => {
      now = new Date(next);
    },
  };
}

interface Setup {
  usage: Usage;
  model?: string;
  /** The monthly limit in micro-euros. */
  limit?: number;
  clock?: ReturnType<typeof clockAt>;
  script?: Script;
  llm?: LlmPort;
}

function limited({ usage, model = 'unit', limit = 100_000_000, clock = clockAt(NOON), script, llm }: Setup) {
  const inner = createFakeLlm([script ?? { events: [end({ output_tokens: 1 })] }]);
  const config = loadLlmConfig({ LLM_MONTHLY_LIMIT_EUR: eur(limit), LLM_PRICES: PRICES });
  const port = createLimitedLlm({ llm: llm ?? inner, model, usage, clock, config });
  return { port, inner };
}

const start = (port: LlmPort, options: LlmOptions = { max_output_tokens: 1000 }) =>
  port.chat(MESSAGES, [], options)[Symbol.asyncIterator]();

async function collect(port: LlmPort, options?: LlmOptions): Promise<LlmEvent[]> {
  const stream = start(port, options);
  const events: LlmEvent[] = [];
  for (let next = await stream.next(); !next.done; next = await stream.next()) events.push(next.value);
  return events;
}

// What the call failed with; `undefined` when it did not fail.
const failureOf = (call: Promise<unknown>): Promise<unknown> =>
  call.then(
    () => undefined,
    (error: unknown) => error,
  );

const codeOf = (error: unknown): unknown => (error as { code?: unknown } | undefined)?.code;

// The month of `clock` holds `held` micro-euros: a call of one micro-euro does not fit under a limit
// of `held` and fits under one more. The second call adds to the month, so this is used last.
async function holds(usage: Usage, held: number, clock = clockAt(NOON)): Promise<void> {
  const one = { max_output_tokens: 1 };
  const under = limited({ usage, limit: held, clock });
  const refused = await failureOf(collect(under.port, one));
  expect(codeOf(refused), `the month holds less than ${held} micro-euros`).toBe('spend_limit');
  const exact = limited({ usage, limit: held + 1, clock });
  const accepted = await failureOf(collect(exact.port, one));
  expect(accepted === undefined, `the month holds more than ${held} micro-euros: ${String(accepted)}`).toBe(
    true,
  );
}

// Behaviour that every usage store gives. `open` gives an empty store.
export function usageContract(open: () => Promise<Usage>): void {
  describe('spend limit', () => {
    test('#115 AC-2: nothing is reserved or asked until the first next()', async () => {
      const usage = await open();
      const { port, inner } = limited({ usage });
      port.chat(MESSAGES, [], { max_output_tokens: 1000 });
      expect(inner.calls).toHaveLength(0);
      await holds(usage, 0);
    });

    test('#115 AC-3: a call over the limit is refused, and one that fits exactly is made', async () => {
      const usage = await open();
      await collect(limited({ usage, script: { events: [end({ cost_eur: 0.0006 })] } }).port);

      const over = limited({ usage, limit: 1599 });
      const error = await failureOf(collect(over.port));
      expect(error instanceof SpendLimitError, String(error)).toBe(true);
      expect(codeOf(error)).toBe('spend_limit');
      expect(over.inner.calls).toHaveLength(0);

      const exact = limited({ usage, limit: 1600, script: OPEN });
      expect((await start(exact.port).next()).value).toEqual(TEXT);
      expect(exact.inner.calls).toHaveLength(1);
      await holds(usage, 1600);
    });

    test.each([
      ['the model fails', async (usage: Usage) => {
        const { port } = limited({ usage, script: { events: [TEXT], error: { code: 'timeout' } } });
        expect(codeOf(await failureOf(collect(port)))).toBe('timeout');
      }],
      ['the caller cancels', async (usage: Usage) => {
        const controller = new AbortController();
        const reason = new Error('cancelled by the caller');
        const { port } = limited({ usage, script: OPEN });
        const stream = start(port, { max_output_tokens: 1000, signal: controller.signal });
        await stream.next();
        const pending = failureOf(stream.next());
        controller.abort(reason);
        expect((await pending) === reason).toBe(true);
      }],
      ['the caller stops iterating', async (usage: Usage) => {
        const { port } = limited({ usage, script: { events: [TEXT, end({ cost_eur: 0 })] } });
        for await (const event of port.chat(MESSAGES, [], { max_output_tokens: 1000 })) {
          if (event.type === 'text') break;
        }
      }],
      ['the iteration is abandoned, as when the process dies', async (usage: Usage) => {
        const { port } = limited({ usage, script: { events: [TEXT, end({ cost_eur: 0 })] } });
        await start(port).next();
      }],
    ])('#115 AC-4: the whole reservation stays when %s', async (_, run) => {
      const usage = await open();
      await run(usage);
      await holds(usage, 1000);
    });

    test('#115 AC-4: a signal already aborted gives its reason and stores nothing', async () => {
      const usage = await open();
      const controller = new AbortController();
      const reason = new Error('cancelled before the call');
      controller.abort(reason);
      const { port, inner } = limited({ usage });
      const error = await failureOf(collect(port, { max_output_tokens: 1000, signal: controller.signal }));
      expect(error === reason, String(error)).toBe(true);
      expect(inner.calls).toHaveLength(0);
      await holds(usage, 0);
    });

    test('#115 AC-5: of two calls at once with room for one, exactly one is accepted', async () => {
      for (let round = 0; round < 5; round++) {
        const usage = await open();
        const calls = ['unit', 'unit-b'].map((model) =>
          limited({ usage, model, limit: 1500, script: OPEN }),
        );
        const results = await Promise.allSettled(calls.map(({ port }) => start(port).next()));
        expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
        const refused = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
        expect(codeOf(refused.reason)).toBe('spend_limit');
        expect(calls.reduce((n, { inner }) => n + inner.calls.length, 0)).toBe(1);
        await holds(usage, 1000);
      }
    });

    test.each([
      ['with no configuration', {}],
      ['with prices and no limit', { LLM_PRICES: PRICES }],
      ['with a limit and no prices', { LLM_MONTHLY_LIMIT_EUR: '100' }],
    ])('#115 AC-6: a paid model is refused %s, and nothing is stored', async (_, env) => {
      const usage = await open();
      const inner = createFakeLlm([{ events: [end()] }]);
      const port = createLimitedLlm({
        llm: inner,
        model: 'unit',
        usage,
        clock: clockAt(NOON),
        config: loadLlmConfig(env),
      });
      expect(codeOf(await failureOf(collect(port)))).toBe('spend_limit');
      expect(inner.calls).toHaveLength(0);
      await holds(usage, 0);
    });

    test.each([
      ['with max_output_tokens', { max_output_tokens: 1000 }],
      ['without max_output_tokens', {}],
    ])('#115 AC-7: a free model is called %s, at limit 0 and over the limit', async (_, options) => {
      const usage = await open();
      const free = (limit: number) => limited({ usage, model: 'free-model', limit });
      const atZero = free(0);
      await collect(atZero.port, options);
      expect(atZero.inner.calls).toHaveLength(1);
      await collect(limited({ usage, script: { events: [end({ cost_eur: 0.002 })] } }).port);
      const reached = free(1000);
      await collect(reached.port, options);
      expect(reached.inner.calls).toHaveLength(1);
      await holds(usage, 2000);
    });

    test.each([
      ['a model without a price', 'unknown-model', { max_output_tokens: 1 }],
      ['no max_output_tokens', 'unit', {}],
      ['max_output_tokens 0', 'unit', { max_output_tokens: 0 }],
      ['max_output_tokens -1', 'unit', { max_output_tokens: -1 }],
      ['max_output_tokens 1.5', 'unit', { max_output_tokens: 1.5 }],
      ['max_output_tokens NaN', 'unit', { max_output_tokens: NaN }],
    ])('#115 AC-8: %s is refused with room in the month, and nothing is stored', async (_, model, options) => {
      const usage = await open();
      const { port, inner } = limited({ usage, model });
      const error = await failureOf(collect(port, options));
      expect(codeOf(error), String(error)).toBe('spend_limit');
      expect(inner.calls).toHaveLength(0);
      await holds(usage, 0);
    });

    test('#115 AC-8: each cause has its fixed message, and the error has only the code', async () => {
      const usage = await open();
      const errorOf = async (model: string, options: LlmOptions, limit?: number) =>
        (await failureOf(collect(limited({ usage, model, limit }).port, options))) as Error;
      const causes = async () => [
        await errorOf('unit', { max_output_tokens: 7391 }, 0),
        await errorOf('unknown-model', { max_output_tokens: 7391 }),
        await errorOf('unit', {}),
      ];
      const errors = await causes();
      const messages = errors.map((error) => error.message);
      expect(new Set(messages).size).toBe(3);
      expect((await causes()).map((error) => error.message)).toEqual(messages);
      for (const error of errors) {
        expect(error instanceof SpendLimitError, String(error)).toBe(true);
        expect(error.message).not.toMatch(/\d|unit|unknown-model|office|marker/);
        expect(error.cause === undefined).toBe(true);
        const standard = ['name', 'message', 'stack'];
        expect(Reflect.ownKeys(error).filter((key) => !standard.includes(String(key)))).toEqual(['code']);
      }
    });

    // The worst case of `unit` with 1000 tokens is 1000 micro-euros.
    test.each<[string, string, Reported, number]>([
      ['the reported cost', 'unit', { cost_eur: 0.00025, output_tokens: 900 }, 250],
      ['a reported cost of 0', 'unit', { cost_eur: 0, output_tokens: 900 }, 0],
      ['a reported cost over the worst case', 'unit', { cost_eur: 0.005 }, 5000],
      ['tokens by price, the count with price 0 missing', 'unit', { output_tokens: 500 }, 500],
      [
        'tokens by price, reasoning not charged twice',
        'priced',
        { input_tokens: 1000, output_tokens: 500, reasoning_tokens: 400 },
        3500,
      ],
      ['a needed token count missing', 'unit', { input_tokens: 10 }, 1000],
      ['a negative cost', 'unit', { cost_eur: -1, output_tokens: 500 }, 500],
      ['a cost that is NaN', 'unit', { cost_eur: NaN, output_tokens: 500 }, 500],
      ['an infinite cost', 'unit', { cost_eur: Infinity, output_tokens: 500 }, 500],
      ['a negative token count', 'unit', { output_tokens: -5 }, 1000],
      ['a token count that is not whole', 'unit', { output_tokens: 1.5 }, 1000],
      ['a free model without a cost', 'free-model', { input_tokens: 10, output_tokens: 10 }, 0],
      ['a cost reported for a free model', 'free-model', { cost_eur: 0.000007 }, 7],
    ])('#115 AC-9: settles %s', async (_, model, reported, held) => {
      const usage = await open();
      const { port } = limited({ usage, model, script: { events: [end(reported)] } });
      expect(await collect(port)).toEqual([end(reported)]);
      await holds(usage, held);
    });

    test.each([
      ['a day', '2027-01-15T23:59:59.999Z', '2027-01-16T00:00:00.001Z'],
      ['a month', '2027-01-31T23:59:59.999Z', '2027-02-01T00:00:00.001Z'],
    ])('#115 AC-10: a call that ends after %s settles where it was reserved', async (_, before, after) => {
      const usage = await open();
      const clock = clockAt(before);
      const script = { events: [TEXT, end({ cost_eur: 0.0002 })] };
      const stream = start(limited({ usage, clock, script }).port);
      await stream.next();
      clock.set(after);
      await stream.next();
      await holds(usage, 200, clockAt(before));
      // In the same month the probe above has added its own micro-euro.
      await holds(usage, before.slice(0, 7) === after.slice(0, 7) ? 201 : 0, clockAt(after));
    });

    test('#115 AC-11: the month is the sum of its days and models, and of no other month', async () => {
      const usage = await open();
      const spend = (iso: string, model: string, cost: number) =>
        collect(
          limited({ usage, model, clock: clockAt(iso), script: { events: [end({ cost_eur: cost })] } }).port,
        );
      await spend('2026-01-15T12:00:00.000Z', 'unit', 0.5);
      await spend('2026-12-31T23:59:59.999Z', 'unit', 0.5);
      await spend('2027-02-01T00:00:00.000Z', 'unit', 0.5);
      await spend('2027-01-01T00:00:00.000Z', 'unit', 0.0001);
      await spend('2027-01-31T23:59:59.999Z', 'unit-b', 0.0002);
      // Never settled.
      await start(limited({ usage, script: OPEN }).port).next();
      await holds(usage, 1300);
    });

    test('#115 AC-12: 0.1 and 0.2 fit a limit of 0.3 exactly', async () => {
      const usage = await open();
      for (const max_output_tokens of [100_000, 200_000]) {
        const { port } = limited({
          usage,
          limit: 300_000,
          script: { events: [end({ cost_eur: max_output_tokens / 1_000_000 })] },
        });
        await collect(port, { max_output_tokens });
      }
      await holds(usage, 300_000);
    });

    test('#115 AC-16: without a stored reservation no call is made, for a free model too', async () => {
      const failure = new Error('the store is down');
      const store = await open();
      const usage: Usage = {
        reserve: () => Promise.reject(failure),
        settle: (...args: Parameters<Usage['settle']>) => store.settle(...args),
      };
      for (const model of ['unit', 'free-model']) {
        const { port, inner } = limited({ usage, model });
        const error = await failureOf(collect(port));
        expect(error === failure, `${model}: ${String(error)}`).toBe(true);
        expect(inner.calls).toHaveLength(0);
      }
    });

    test('#115 AC-16: a failed settlement keeps the answer and the reservation', async () => {
      const store = await open();
      let settlements = 0;
      const usage: Usage = {
        reserve: (...args: Parameters<Usage['reserve']>) => store.reserve(...args),
        settle: () => {
          settlements += 1;
          return Promise.reject(new Error('the store is down'));
        },
      };
      const events = [TEXT, end({ cost_eur: 0.000001 })];
      expect(await collect(limited({ usage, script: { events } }).port)).toEqual(events);
      expect(settlements).toBe(1);
      await holds(store, 1000);
    });
  });
}

interface Row {
  day: string;
  model: string;
  calls: string;
  input: string;
  output: string;
  reasoning: string;
  cost: string;
}

const rows = async (db: Db): Promise<Row[]> =>
  (
    await db.query<Row>(
      `select day::text as day, model, calls::text as calls,
              coalesce(input_tokens, 0)::text as input, coalesce(output_tokens, 0)::text as output,
              coalesce(reasoning_tokens, 0)::text as reasoning, cost_eur::text as cost
         from llm_usage order by day, model`,
    )
  ).rows;

const row = (extra: Partial<Row> = {}): Row => ({
  day: '2027-01-15',
  model: 'unit',
  calls: '1',
  input: '0',
  output: '0',
  reasoning: '0',
  cost: '0.001000000000',
  ...extra,
});

const picoOf = (cost: string): bigint => BigInt(cost.replace('.', ''));

// What the PostgreSQL store writes. `open` gives an empty, migrated database.
export function usageRows(open: () => Promise<Db>): void {
  describe('llm_usage rows', () => {
    test('#115 AC-2: the worst case is stored before the model is asked, the real usage before end', async () => {
      const db = await open();
      const usage = createPostgresLlmUsage(db);
      const log: string[] = [];
      const logged: Usage = {
        reserve: async (...args: Parameters<Usage['reserve']>) => {
          const result = await usage.reserve(...args);
          log.push('reserved');
          return result;
        },
        settle: (...args: Parameters<Usage['settle']>) => usage.settle(...args),
      };
      let asked: Row[] = [];
      const llm: LlmPort = {
        chat: () => {
          log.push('chat');
          return (async function* () {
            asked = await rows(db);
            yield end({ input_tokens: 40, output_tokens: 7, reasoning_tokens: 3, cost_eur: 0.000009 });
          })();
        },
      };
      const stream = start(limited({ usage: logged, llm }).port);
      expect((await stream.next()).done).toBe(false);
      expect(log).toEqual(['reserved', 'chat']);
      expect(asked).toEqual([row()]);
      // The caller has `end` and asks for nothing more.
      expect(await rows(db)).toEqual([
        row({ input: '40', output: '7', reasoning: '3', cost: '0.000009000000' }),
      ]);
    });

    test('#115 AC-2: the input bound counts the UTF-8 bytes of messages, tools and output_schema', async () => {
      const db = await open();
      const usage = createPostgresLlmUsage(db);
      const messages: LlmMessage[] = [{ role: 'user', content: '€'.repeat(1000) }];
      const tools: LlmTool[] = [
        { name: 'search', description: 'd'.repeat(500), parameters: { type: 'object' } },
      ];
      const output_schema = { name: 'answer', schema: { description: 'ñ'.repeat(500) } };
      // `input` costs 1 micro-euro per input token and nothing for output.
      const { port } = limited({ usage, model: 'input', script: { events: [], error: { code: 'timeout' } } });
      await failureOf(
        port.chat(messages, tools, { max_output_tokens: 10, output_schema })[Symbol.asyncIterator]().next(),
      );
      const stored = await rows(db);
      expect(stored).toHaveLength(1);
      const tokens = Number(picoOf(stored[0]!.cost) / 1_000_000n);
      const bytes = [messages, tools, output_schema.schema]
        .map((part) => Buffer.byteLength(JSON.stringify(part)))
        .reduce((a, b) => a + b);
      const least = 2 * bytes + 1024 + 32 * 2;
      expect(tokens).toBeGreaterThanOrEqual(least);
      // Room for the way the three JSON texts are put together.
      expect(tokens).toBeLessThanOrEqual(least + 200);
    });

    test('#115 AC-3: a refused call does not change the stored usage', async () => {
      const db = await open();
      const usage = createPostgresLlmUsage(db);
      await collect(limited({ usage, script: { events: [end({ cost_eur: 0.0006 })] } }).port);
      const before = await rows(db);
      expect(before).toHaveLength(1);
      for (const model of ['unit', 'unit-b']) {
        expect(codeOf(await failureOf(collect(limited({ usage, model, limit: 1599 }).port)))).toBe(
          'spend_limit',
        );
      }
      expect(await rows(db)).toEqual(before);
    });

    test('#115 AC-4: each abandoned or failed call is counted', async () => {
      const db = await open();
      const usage = createPostgresLlmUsage(db);
      await start(limited({ usage, script: OPEN }).port).next();
      await failureOf(collect(limited({ usage, script: { events: [], error: { code: 'unavailable' } } }).port));
      expect(await rows(db)).toEqual([row({ calls: '2', cost: '0.002000000000' })]);
    });

    test('#115 AC-7: a free model is counted with its reported tokens', async () => {
      const db = await open();
      const usage = createPostgresLlmUsage(db);
      const script = { events: [end({ input_tokens: 12, output_tokens: 8, reasoning_tokens: 2 })] };
      await collect(limited({ usage, model: 'free-model', limit: 0, script }).port, {});
      expect(await rows(db)).toEqual([
        row({ model: 'free-model', input: '12', output: '8', reasoning: '2', cost: '0.000000000000' }),
      ]);
    });

    test('#115 AC-9: a missing needed count keeps the reservation and adds what was reported', async () => {
      const db = await open();
      const usage = createPostgresLlmUsage(db);
      const stream = start(
        limited({ usage, model: 'priced', script: { events: [TEXT, end({ output_tokens: 5 })] } }).port,
      );
      await stream.next();
      const [reserved] = await rows(db);
      await stream.next();
      expect(await rows(db)).toEqual([{ ...reserved!, output: '5' }]);
    });

    test('#115 AC-9: token columns add up only valid reported counts', async () => {
      const db = await open();
      const usage = createPostgresLlmUsage(db);
      for (const reported of [
        { input_tokens: 3, output_tokens: 4, reasoning_tokens: 1, cost_eur: 0 },
        { input_tokens: -3, output_tokens: 1.5, reasoning_tokens: NaN, cost_eur: 0 },
        { cost_eur: 0 },
      ]) {
        await collect(limited({ usage, script: { events: [end(reported)] } }).port);
      }
      expect(await rows(db)).toEqual([
        row({ calls: '3', input: '3', output: '4', reasoning: '1', cost: '0.000000000000' }),
      ]);
    });

    test.each<[string, string, Reported, string]>([
      ['a cost in exponent form', 'unit', { cost_eur: 1e-7 }, '0.000000100000'],
      ['a cost under 12 decimals, rounded up', 'unit', { cost_eur: 1e-13 }, '0.000000000001'],
      ['a cost with more than 12 decimals, rounded up', 'unit', { cost_eur: 0.0000010000001 }, '0.000001000001'],
      ['tokens by the smallest price', 'tiny', { input_tokens: 1, output_tokens: 2 }, '0.000000000003'],
    ])('#115 AC-12: stores %s', async (_, model, reported, cost) => {
      const db = await open();
      const usage = createPostgresLlmUsage(db);
      await collect(limited({ usage, model, script: { events: [end(reported)] } }).port);
      expect((await rows(db)).map((stored) => stored.cost)).toEqual([cost]);
    });

    test('#115 AC-10: only the row of the day of the reservation changes', async () => {
      const db = await open();
      const usage = createPostgresLlmUsage(db);
      const clock = clockAt('2027-01-31T23:59:59.999Z');
      const script = { events: [TEXT, end({ output_tokens: 3 })] };
      const stream = start(limited({ usage, clock, script }).port);
      await stream.next();
      clock.set('2027-02-01T00:00:00.001Z');
      // A row of the new day exists, and stays as it is.
      await start(limited({ usage, clock, script: OPEN }).port).next();
      await stream.next();
      expect(await rows(db)).toEqual([
        row({ day: '2027-01-31', output: '3', cost: '0.000003000000' }),
        row({ day: '2027-02-01' }),
      ]);
    });

    test('#115 AC-11: usage stored before a restart counts', async () => {
      const db = await open();
      await start(limited({ usage: createPostgresLlmUsage(db), script: OPEN }).port).next();
      await holds(createPostgresLlmUsage(db), 1000);
    });
  });
}

// Only a real server has two sessions: the reservation must wait for the lock and then add up the
// month in a statement of its own, which sees what was written while it waited.
export function usageLock(open: () => Promise<Db>): void {
  test('#115 AC-5: a reservation waits for the lock and counts what was stored meanwhile', async () => {
    const db = await open();
    const key = [1_986_359_924, 3];
    const { port, inner } = limited({ usage: createPostgresLlmUsage(db), limit: 1500 });
    let call: Promise<unknown> | undefined;
    await db.session(async (query) => {
      await query('select pg_advisory_lock($1::int, $2::int)', key);
      try {
        call = failureOf(start(port).next());
        await expect
          .poll(
            async () =>
              (
                await query<{ n: number }>(
                  `select count(*)::int as n from pg_locks
                    where locktype = 'advisory' and not granted
                      and classid = $1::int::oid and objid = $2::int::oid`,
                  key,
                )
              ).rows[0]!.n,
            { timeout: 5000 },
          )
          .toBe(1);
        await query(
          `insert into llm_usage
             (day, model, calls, input_tokens, output_tokens, reasoning_tokens, cost_eur)
           values ('2027-01-01', 'unit-b', 1, 0, 0, 0, 0.000900)`,
        );
      } finally {
        await query('select pg_advisory_unlock($1::int, $2::int)', key);
      }
    });
    expect(codeOf(await call)).toBe('spend_limit');
    expect(inner.calls).toHaveLength(0);
  });
}
