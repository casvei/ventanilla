import { createMemoryHostAccess } from '../src/adapters/memory/host-access.ts';
import { createFetcher } from '../src/adapters/sources/fetch-source.ts';
import { loadConfig, type ClockPort } from '../src/index.ts';

// A fake clock, transport and host list: no socket and no real time.
export const START = '2026-03-02T12:00:00.000Z';
export const ALLOWED = ['pages.example', 'other.example'];

// While `busy` says so, real work is in flight and the fake time does not jump.
export function fakeClock(start = START, busy: () => boolean = () => false) {
  let now = Date.parse(start);
  const timers = new Set<{ at: number; fire: () => void }>();
  const clock: ClockPort = {
    now: () => new Date(now),
    sleep: (ms, signal) =>
      new Promise<void>((resolve, reject) => {
        if (signal?.aborted) return reject(signal.reason);
        const abort = () => {
          timers.delete(timer);
          reject(signal!.reason);
        };
        const timer = {
          at: now + Math.max(0, ms),
          fire: () => {
            signal?.removeEventListener('abort', abort);
            resolve();
          },
        };
        timers.add(timer);
        signal?.addEventListener('abort', abort, { once: true });
      }),
  };
  // Waits for `work`; each time nothing else can happen, jumps to the earliest timer.
  const run = async <T>(work: Promise<T>): Promise<T> => {
    let settled = false;
    const done = () => {
      settled = true;
    };
    work.then(done, done);
    for (let step = 0; step < 1000; ) {
      await new Promise((resolve) => setImmediate(resolve));
      if (settled) return work;
      const next = [...timers].sort((a, b) => a.at - b.at)[0];
      if (!next || busy()) {
        // A command also reads files: wait for real I/O. Vitest's time limit stops a stuck read.
        await new Promise((resolve) => setTimeout(resolve, 2));
        continue;
      }
      step++;
      timers.delete(next);
      now = Math.max(now, next.at);
      next.fire();
    }
    throw new Error('the read does not end');
  };
  return {
    clock,
    run,
    pending: () => timers.size,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

export interface Reply {
  status?: number;
  headers?: Record<string, string>;
  body?: string | Uint8Array | Iterable<Uint8Array>;
  /** Fake milliseconds before the response arrives. */
  delay?: number;
  /** The transport fails with this. */
  error?: Error;
  /** Never answers. */
  hang?: boolean;
  /** Sends the body, then stalls. */
  stall?: boolean;
  /** The body fails after its first chunk. */
  breaks?: Error;
}

export interface Sent {
  url: string;
  headers: Record<string, string>;
  signal: AbortSignal;
  /** Fake milliseconds since the start. */
  at: number;
  /** The body was read to the end, failed, or was cancelled. */
  released: boolean;
  chunks: number;
}

const untilAborted = (signal: AbortSignal) =>
  new Promise<never>((_, reject) => {
    if (signal.aborted) return reject(signal.reason);
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });

function bodyOf(reply: Reply, signal: AbortSignal, sent: Sent): AsyncIterable<Uint8Array> {
  const raw = reply.body ?? '';
  const chunks =
    typeof raw === 'string'
      ? [new TextEncoder().encode(raw)]
      : raw instanceof Uint8Array
        ? [raw]
        : raw;
  const iterator = chunks[Symbol.iterator]();
  const end = { done: true as const, value: undefined };
  return {
    [Symbol.asyncIterator]: () => ({
      async next() {
        try {
          if (signal.aborted) throw signal.reason;
          if (reply.breaks && sent.chunks > 0) throw reply.breaks;
          const step = iterator.next();
          if (!step.done) {
            sent.chunks++;
            return { done: false as const, value: step.value };
          }
          if (reply.stall) await untilAborted(signal);
          sent.released = true;
          return end;
        } catch (error) {
          sent.released = true;
          throw error;
        }
      },
      async return() {
        sent.released = true;
        return end;
      },
    }),
  };
}

export type Route = Reply | (() => Reply);

export interface Options {
  env?: Record<string, string>;
  start?: string;
  busy?: () => boolean;
}

// Anything without a route, `robots.txt` included, answers 404.
export function setup(routes: Record<string, Route> = {}, options: Options = {}) {
  const time = fakeClock(options.start, options.busy);
  const began = time.clock.now().getTime();
  const sent: Sent[] = [];
  const transport = async (
    url: string,
    { headers, signal }: { headers: Record<string, string>; signal: AbortSignal },
  ) => {
    const route = routes[url] ?? { status: 404 };
    const reply = typeof route === 'function' ? route() : route;
    const record: Sent = {
      url,
      headers: Object.fromEntries(new Headers(headers)),
      signal,
      at: time.clock.now().getTime() - began,
      released: false,
      chunks: 0,
    };
    sent.push(record);
    if (signal.aborted) throw signal.reason;
    if (reply.hang) await untilAborted(signal);
    if (reply.delay) await time.clock.sleep(reply.delay, signal);
    if (reply.error) throw reply.error;
    return {
      status: reply.status ?? 200,
      headers: new Headers(reply.headers),
      body: bodyOf(reply, signal, record),
    };
  };

  const memory = createMemoryHostAccess();
  // Every slot that was really taken.
  const reserved: { host: string; at: string }[] = [];
  const hosts: typeof memory = {
    robots: (host) => memory.robots(host),
    saveRobots: (host, body, expiresAt) => memory.saveRobots(host, body, expiresAt),
    reserve: async (host, now, intervalMs, latest) => {
      const slot = await memory.reserve(host, now, intervalMs, latest);
      if (!('full' in slot)) reserved.push({ host, at: slot.at.toISOString() });
      return slot;
    },
  };
  const fetcher = () =>
    createFetcher({
      transport,
      clock: time.clock,
      hosts,
      allowedHosts: async () => new Set(ALLOWED),
      config: loadConfig(options.env ?? {}),
    });
  const fetchSource = fetcher();

  return {
    ...time,
    transport,
    sent,
    reserved,
    hosts,
    fetcher,
    elapsed: () => time.clock.now().getTime() - began,
    read: (url: string, accept?: string) => time.run(fetchSource(url, accept)),
    readAll: (...urls: string[]) => time.run(Promise.all(urls.map((url) => fetchSource(url)))),
    urls: () => sent.map((request) => request.url),
    pages: () => sent.filter((request) => !request.url.endsWith('/robots.txt')),
  };
}

export const PAGE = 'https://pages.example/a';
export const ROBOTS = 'https://pages.example/robots.txt';
export const OK: Reply = { headers: { 'content-type': 'text/html' }, body: 'hello' };
export const robotsTxt = (...lines: string[]): Reply => ({ body: `${lines.join('\n')}\n` });
export const redirect = (location: string, status = 302): Reply => ({
  status,
  headers: { location },
});
