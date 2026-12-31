import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadGraph } from '@ventanilla/graph-schema';
import { describe, expect, test } from 'vitest';
import { createLinkChecker } from '../src/adapters/sources/link-checker.ts';
import { createSourceReader } from '../src/adapters/sources/reader.ts';
import { loadConfig, type SourcePointer } from '../src/index.ts';
import type { LinkCheckerPort } from '../src/ports/link-checker.ts';
import {
  ALLOWED,
  OK,
  PAGE,
  redirect,
  robotsTxt,
  ROBOTS,
  setup,
  type Options,
  type Reply,
  type Route,
} from './fetcher-fakes.ts';

// The type assertions below are checked by `typecheck` (AC-1), not by Vitest.
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
const same = <T extends true>(value: T): T => value;

type Check = Awaited<ReturnType<LinkCheckerPort['check']>>;
type CheckLink = Awaited<ReturnType<LinkCheckerPort['checkLink']>>;
type Of<R, O> = Extract<R, { outcome: O }>;
type Outcome =
  | 'ok'
  | 'moved'
  | 'gone'
  | 'redirected_to_home'
  | 'zone_missing'
  | 'blocked'
  | 'unavailable'
  | 'not_checked';

same<Equals<keyof LinkCheckerPort, 'check' | 'checkLink'>>(true);
same<Equals<Parameters<LinkCheckerPort['check']>, [pointer: SourcePointer]>>(true);
same<Equals<Parameters<LinkCheckerPort['checkLink']>, [url: string]>>(true);
same<Equals<Check['outcome'], Outcome>>(true);
// `checkLink` reads no zone: `zone_missing` may be left out of its type.
same<Equals<Exclude<CheckLink['outcome'], 'zone_missing'>, Exclude<Outcome, 'zone_missing'>>>(true);
same<Equals<Of<Check, 'ok'>['content_hash'], string>>(true);
same<Equals<Of<Check, 'moved'>['to'], string>>(true);
same<Equals<Of<Check, 'redirected_to_home'>['to'], string>>(true);
same<Equals<Of<CheckLink, 'moved'>['to'], string>>(true);
same<Equals<Of<CheckLink, 'redirected_to_home'>['to'], string>>(true);

const HOST = 'https://pages.example';
const DEEP = `${HOST}/a/b`;
const BOE_HOST = 'www.boe.es';
const BOE_PAGE = `https://${BOE_HOST}/buscar/act.php?id=BOE-A-1996-4447`;
const BOE_API = `https://${BOE_HOST}/datosabiertos/api/legislacion-consolidada/id`;
const BOE_BLOCK = `${BOE_API}/BOE-A-1996-4447/texto/bloque/a32`;
const BOE_XML = readFileSync(new URL('./fixtures/boe/BOE-A-1996-4447_a32.xml', import.meta.url), 'utf8');

const HTML = `<html><body><main>
<h2>First</h2><p id="one">Text of the first zone.</p>
<h2>Second</h2><p id="two">Text of the second zone.</p>
</main></body></html>`;
const page = (body = HTML): Reply => ({ headers: { 'content-type': 'text/html' }, body });
const boe = (body = BOE_XML): Reply => ({ headers: { 'content-type': 'application/xml' }, body });

const pointer = (url = PAGE, locator = 'css:#one'): SourcePointer => ({ url, locator });
const BOE_POINTER = pointer(BOE_PAGE, 'boe:a32');

function harness(routes: Record<string, Route> = {}, options: Options = {}) {
  const fake = setup(routes, options);
  const hosts = [...ALLOWED, BOE_HOST];
  // One checker is one run.
  const newRun = () => {
    const checker = createLinkChecker({
      transport: fake.transport,
      clock: fake.clock,
      hosts: fake.hosts,
      allowedHosts: async () => new Set(hosts),
      config: loadConfig(options.env ?? {}),
    });
    return {
      check: (p: SourcePointer) => fake.run(checker.check(p)),
      checkLink: (url: string) => fake.run(checker.checkLink(url)),
      checkAll: (...pointers: SourcePointer[]) =>
        fake.run(Promise.all(pointers.map((p) => checker.check(p)))),
    };
  };
  return { ...fake, ...newRun(), newRun };
}

// The hash that the source reader itself gives for the same answer.
async function readerHash(p: SourcePointer, reply: Reply): Promise<string> {
  const fake = setup({ [p.locator.startsWith('boe:') ? BOE_BLOCK : p.url]: reply });
  const fetcher = fake.fetcher();
  // The fake fetcher declares no BOE host: answer the BOE read through a declared stand-in.
  const { openReader } = createSourceReader({
    fetchSource: p.locator.startsWith('boe:')
      ? async () => ({
          ok: true,
          url: BOE_BLOCK,
          contentType: 'application/xml',
          body: new TextEncoder().encode(String(reply.body)),
          fetched_at: fake.clock.now().toISOString(),
        })
      : fetcher,
    clock: fake.clock,
  });
  const result = await fake.run(openReader(async () => true).read(p));
  if (!result.ok) throw new Error(`the reader failed: ${result.code}: ${result.detail}`);
  return result.content_hash;
}

const failure = (code: string): Error =>
  Object.assign(new TypeError('fetch failed'), { cause: { code } });

describe('AC-1: the port', () => {
  test('AC-1: the checker offers check and checkLink', () => {
    const fake = setup();
    const checker: LinkCheckerPort = createLinkChecker({
      transport: fake.transport,
      clock: fake.clock,
      hosts: fake.hosts,
      allowedHosts: async () => new Set(ALLOWED),
      config: loadConfig({}),
    });
    expect([typeof checker.check, typeof checker.checkLink]).toEqual(['function', 'function']);
  });
});

describe('AC-2: the reader is reused', () => {
  test('AC-2: the checker works through createFetcher and createSourceReader', () => {
    const code = readFileSync(
      new URL('../src/adapters/sources/link-checker.ts', import.meta.url),
      'utf8',
    );
    expect(code).toMatch(/\bcreateFetcher\(/);
    expect(code).toMatch(/\bcreateSourceReader\(/);
  });
});

describe('the default size limit', () => {
  test('size limit AC-2: a page of 9991168 bytes with its zone is ok with a fingerprint', async () => {
    const size = 9_991_168;
    const filler = 'x'.repeat(size - Buffer.byteLength(`${HTML}<!---->`));
    const large = `${HTML}<!--${filler}-->`;
    expect(Buffer.byteLength(large)).toBe(size);
    const { check } = harness({ [PAGE]: page(large) });
    // The filler is outside the zone: the fingerprint is that of the small page.
    const content_hash = await readerHash(pointer(), page());
    expect(await check(pointer())).toEqual({ outcome: 'ok', content_hash });
  });
});

describe('AC-3: the classification table', () => {
  test.for(['css:#one', 'heading:First', 'page'])(
    'AC-3: 200 with the zone (%s) is ok with the hash of the reader',
    async (locator) => {
      const p = pointer(PAGE, locator);
      const { check } = harness({ [PAGE]: page() });
      expect(await check(p)).toEqual({ outcome: 'ok', content_hash: await readerHash(p, page()) });
    },
  );

  test('AC-3: 200 with the BOE block is ok with the hash of the reader', async () => {
    const { check } = harness({ [BOE_BLOCK]: boe() });
    const content_hash = await readerHash(BOE_POINTER, boe());
    expect(await check(BOE_POINTER)).toEqual({ outcome: 'ok', content_hash });
  });

  test.for([404, 410])('AC-3: %i is gone', async (status) => {
    const { check } = harness({ [PAGE]: { status } });
    expect(await check(pointer())).toEqual({ outcome: 'gone' });
  });

  test.for([301, 302, 303, 307, 308])(
    'AC-3: a %i to the root of a host is redirected_to_home, even if the root has the zone',
    async (status) => {
      const { check } = harness({ [PAGE]: redirect('/', status), [`${HOST}/`]: page() });
      expect(await check(pointer())).toEqual({ outcome: 'redirected_to_home', to: `${HOST}/` });
    },
  );

  test.for([301, 302])(
    'AC-3: a %i to the root of an undeclared host is redirected_to_home',
    async (status) => {
      const to = 'https://elsewhere.example/';
      const { check, urls } = harness({ [PAGE]: redirect(to, status) });
      expect(await check(pointer())).toEqual({ outcome: 'redirected_to_home', to });
      expect(urls()).not.toContain(to);
    },
  );

  test.for([301, 302, 303, 307, 308])(
    'AC-3: a %i to a shorter one-segment path is redirected_to_home',
    async (status) => {
      const { check } = harness({ [DEEP]: redirect('/home', status), [`${HOST}/home`]: page() });
      expect(await check(pointer(DEEP))).toEqual({
        outcome: 'redirected_to_home',
        to: `${HOST}/home`,
      });
    },
  );

  test('AC-3: the query does not count as a path segment', async () => {
    const { check } = harness({ [DEEP]: redirect('/home?from=a/b', 301) });
    expect(await check(pointer(DEEP))).toEqual({
      outcome: 'redirected_to_home',
      to: `${HOST}/home?from=a/b`,
    });
  });

  test('AC-3: one segment to one segment is not a home page', async () => {
    const { check } = harness({ [`${PAGE}?q=x/y`]: redirect('/home', 301) });
    expect(await check(pointer(`${PAGE}?q=x/y`))).toEqual({ outcome: 'moved', to: `${HOST}/home` });
  });

  test.for([301, 308])('AC-3: a %i to another page is moved with the target', async (status) => {
    const { check, urls } = harness({ [PAGE]: redirect('/new/page', status) });
    expect(await check(pointer())).toEqual({ outcome: 'moved', to: `${HOST}/new/page` });
    expect(urls()).not.toContain(`${HOST}/new/page`);
  });

  test.for([301, 308])(
    'AC-3: a %i to another page on an undeclared host is moved',
    async (status) => {
      const to = 'https://elsewhere.example/new/page';
      const { check, urls } = harness({ [PAGE]: redirect(to, status) });
      expect(await check(pointer())).toEqual({ outcome: 'moved', to });
      expect(urls()).not.toContain(to);
    },
  );

  test.for([302, 303, 307])(
    'AC-3: a %i whose final page has the zone is ok with the hash',
    async (status) => {
      const { check } = harness({ [PAGE]: redirect('/b', status), [`${HOST}/b`]: page() });
      const content_hash = await readerHash(pointer(), page());
      expect(await check(pointer())).toEqual({ outcome: 'ok', content_hash });
    },
  );

  test('AC-3: a 301 after a temporary redirect is moved with its own target', async () => {
    const { check, urls } = harness({
      [PAGE]: redirect('/b', 302),
      [`${HOST}/b`]: redirect('/c', 301),
    });
    expect(await check(pointer())).toEqual({ outcome: 'moved', to: `${HOST}/c` });
    expect(urls()).not.toContain(`${HOST}/c`);
  });

  test('AC-3: a temporary redirect that ends at a home page is redirected_to_home', async () => {
    const { check } = harness({
      [DEEP]: redirect('/c/d', 302),
      [`${HOST}/c/d`]: redirect('/', 307),
      [`${HOST}/`]: page(),
    });
    expect(await check(pointer(DEEP))).toEqual({ outcome: 'redirected_to_home', to: `${HOST}/` });
  });

  test('AC-3: a temporary redirect to an undeclared host is unavailable', async () => {
    const to = 'https://elsewhere.example/new/page';
    const { check, urls } = harness({ [PAGE]: redirect(to, 302) });
    expect(await check(pointer())).toEqual({ outcome: 'unavailable' });
    expect(urls()).not.toContain(to);
  });

  test('AC-3: more than five redirects is unavailable', async () => {
    // /a -> /r1 -> ... -> /r6: the sixth redirect is one too many, although /r6 has the zone.
    const chain = [PAGE, ...[1, 2, 3, 4, 5, 6].map((n) => `${HOST}/r${n}`)];
    const { check, urls } = harness(
      Object.fromEntries(chain.map((url, i) => [url, i === 6 ? page() : redirect(`/r${i + 1}`)])),
    );
    expect(await check(pointer())).toEqual({ outcome: 'unavailable' });
    expect(urls()).not.toContain(chain[6]);
  });

  test('AC-3: 200 without the zone is zone_missing', async () => {
    const { check } = harness({ [PAGE]: page() });
    expect(await check(pointer(PAGE, 'css:#absent'))).toEqual({ outcome: 'zone_missing' });
  });

  test('AC-3: a BOE block not yet in force is zone_missing', async () => {
    const { check } = harness(
      { [BOE_BLOCK]: boe() },
      { start: '2000-01-01T12:00:00.000Z' },
    );
    expect(await check(BOE_POINTER)).toEqual({ outcome: 'zone_missing' });
  });

  test.for([401, 403, 429])('AC-3: %i is blocked', async (status) => {
    const { check } = harness({ [PAGE]: { status } });
    expect(await check(pointer())).toEqual({ outcome: 'blocked' });
  });

  test('AC-3: a Disallow in robots.txt is blocked', async () => {
    const { check, pages } = harness({
      [ROBOTS]: robotsTxt('User-agent: *', 'Disallow: /a'),
      [PAGE]: page(),
    });
    expect(await check(pointer())).toEqual({ outcome: 'blocked' });
    expect(pages().length).toBe(0);
  });

  test.for<[string, Reply]>([
    ['500', { status: 500 }],
    ['502', { status: 502 }],
    ['503', { status: 503 }],
    ['another 4xx', { status: 400 }],
    ['DNS failure', { error: failure('ENOTFOUND') }],
    ['TLS failure', { error: failure('CERT_HAS_EXPIRED') }],
    ['timeout', { hang: true }],
    ['a page that is not HTML', { headers: { 'content-type': 'application/pdf' }, body: 'x' }],
  ])('AC-3: %s is unavailable', async ([, reply]) => {
    const { check } = harness({ [PAGE]: reply });
    expect(await check(pointer())).toEqual({ outcome: 'unavailable' });
  });

  test('AC-3: a body that is too large is unavailable', async () => {
    const { check } = harness({ [PAGE]: page() }, { env: { SOURCE_MAX_BYTES: '10' } });
    expect(await check(pointer())).toEqual({ outcome: 'unavailable' });
  });

  test.for<[string, Reply]>([
    ['answers 500', { status: 500 }],
    ['redirects to an undeclared host', redirect('https://elsewhere.example/', 301)],
  ])('AC-3: a robots.txt that %s is unavailable', async ([, reply]) => {
    const { check, pages } = harness({ [ROBOTS]: reply, [PAGE]: page() });
    expect(await check(pointer())).toEqual({ outcome: 'unavailable' });
    expect(pages().map((request) => request.url)).not.toContain(PAGE);
  });

  test('AC-3: a permanent redirect of robots.txt does not classify the pointer', async () => {
    const { check } = harness({
      [ROBOTS]: redirect('/rules/robots.txt', 301),
      [`${HOST}/rules/robots.txt`]: robotsTxt('User-agent: *', 'Disallow:'),
      [PAGE]: page(),
    });
    const content_hash = await readerHash(pointer(), page());
    expect(await check(pointer())).toEqual({ outcome: 'ok', content_hash });
  });
});

describe('AC-4: visiting hours', () => {
  // The fake clock starts at 12:00 GMT.
  const CLOSED = robotsTxt('User-agent: *', 'Visit-time: 0200-0600');
  const CLOSING = robotsTxt('User-agent: *', 'Visit-time: 1100-1201', 'Crawl-delay: 90');

  test('AC-4: outside the window the outcome is not_checked and the page is not requested', async () => {
    const { check, checkLink, urls } = harness({ [ROBOTS]: CLOSED, [PAGE]: page() });
    expect(await check(pointer())).toEqual({ outcome: 'not_checked' });
    expect(await checkLink(`${HOST}/b`)).toEqual({ outcome: 'not_checked' });
    expect(urls()).toEqual([ROBOTS]);
  });

  test('AC-4: the decision comes from a robots.txt saved earlier', async () => {
    const { check, hosts, urls } = harness({ [PAGE]: page() });
    await hosts.saveRobots('pages.example', String(CLOSED.body), new Date('2026-03-03T00:00:00Z'));
    expect(await check(pointer())).toEqual({ outcome: 'not_checked' });
    expect(urls()).toEqual([]);
  });

  test('AC-4: a window that closes while the request waits for its turn', async () => {
    const { checkAll, pages } = harness({
      [ROBOTS]: CLOSING,
      [PAGE]: page(),
      [`${HOST}/b`]: page(),
    });
    const [first, second] = await checkAll(pointer(), pointer(`${HOST}/b`));
    expect([first.outcome, second.outcome].sort()).toEqual(['not_checked', 'ok']);
    expect(pages().length).toBe(1);
  });

  test('AC-4: a window that closes before the turn of a temporary redirect', async () => {
    const { check, urls } = harness({
      [ROBOTS]: CLOSING,
      [PAGE]: redirect('/b', 302),
      [`${HOST}/b`]: page(),
    });
    expect(await check(pointer())).toEqual({ outcome: 'not_checked' });
    expect(urls()).toEqual([ROBOTS, PAGE]);
  });

  test('AC-4: a disallowed URL is blocked outside the window too', async () => {
    const { check, checkLink, pages } = harness({
      [ROBOTS]: robotsTxt('User-agent: *', 'Visit-time: 0200-0600', 'Disallow: /a'),
    });
    expect(await check(pointer())).toEqual({ outcome: 'blocked' });
    expect(await checkLink(PAGE)).toEqual({ outcome: 'blocked' });
    expect(pages().length).toBe(0);
  });
});

describe('AC-5: BOE pointers', () => {
  test('AC-5: a 404 of the BOE API is gone', async () => {
    const { check, urls } = harness({ [BOE_BLOCK]: { status: 404 } });
    expect(await check(BOE_POINTER)).toEqual({ outcome: 'gone' });
    expect(urls()).toContain(BOE_BLOCK);
  });

  test.for([
    '<html><body>maintenance</body></html>',
    '<?xml version="1.0"?><response><data></data></response>',
  ])('AC-5: a 200 that is not the documented shape is unavailable: %s', async (body) => {
    const { check } = harness({ [BOE_BLOCK]: boe(body) });
    expect(await check(BOE_POINTER)).toEqual({ outcome: 'unavailable' });
  });
});

describe('AC-6: one request per page and run', () => {
  const pointers = [
    pointer(PAGE, 'css:#one'),
    pointer(PAGE, 'css:#two'),
    pointer(PAGE, 'heading:First'),
    pointer(PAGE, 'css:#absent'),
  ];
  const expected = async () => [
    ...(await Promise.all(
      pointers.slice(0, 3).map(async (p) => ({
        outcome: 'ok',
        content_hash: await readerHash(p, page()),
      })),
    )),
    { outcome: 'zone_missing' },
  ];

  test('AC-6: checked at the same time, each pointer gets its own zone', async () => {
    const { checkAll, pages } = harness({ [PAGE]: page() });
    expect(await checkAll(...pointers)).toEqual(await expected());
    expect(pages().length).toBe(1);
  });

  test('AC-6: checked one after another, the page is requested once; a new run asks again', async () => {
    const { check, newRun, pages } = harness({ [PAGE]: page() });
    const results = [];
    for (const p of pointers) results.push(await check(p));
    expect(results).toEqual(await expected());
    expect(pages().length).toBe(1);
    await newRun().check(pointers[0]!);
    expect(pages().length).toBe(2);
  });

  test.for<[string, Reply, string]>([
    ['500', { status: 500 }, 'unavailable'],
    ['404', { status: 404 }, 'gone'],
    ['403', { status: 403 }, 'blocked'],
    ['no answer', { hang: true }, 'unavailable'],
    ['a network failure', { error: failure('ECONNRESET') }, 'unavailable'],
  ])('AC-6: a failed request (%s) is shared and not repeated', async ([, reply, outcome]) => {
    const { check, checkAll, pages } = harness({ [PAGE]: reply });
    const together = await checkAll(pointers[0]!, pointers[1]!);
    const later = await check(pointers[2]!);
    expect([...together, later]).toEqual([{ outcome }, { outcome }, { outcome }]);
    expect(pages().length).toBe(1);
  });

  test('AC-6: check and checkLink share the pages of the run', async () => {
    const { check, checkLink, pages } = harness({ [PAGE]: page() });
    expect((await checkLink(PAGE)).outcome).toBe('ok');
    expect(await check(pointers[0]!)).toEqual((await expected())[0]);
    expect(pages().length).toBe(1);
  });

  test('AC-6: pointers on the same BOE block share one request', async () => {
    const { checkAll, pages } = harness({ [BOE_BLOCK]: boe() });
    const [first, second] = await checkAll(BOE_POINTER, { ...BOE_POINTER });
    expect([first.outcome, second.outcome]).toEqual(['ok', 'ok']);
    expect(pages().length).toBe(1);
  });
});

describe('AC-7: permanent redirects and checkLink', () => {
  test.for([301, 308])(
    'AC-7: after a %i the target is not requested and a new run starts from the url',
    async (status) => {
      const { check, newRun, pages } = harness({ [DEEP]: redirect('../c/d?x=1', status) });
      const moved = { outcome: 'moved', to: `${HOST}/c/d?x=1` };
      expect(await check(pointer(DEEP))).toEqual(moved);
      expect(await newRun().check(pointer(DEEP))).toEqual(moved);
      expect(pages().map((request) => request.url)).toEqual([DEEP, DEEP]);
    },
  );

  test.for<[string, Reply, object]>([
    ['200', OK, { outcome: 'ok' }],
    ['an empty 200', { body: '' }, { outcome: 'ok' }],
    ['a 200 that is not HTML', { headers: { 'content-type': 'application/pdf' } }, { outcome: 'ok' }],
    ['404', { status: 404 }, { outcome: 'gone' }],
    ['410', { status: 410 }, { outcome: 'gone' }],
    ['403', { status: 403 }, { outcome: 'blocked' }],
    ['500', { status: 500 }, { outcome: 'unavailable' }],
    ['301', redirect('/c/d', 301), { outcome: 'moved', to: `${HOST}/c/d` }],
    ['308', redirect('/c/d', 308), { outcome: 'moved', to: `${HOST}/c/d` }],
    ['a redirect home', redirect('/', 302), { outcome: 'redirected_to_home', to: `${HOST}/` }],
  ])('AC-7: checkLink of %s', async ([, reply, result]) => {
    const { checkLink } = harness({ [DEEP]: reply, [`${HOST}/`]: OK });
    expect(await checkLink(DEEP)).toEqual(result);
  });

  test('AC-7: checkLink follows a temporary redirect to an ok without a hash', async () => {
    const { checkLink, urls } = harness({ [PAGE]: redirect('/b', 307), [`${HOST}/b`]: OK });
    expect(await checkLink(PAGE)).toEqual({ outcome: 'ok' });
    expect(urls()).toContain(`${HOST}/b`);
  });
});

describe('AC-8: long Crawl-delay', () => {
  const SLOW = robotsTxt('User-agent: *', 'Crawl-delay: 60');
  const env = { SOURCE_TIMEOUT_MS: '10000' };

  test('AC-8: two pages are read with their requests 60 s apart', async () => {
    const { checkAll, pages } = harness(
      { [ROBOTS]: SLOW, [PAGE]: page(), [`${HOST}/b`]: page() },
      { env },
    );
    const results = await checkAll(pointer(), pointer(`${HOST}/b`));
    expect(results.map((result) => result.outcome)).toEqual(['ok', 'ok']);
    const [first, second] = pages();
    expect(second!.at - first!.at).toBe(60_000);
  });

  test('AC-8: a temporary redirect waits 60 s for its second request and is read', async () => {
    const { check, pages } = harness(
      { [ROBOTS]: SLOW, [PAGE]: redirect('/b', 302), [`${HOST}/b`]: page() },
      { env },
    );
    expect((await check(pointer())).outcome).toBe('ok');
    const [first, second] = pages();
    expect(second!.at - first!.at).toBe(60_000);
  });

  test('AC-8: a server that never answers is unavailable 10 s after its request', async () => {
    const { check, pages, elapsed } = harness({ [ROBOTS]: SLOW, [PAGE]: { hang: true } }, { env });
    expect(await check(pointer())).toEqual({ outcome: 'unavailable' });
    expect(elapsed() - pages()[0]!.at).toBe(10_000);
  });

  test('AC-8: the 10 s also count from the request after a long wait', async () => {
    const { check, pages, elapsed } = harness(
      { [ROBOTS]: SLOW, [PAGE]: page(), [`${HOST}/b`]: { hang: true } },
      { env },
    );
    await check(pointer());
    expect(await check(pointer(`${HOST}/b`))).toEqual({ outcome: 'unavailable' });
    expect(pages()[1]!.at).toBe(60_000);
    expect(elapsed()).toBe(70_000);
  });
});

describe('AC-9: the seed graph', () => {
  test('AC-9: every pointer gets an outcome and each distinct page is requested once', async () => {
    const loaded = await loadGraph(fileURLToPath(new URL('../../../graph', import.meta.url)));
    if (!loaded.ok) throw new Error('graph/ does not load');
    const pointers = loaded.model.nodes.map((node) => ({
      url: String(node.url),
      locator: String(node.locator),
    }));
    // The page each pointer reads: the BOE block for `boe:`, else the url.
    const pageOf = ({ url, locator }: SourcePointer) =>
      locator.startsWith('boe:')
        ? `${BOE_API}/${new URL(url).searchParams.get('id')}/texto/bloque/${locator.slice(4)}`
        : url;
    const expected = [...new Set(pointers.map((p) => new URL(pageOf(p)).href))].sort();

    const fake = setup();
    const requested: string[] = [];
    const checker = createLinkChecker({
      transport: (url, init) => {
        if (url.endsWith('/robots.txt')) return fake.transport(url, init);
        requested.push(url);
        const reply = url.startsWith(BOE_API) ? boe() : page();
        return setup({ [url]: reply }).transport(url, init);
      },
      clock: fake.clock,
      hosts: fake.hosts,
      allowedHosts: async () =>
        new Set([BOE_HOST, ...pointers.map((p) => new URL(p.url).hostname)]),
      config: loadConfig({}),
    });
    const results = await fake.run(Promise.all(pointers.map((p) => checker.check(p))));

    expect(results.length).toBe(pointers.length);
    // Made-up pages have no real zones; every BOE pointer finds the block's text.
    const unexpected = results.flatMap(({ outcome }, i) =>
      outcome === 'ok' || (outcome === 'zone_missing' && !pointers[i]!.locator.startsWith('boe:'))
        ? []
        : [`${pointers[i]!.url} ${pointers[i]!.locator}: ${outcome}`],
    );
    expect(unexpected).toEqual([]);
    expect(expected.length).toBeGreaterThan(0);
    expect(requested.sort()).toEqual(expected);
  });
});
