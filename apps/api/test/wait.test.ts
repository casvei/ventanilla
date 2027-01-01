import { describe, expect, test } from 'vitest';
import { runCli } from '../src/cli.ts';
import type { Db } from '../src/index.ts';

const URL_ = 'postgres://someone:s3cretpw@db.example.test:6543/inventory';
const LOADED = /^Loaded graph 1\.0\.0: 85 nodes, 108 edges, \d+ variables\n$/;

const failure = (message: string, code?: string): Error =>
  Object.assign(new Error(message), code === undefined ? {} : { code });

const refused = () => failure('connect ECONNREFUSED 127.0.0.1:6543', 'ECONNREFUSED');

// The errors of a server that is still starting.
const STARTING: [string, () => Error][] = [
  ['ECONNREFUSED', refused],
  [
    'ECONNREFUSED on every address',
    () => Object.assign(new AggregateError([refused(), refused()]), { code: 'ECONNREFUSED' }),
  ],
  ['ECONNRESET', () => failure('read ECONNRESET', 'ECONNRESET')],
  ['SQLSTATE 57P03', () => failure('the database system is starting up', '57P03')],
  ['a connection closed by the server', () => failure('Connection terminated unexpectedly')],
];

const LASTING: [string, () => Error][] = [
  ['a wrong password', () => failure('password authentication failed', '28P01')],
  ['an unknown host', () => failure('getaddrinfo ENOTFOUND db.example.test', 'ENOTFOUND')],
  ['a missing database', () => failure('database "inventory" does not exist', '3D000')],
];

// A database that accepts everything and holds nothing.
const emptyDb = (): Db => {
  const db: Db = {
    query: async () => ({ rows: [] }),
    exec: async () => {},
    transaction: (run) => run(db),
    session: (run) => run(db.query),
  };
  return db;
};

// Runs `graph load` against a server whose attempt number `n` fails with `fail(n)`.
// Time passes only on the clock: by `sleep`, and by `attemptMs` for each attempt.
async function load(fail: (n: number) => Error | undefined, attemptMs = 0) {
  let now = 1_000_000;
  const sleeps: number[] = [];
  let attempts = 0;
  let closed = 0;
  const result = await runCli(['graph', 'load'], {
    transport: async () => {
      throw new Error('no request expected');
    },
    env: { DATABASE_URL: URL_ },
    clock: {
      now: () => new Date(now),
      sleep: async (ms) => {
        sleeps.push(ms);
        now += ms;
      },
    },
    connect: async (url) => {
      expect(url).toBe(URL_);
      attempts += 1;
      now += attemptMs;
      // Stops a wait without a limit.
      const error = attempts > 200 ? failure('too many attempts') : fail(attempts);
      if (error) throw error;
      return {
        db: emptyDb(),
        close: async () => {
          closed += 1;
        },
      };
    },
  });
  return { ...result, attempts, sleeps, closed, elapsed: now - 1_000_000 };
}

function expectOneMessage(stderr: string): void {
  expect(stderr.split('\n').filter((line) => line !== '')).toHaveLength(1);
  for (const part of ['db.example.test', '6543', 'inventory']) expect(stderr).toContain(part);
  expect(stderr).not.toContain('s3cretpw');
  expect(stderr).not.toMatch(/\n\s+at |\bat .+:\d+:\d+/);
}

describe('AC-4: a server that is still starting', () => {
  test.each(STARTING)('is tried again every 500 ms after %s', async (_, error) => {
    const result = await load((n) => (n <= 3 ? error() : undefined));
    expect(result).toMatchObject({ exitCode: 0, stderr: '', attempts: 4, closed: 1 });
    expect(result.stdout).toMatch(LOADED);
    expect(result.sleeps).toEqual([500, 500, 500]);
  });

  test('is waited for during 30 s and no longer', async () => {
    const result = await load(refused);
    expect(result).toMatchObject({ exitCode: 1, stdout: '' });
    expect(result.elapsed).toBeGreaterThanOrEqual(29_500);
    expect(result.elapsed).toBeLessThanOrEqual(30_000);
    expect(new Set(result.sleeps)).toEqual(new Set([500]));
    expectOneMessage(result.stderr);
  });

  test('counts the time of the clock, not the attempts', async () => {
    const result = await load(refused, 10_000);
    expect(result).toMatchObject({ exitCode: 1, stdout: '' });
    expect(result.attempts).toBeGreaterThanOrEqual(2);
    expect(result.attempts).toBeLessThanOrEqual(3);
    expectOneMessage(result.stderr);
  });
});

describe('AC-4: an error that waiting does not fix', () => {
  test.each(LASTING)('%s fails at once', async (_, error) => {
    const result = await load(error);
    expect(result).toMatchObject({ exitCode: 1, stdout: '', attempts: 1, sleeps: [] });
    expectOneMessage(result.stderr);
  });
});
