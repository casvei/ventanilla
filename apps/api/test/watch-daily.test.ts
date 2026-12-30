// `ventanilla watch daily`: the time of the day, the failed jobs and the stop. No database and no
// network: a job ends where its `connect` fails or hangs, and the clock only moves when a case says.
//
// Contract these tests expect, besides what the Specification of #87 names:
// - `app/watch-daily.ts` exports `watchDaily({ jobs, clock, at, print, signal })`: `at` is `HH:MM`
//   GMT, `jobs` are `{ name, run(): Promise<{ exitCode, stdout, stderr }> }`, `print` takes
//   `{ stdout, stderr }`, and the promise resolves once the signal is aborted.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, test } from 'vitest';
import { runCli, type CliResult, type Connection } from '../src/cli.ts';

const ENTRY = fileURLToPath(new URL('../bin/ventanilla.ts', import.meta.url));
const LOOP = new URL('../src/app/watch-daily.ts', import.meta.url);
const NOW = '2027-01-10T12:00:00.000Z';

type Output = { stdout: string; stderr: string };
type Job = { name: string; run: () => Promise<CliResult> };

// Lets everything that can run without the fake time moving run.
async function settle() {
  for (let turn = 0; turn < 20; turn++) await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setTimeout(resolve, 5));
}

function fakeClock(start = NOW) {
  let now = Date.parse(start);
  const timers = new Set<{ at: number; fire: () => void }>();
  const earliest = () => [...timers].sort((a, b) => a.at - b.at)[0];
  return {
    clock: {
      now: () => new Date(now),
      sleep: (ms: number, signal?: AbortSignal) =>
        new Promise<void>((resolve, reject) => {
          if (signal?.aborted) return reject(signal.reason);
          const timer = { at: now + Math.max(0, ms), fire: resolve };
          timers.add(timer);
          signal?.addEventListener(
            'abort',
            () => {
              timers.delete(timer);
              reject(signal.reason);
            },
            { once: true },
          );
        }),
    },
    time: () => new Date(now).toISOString(),
    set: (iso: string) => {
      now = Date.parse(iso);
    },
    // Fires, in order, every timer due up to `iso`.
    advanceTo: async (iso: string) => {
      const target = Date.parse(iso);
      for (let step = 0; step < 100; step++) {
        await settle();
        const next = earliest();
        if (!next || next.at > target) break;
        timers.delete(next);
        now = Math.max(now, next.at);
        next.fire();
      }
      now = Math.max(now, target);
      await settle();
    },
    // Fires the earliest timer `ms` before its time, and says which time that was.
    wakeEarly: async (ms: number) => {
      await settle();
      const next = earliest();
      if (!next) return undefined;
      timers.delete(next);
      now = next.at - ms;
      next.fire();
      await settle();
      return new Date(next.at).toISOString();
    },
  };
}

const stops: AbortController[] = [];
afterEach(() => {
  for (const stop of stops.splice(0)) stop.abort();
});

// A connection that fails at once, as a wrong password does.
const refused = async (): Promise<Connection> => {
  throw Object.assign(new Error('password authentication failed'), { code: '28P01' });
};
const never = () => new Promise<never>(() => {});

// `watch daily` through `runCli`. Each job connects once; `connect` gets the number of the call.
function daily(
  options: {
    env?: Record<string, string>;
    start?: string;
    connect?: (call: number) => Promise<Connection>;
  } = {},
) {
  const time = fakeClock(options.start);
  const stop = new AbortController();
  stops.push(stop);
  const printed: Output[] = [];
  const connections: string[] = [];
  let result: CliResult | undefined;
  const deps = {
    env: options.env ?? {},
    clock: time.clock,
    transport: async (): Promise<never> => {
      throw new Error('no request expected');
    },
    connect: async () => {
      connections.push(time.time());
      return (options.connect ?? refused)(connections.length);
    },
    service: {
      print: (output: Output) => {
        printed.push({ ...output });
      },
      stopSignal: () => stop.signal,
    },
  };
  const done = runCli(['watch', 'daily'], deps).then((value) => (result = value));
  return {
    ...time,
    stop,
    done,
    connections,
    ended: () => result,
    stdout: () => printed.map((output) => output.stdout).join(''),
    stderr: () => printed.map((output) => output.stderr).join(''),
  };
}

// The loop itself, over jobs of the case.
async function loop(jobs: Job[], time: ReturnType<typeof fakeClock>, at = '01:30') {
  const { watchDaily } = await import('../src/app/watch-daily.ts');
  const stop = new AbortController();
  stops.push(stop);
  const printed: Output[] = [];
  const done = watchDaily({
    jobs,
    clock: time.clock,
    at,
    print: (output: Output) => {
      printed.push({ ...output });
    },
    signal: stop.signal,
  });
  return {
    stop,
    done,
    stdout: () => printed.map((output) => output.stdout).join(''),
    stderr: () => printed.map((output) => output.stderr).join(''),
  };
}

// A job that notes when it ran and returns what the case gives it.
function job(
  name: string,
  time: ReturnType<typeof fakeClock>,
  output: Partial<CliResult> = {},
  during?: () => void,
) {
  const runs: string[] = [];
  return {
    name,
    runs,
    run: async () => {
      runs.push(time.time());
      during?.();
      return { exitCode: 0, stdout: `${name} done\n`, stderr: '', ...output };
    },
  };
}

const nextRun = (day: string, at = '01:30') => new RegExp(`Next run: ${day}T${at}(:00(\\.000)?)?Z`);
const times = (text: string, part: string) => text.split(part).length - 1;

describe('watch daily: the time of the day', () => {
  test.each([
    ['unset', {}],
    ['empty', { WATCH_DAILY_AT: '' }],
  ])('#87 AC-1: with WATCH_DAILY_AT %s both jobs run once a day at 01:30 GMT', async (_, env) => {
    const world = daily({ env });
    await settle();
    expect(world.ended()).toBeUndefined();
    expect(world.stdout()).toMatch(nextRun('2027-01-11'));
    await world.advanceTo('2027-01-11T01:29:59.999Z');
    expect(world.connections).toEqual([]);
    await world.advanceTo('2027-01-11T01:30:00.000Z');
    expect(world.connections).toHaveLength(2);
    expect(world.stdout()).toMatch(nextRun('2027-01-12'));
    await world.advanceTo('2027-01-12T01:29:59.999Z');
    expect(world.connections).toHaveLength(2);
    await world.advanceTo('2027-01-12T01:30:00.000Z');
    expect(world.connections).toHaveLength(4);
    expect(world.ended()).toBeUndefined();
  });

  test('#87 AC-1: WATCH_DAILY_AT sets the time, the same day when it is still to come', async () => {
    const world = daily({ env: { WATCH_DAILY_AT: '23:05' } });
    await world.advanceTo('2027-01-10T23:04:59.999Z');
    expect(world.connections).toEqual([]);
    await world.advanceTo('2027-01-10T23:05:00.000Z');
    expect(world.connections).toHaveLength(2);
    expect(world.stdout()).toMatch(nextRun('2027-01-11', '23:05'));
  });

  test('#87 AC-1: the output of a job is printed when that job ends', async () => {
    const world = daily({ connect: (call) => (call === 2 ? never() : refused()) });
    await world.advanceTo('2027-01-11T01:30:00.000Z');
    expect(world.connections).toHaveLength(2);
    expect(times(world.stderr(), 'cannot connect to PostgreSQL')).toBe(1);
    expect(world.stderr()).toContain('watch links failed');
  });

  test.each(['24:00', '12:60', '99:99', '7h45', 'sometime-secret', '23:59:59'])(
    '#87 AC-1: WATCH_DAILY_AT=%s is refused at the start',
    async (value) => {
      const world = daily({ env: { WATCH_DAILY_AT: value } });
      await settle();
      const result = world.ended();
      expect(result?.exitCode).toBe(1);
      expect(result?.stderr).toMatch(/^[^\n]*WATCH_DAILY_AT[^\n]*\n$/);
      expect(result?.stderr).not.toContain(value);
      expect(result?.stderr).not.toMatch(/usage/i);
      expect(world.stdout()).not.toContain('Next run');
      expect(world.connections).toEqual([]);
    },
  );

  test('#87 AC-1: the code of the loop names no host', () => {
    expect(existsSync(LOOP)).toBe(true);
    const code = readFileSync(LOOP, 'utf8');
    expect(code.match(/:\/\/|\b[\w-]+\.(es|com|org|net|eu|gob)\b/g)).toBeNull();
  });
});

describe('watch daily: a job that fails', () => {
  test('#87 AC-2: a job that throws is reported, the other runs, and it is tried the next day', async () => {
    const world = daily();
    await world.advanceTo('2027-01-11T01:30:00.000Z');
    expect(world.connections).toHaveLength(2);
    expect(world.stderr()).toContain('password authentication failed');
    for (const name of ['watch links', 'watch boe']) {
      expect(world.stderr()).toMatch(
        new RegExp(`${name} failed, it will run again at 2027-01-12T01:30(:00(\\.000)?)?Z`),
      );
    }
    expect(world.ended()).toBeUndefined();
    await world.advanceTo('2027-01-12T01:30:00.000Z');
    expect(world.connections).toHaveLength(4);
  });

  test('#87 AC-2: exit code 1 of watch boe is reported and it runs again the next day', async () => {
    const time = fakeClock();
    const links = job('watch links', time);
    const boe = job('watch boe', time, { exitCode: 1, stderr: 'no summary\n' });
    const world = await loop([links, boe], time);
    await time.advanceTo('2027-01-11T01:30:00.000Z');
    expect(world.stdout()).toContain('watch links done\n');
    expect(world.stdout()).toContain('watch boe done\n');
    expect(world.stderr()).toMatch(
      /^no summary\nwatch boe failed, it will run again at 2027-01-12T01:30(:00(\.000)?)?Z\n$/,
    );
    await time.advanceTo('2027-01-12T01:30:00.000Z');
    expect([links.runs.length, boe.runs.length]).toEqual([2, 2]);
  });

  test('#87 AC-2: a notice that was not sent is a line on standard error, not a failed job', async () => {
    const time = fakeClock();
    const line = 'The notice was not sent, the next run will send it: disk full\n';
    const world = await loop([job('watch links', time, { stderr: line })], time);
    await time.advanceTo('2027-01-11T01:30:00.000Z');
    expect(world.stderr()).toBe(line);
  });

  test('#87 AC-2: a timer that wakes 1 ms early gives one run that day, not two', async () => {
    const time = fakeClock();
    const links = job('watch links', time);
    await loop([links], time);
    expect(await time.wakeEarly(1)).toBe('2027-01-11T01:30:00.000Z');
    await time.advanceTo('2027-01-11T02:00:00.000Z');
    expect(links.runs).toEqual(['2027-01-11T01:30:00.000Z']);
  });

  test('#87 AC-2: a clock set back during a run does not repeat the day', async () => {
    const time = fakeClock();
    const links = job('watch links', time, {}, () => time.set('2027-01-10T23:30:00.000Z'));
    const world = await loop([links], time);
    await time.advanceTo('2027-01-11T01:30:00.000Z');
    expect(links.runs).toHaveLength(1);
    expect(world.stdout()).toMatch(nextRun('2027-01-12'));
    await time.advanceTo('2027-01-11T02:00:00.000Z');
    expect(links.runs).toHaveLength(1);
  });

  test('#87 AC-2: a start after today’s time waits for tomorrow’s', async () => {
    const world = daily({ start: '2027-01-10T01:30:00.001Z' });
    await settle();
    expect(world.stdout()).toMatch(nextRun('2027-01-11'));
    expect(world.connections).toEqual([]);
  });
});

describe('watch daily: the stop', () => {
  test('#87 AC-4: an abort while waiting ends the command with exit code 0', async () => {
    const world = daily();
    await settle();
    expect(world.ended()).toBeUndefined();
    world.stop.abort();
    await settle();
    expect(world.ended()?.exitCode).toBe(0);
    expect(world.time()).toBe(NOW);
    expect(world.connections).toEqual([]);
  });

  test('#87 AC-4: an abort during a job that never ends returns 0 and starts no other job', async () => {
    const world = daily({ connect: never });
    await world.advanceTo('2027-01-11T01:30:00.000Z');
    expect(world.connections).toHaveLength(1);
    world.stop.abort();
    await settle();
    expect(world.ended()?.exitCode).toBe(0);
    expect(world.time()).toBe('2027-01-11T01:30:00.000Z');
    expect(world.connections).toHaveLength(1);
  });

  test('#87 AC-4: the entry point ends with exit code 0 on SIGTERM', async () => {
    // A port with nothing behind it: no run is due, and none could reach a database.
    const child = spawn(process.execPath, [ENTRY, 'watch', 'daily'], {
      env: { PATH: process.env.PATH, DATABASE_URL: 'postgres://u:p@127.0.0.1:1/x' },
      timeout: 10_000,
    });
    let stdout = '';
    const closed = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(
      (resolve, reject) => {
        child.on('error', reject);
        child.on('close', (code, signal) => resolve({ code, signal }));
      },
    );
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
      if (stdout.includes('Next run:')) child.kill('SIGTERM');
    });
    expect(await closed).toEqual({ code: 0, signal: null });
    expect(stdout).toContain('Next run:');
  });
});
