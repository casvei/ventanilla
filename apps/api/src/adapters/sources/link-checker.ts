import type { Config } from '../../config.ts';
import type { ClockPort } from '../../ports/clock.ts';
import type { CheckLinkResult, LinkCheckerPort } from '../../ports/link-checker.ts';
import type { HostAccess } from '../memory/host-access.ts';
import { createFetcher, type Transport } from './fetch-source.ts';
import { createSourceReader } from './reader.ts';
import { parseRobots } from './robots.ts';

const REDIRECTS = [301, 302, 303, 307, 308];
const PERMANENT = [301, 308];
// The fetcher's own limit: a redirect past it classifies nothing.
const MAX_REDIRECTS = 5;
// ponytail: the longest timer Node takes, given to the fetcher so that a long Crawl-delay is waited
// for; a turn more than 24 days away is unavailable.
const NO_DEADLINE_MS = 2 ** 31 - 1;

type Fetched = Awaited<ReturnType<ReturnType<typeof createFetcher>>>;

interface Load {
  fetched: Fetched;
  // What the answer says about the page by itself; undefined when its content has to be read.
  outcome?: Exclude<CheckLinkResult, { outcome: 'ok' }>;
}

// The root of a host, or a one-segment path shorter than the one asked for.
function isHome(target: URL, asked: URL): boolean {
  const depth = (url: URL) => url.pathname.split('/').filter(Boolean).length;
  return depth(target) === 0 || (depth(target) === 1 && depth(asked) > 1);
}

export function createLinkChecker(deps: {
  transport: Transport;
  clock: ClockPort;
  hosts: HostAccess;
  allowedHosts: () => Promise<Set<string>>;
  config: Config;
}): LinkCheckerPort {
  const { clock, hosts, config } = deps;
  const pages = new Map<string, Promise<Load>>();

  // The fetcher turns every error into `unavailable`, so one of our own storage is kept and
  // thrown: it says nothing about the page.
  let failure: { error: unknown } | undefined;
  const guard =
    <A extends unknown[], R>(call: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      try {
        return await call(...args);
      } catch (error) {
        failure ??= { error };
        throw error;
      }
    };
  const throwFailure = () => {
    if (failure) throw failure.error;
  };
  const access: HostAccess = {
    robots: guard((host) => hosts.robots(host)),
    saveRobots: guard((host, body, expiresAt) => hosts.saveRobots(host, body, expiresAt)),
    reserve: guard((host, now, intervalMs, latest) =>
      hosts.reserve(host, now, intervalMs, latest),
    ),
  };
  const allowedHosts = guard(deps.allowedHosts);

  async function load(url: string, accept?: string): Promise<Load> {
    let pageRequest = false;
    let redirects = 0;
    let target: URL | undefined;
    let permanent = false;
    const done = new AbortController();

    // Times out each request by itself, and watches where the page requests are sent.
    const transport: Transport = async (from, { headers }) => {
      const isPage = pageRequest;
      pageRequest = false;
      const request = new AbortController();
      clock.sleep(config.sourceTimeoutMs, done.signal).then(
        () => request.abort(),
        () => {},
      );
      const response = await deps.transport(from, { headers, signal: request.signal });

      const location = response.headers.get('location');
      if (!isPage || !REDIRECTS.includes(response.status) || location === null) return response;
      target = ++redirects > MAX_REDIRECTS ? undefined : (URL.parse(location, from) ?? undefined);
      if (!target || !PERMANENT.includes(response.status)) return response;
      // A permanent redirect answers for the page: throwing keeps its target from being requested.
      permanent = true;
      await response.body[Symbol.asyncIterator]().return?.();
      throw new Error('permanent redirect');
    };

    const fetchSource = createFetcher({
      clock,
      hosts: access,
      allowedHosts,
      transport,
      config: { ...config, sourceTimeoutMs: NO_DEADLINE_MS },
    });
    // The fetcher calls this right before a page request, never before one for robots.txt.
    const fetched = await fetchSource(url, accept, async () => (pageRequest = true));
    done.abort();

    if (target && isHome(target, new URL(url))) {
      return { fetched, outcome: { outcome: 'redirected_to_home', to: target.href } };
    }
    if (target && permanent) return { fetched, outcome: { outcome: 'moved', to: target.href } };
    if (fetched.ok) return { fetched };
    if (fetched.status === 404 || fetched.status === 410) {
      return { fetched, outcome: { outcome: 'gone' } };
    }
    if ([401, 403, 429].includes(fetched.status ?? 0)) {
      return { fetched, outcome: { outcome: 'blocked' } };
    }
    if (fetched.code === 'blocked_by_robots') {
      // The page refused is disallowed, or else its turn fell outside the Visit-time window.
      const page = target ?? new URL(url);
      const saved = await access.robots(page.hostname);
      const allowed = saved && parseRobots(`${page.origin}/robots.txt`, saved.body).allows(page.href);
      return { fetched, outcome: { outcome: allowed ? 'not_checked' : 'blocked' } };
    }
    return { fetched, outcome: { outcome: 'unavailable' } };
  }

  // One request per page and run, failures included.
  function shared(url: string, accept?: string): Promise<Load> {
    const key = URL.parse(url)?.href ?? url;
    let page = pages.get(key);
    if (!page) pages.set(key, (page = load(url, accept)));
    return page;
  }

  return {
    async check(pointer) {
      throwFailure();
      let seen: Load | undefined;
      const { openReader } = createSourceReader({
        fetchSource: async (url, accept) => (seen = await shared(url, accept)).fetched,
        clock,
      });
      const read = await openReader(async () => true).read(pointer);
      throwFailure();
      if (seen?.outcome) return seen.outcome;
      if (read.ok) return { outcome: 'ok', content_hash: read.content_hash };
      return { outcome: read.code === 'zone_not_found' ? 'zone_missing' : 'unavailable' };
    },

    async checkLink(url) {
      throwFailure();
      const { outcome } = await shared(url);
      throwFailure();
      return outcome ?? { outcome: 'ok' };
    },
  };
}
