import { readFileSync } from 'node:fs';
import type { Config } from '../../config.ts';
import type { ClockPort } from '../../ports/clock.ts';
import type { SourceError, SourceErrorCode } from '../../ports/source-reader.ts';
import type { HostAccess } from '../memory/host-access.ts';
import { parseRobots, type Robots } from './robots.ts';

const { version } = JSON.parse(
  readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'),
) as { version: string };
const USER_AGENT = `ventanilla/${version} (+https://github.com/casvei/ventanilla)`;
const REDIRECTS = [301, 302, 303, 307, 308];
const MAX_REDIRECTS = 5;
const ROBOTS_MAX_BYTES = 2 * 1024 * 1024;
const ROBOTS_TTL_MS = 24 * 3600_000;

// One request, no redirect following. The caller reads `body` to the end or calls `return()` on
// its iterator, possibly before any `next()`; either must release the connection.
export type Transport = (
  url: string,
  options: { headers: Record<string, string>; signal: AbortSignal },
) => Promise<{ status: number; headers: Headers; body: AsyncIterable<Uint8Array> }>;

export interface Fetched {
  ok: true;
  /** The URL the bytes came from, after redirects. */
  url: string;
  contentType: string;
  body: Uint8Array;
  /** ISO 8601 UTC timestamp. */
  fetched_at: string;
}

type Response = Awaited<ReturnType<Transport>>;

class Failure extends Error {
  readonly code: SourceErrorCode;
  readonly status?: number;

  constructor(code: SourceErrorCode, detail: string, status?: number) {
    super(detail);
    this.code = code;
    this.status = status;
  }
}

export function createFetcher(deps: {
  transport: Transport;
  clock: ClockPort;
  hosts: HostAccess;
  allowedHosts: () => Promise<Set<string>>;
  config: Config;
}): (
  url: string,
  accept?: string,
  proceed?: () => Promise<boolean>,
) => Promise<Fetched | (SourceError & { status?: number })> {
  const { transport, clock, hosts, config } = deps;

  return async (url, accept, proceed = async () => true) => {
    const deadline = new AbortController();
    const timer = new AbortController();
    const latest = new Date(clock.now().getTime() + config.sourceTimeoutMs);
    clock.sleep(config.sourceTimeoutMs, timer.signal).then(
      () => deadline.abort(),
      () => {},
    );
    const { signal } = deadline;

    try {
      const allowed = await deps.allowedHosts();

      // Follows redirects by hand; `before` runs on every hop ahead of its request.
      const follow = async (
        start: string,
        headers: Record<string, string>,
        before?: (hop: URL) => Promise<void>,
      ): Promise<{ url: string; response: Response }> => {
        let next = start;
        let base: URL | undefined;
        for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
          const target = checked(next, base, allowed);
          await before?.(target);
          const response = await transport(target.href, {
            headers: { 'User-Agent': USER_AGENT, ...headers },
            signal,
          });
          const location = response.headers.get('location');
          if (!REDIRECTS.includes(response.status) || location === null) {
            return { url: target.href, response };
          }
          await cancel(response);
          next = location;
          base = target;
        }
        throw new Failure('unavailable', `more than ${MAX_REDIRECTS} redirects`);
      };

      const rulesFor = async ({ origin, hostname }: URL): Promise<Robots> => {
        const robotsUrl = `${origin}/robots.txt`;
        const saved = await hosts.robots(hostname);
        if (saved && saved.expiresAt > clock.now()) return parseRobots(robotsUrl, saved.body);

        const { response } = await follow(robotsUrl, {});
        const { status } = response;
        let body = '';
        if (status >= 200 && status < 300) {
          const bytes = await readBody(response, ROBOTS_MAX_BYTES);
          if (!bytes) throw new Failure('unavailable', 'robots.txt is over 2 MiB');
          body = new TextDecoder().decode(bytes);
        } else {
          await cancel(response);
          if (status < 400 || status >= 500) {
            throw new Failure('unavailable', `robots.txt answered ${status}`, status);
          }
        }
        await hosts.saveRobots(hostname, body, new Date(clock.now().getTime() + ROBOTS_TTL_MS));
        return parseRobots(robotsUrl, body);
      };

      // Checks robots.txt for the page, waits for its turn on the host, then asks `proceed`.
      const takeTurn = async (page: URL): Promise<void> => {
        const robots = await rulesFor(page);
        if (!robots.allows(page.href)) {
          throw new Failure('blocked_by_robots', 'disallowed by robots.txt');
        }
        const interval = robots.intervalMs(config.sourceMinIntervalMs);
        const now = clock.now();
        // The epoch is never free, so the first call only reports the next slot. A slot is
        // reserved once its time has passed the checks; if another read took it, check again.
        let upTo = new Date(0);
        for (;;) {
          signal.throwIfAborted();
          const slot = await hosts.reserve(page.hostname, now, interval, upTo);
          if (!('full' in slot)) {
            const wait = slot.at.getTime() - clock.now().getTime();
            if (wait > 0) await clock.sleep(wait, signal);
            if (!(await proceed())) {
              throw new Failure('unavailable', 'the read was stopped before the page was requested');
            }
            return;
          }
          const window = robots.blockedAt(slot.at);
          if (window) {
            throw new Failure('blocked_by_robots', `outside the Visit-time window ${window} GMT`);
          }
          if (slot.at > latest) throw new Failure('timeout', 'the next slot is after the deadline');
          upTo = slot.at;
        }
      };

      const page = await follow(url, accept ? { Accept: accept } : {}, takeTurn);
      const { status, headers } = page.response;
      if (status !== 200) {
        await cancel(page.response);
        throw new Failure('unavailable', `the server answered ${status}`, status);
      }
      const body = await readBody(page.response, config.sourceMaxBytes);
      if (!body) throw new Failure('too_large', `over ${config.sourceMaxBytes} bytes`);
      return {
        ok: true,
        url: page.url,
        contentType: headers.get('content-type') ?? '',
        body,
        fetched_at: clock.now().toISOString(),
      };
    } catch (error) {
      if (error instanceof Failure) {
        const { code, message, status } = error;
        return { ok: false, code, url, detail: message, status };
      }
      if (signal.aborted) {
        const detail = `no answer within ${config.sourceTimeoutMs} ms`;
        return { ok: false, code: 'timeout', url, detail };
      }
      return { ok: false, code: 'unavailable', url, detail: kindOf(error) };
    } finally {
      timer.abort();
    }
  };
}

// The URL of one hop, when it may be requested at all.
function checked(url: string, base: URL | undefined, allowed: Set<string>): URL {
  const target = URL.parse(url, base);
  if (!target) throw new Failure('unavailable', 'not a URL');
  if (target.protocol !== 'https:') throw new Failure('unavailable', 'not an https URL');
  if (target.username || target.password || target.port) {
    throw new Failure('unavailable', 'the URL has credentials or a port');
  }
  if (!allowed.has(target.hostname)) throw new Failure('unavailable', 'the host is not declared');
  return target;
}

async function cancel(response: Response): Promise<void> {
  await response.body[Symbol.asyncIterator]().return?.();
}

// The whole body, or undefined as soon as it passes `limit`; leaving the loop cancels it.
async function readBody(response: Response, limit: number): Promise<Uint8Array | undefined> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > limit) return undefined;
    chunks.push(chunk);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

// DNS, connection and TLS failures carry their code on the error or on its cause.
function kindOf(error: unknown): string {
  const { cause, code, message } = error as { cause?: { code?: string }; code?: string; message?: string };
  return `request failed: ${cause?.code ?? code ?? message}`;
}
