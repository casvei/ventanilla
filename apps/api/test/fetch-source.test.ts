import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { OK, PAGE, redirect, ROBOTS, robotsTxt, setup, START } from './fetcher-fakes.ts';

const { version } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
) as { version: string };
const AGENT = `ventanilla/${version} (+https://github.com/casvei/ventanilla)`;
const B = 'https://pages.example/b';
const C = 'https://pages.example/c';
const FAR = 'https://other.example/a';
const MiB = 1024 * 1024;

test('a read gives the bytes, the content type, the final URL and the time of the clock', async () => {
  const { read, pending } = setup({
    [PAGE]: {
      headers: { 'content-type': 'text/html; charset=utf-8' },
      body: [new Uint8Array([1, 2]), new Uint8Array([3])],
    },
  });
  const result = await read(PAGE);
  expect(result).toMatchObject({
    ok: true,
    url: PAGE,
    contentType: 'text/html; charset=utf-8',
    fetched_at: START,
  });
  expect(result.ok && Array.from(result.body)).toEqual([1, 2, 3]);
  expect(pending(), 'the deadline timer is cancelled').toBe(0);
});

describe('AC-1: what is sent', () => {
  test('AC-1: every request, robots.txt and redirects included, names the project only', async () => {
    const cookie = { 'set-cookie': 'id=1; Path=/' };
    const { read, sent } = setup({
      [ROBOTS]: { ...robotsTxt('User-agent: *', 'Disallow:'), headers: cookie },
      [PAGE]: { ...redirect(B), headers: { location: B, ...cookie } },
      [B]: { ...OK, headers: cookie },
      [C]: OK,
    });
    await read(PAGE);
    await read(C);
    expect(sent.map((request) => request.url)).toEqual([ROBOTS, PAGE, B, C]);
    for (const { url, headers } of sent) {
      expect(headers['user-agent'], url).toBe(AGENT);
      const others = Object.keys(headers).filter(
        (name) => !['user-agent', 'accept', 'accept-encoding', 'accept-language'].includes(name),
      );
      expect(others, url).toEqual([]);
    }
  });

  test('AC-1: the asked accept is sent with the page', async () => {
    const { read, pages } = setup({ [PAGE]: OK });
    await read(PAGE, 'application/pdf');
    expect(pages()[0]?.headers.accept).toBe('application/pdf');
  });
});

describe('AC-2: declared hosts, https and redirects', () => {
  test.each([
    'http://pages.example/a',
    'ftp://pages.example/a',
    'https://user@pages.example/a',
    'https://user:secret@pages.example/a',
    'https://pages.example:8443/a',
    'https://undeclared.example/a',
    'https://www.pages.example/a',
    'https://pages.example.undeclared.example/a',
    'not a url',
  ])('AC-2: %s is unavailable and nothing is requested', async (url) => {
    const { read, sent } = setup();
    expect(await read(url)).toMatchObject({ ok: false, code: 'unavailable', url });
    expect(sent.length).toBe(0);
  });

  test.each([301, 302, 303, 307, 308])('AC-2: a %i is followed by hand', async (status) => {
    const { read, pages, sent } = setup({ [PAGE]: redirect('/b', status), [B]: OK });
    expect(await read(PAGE)).toMatchObject({ ok: true, url: B });
    expect(pages().map((request) => request.url)).toEqual([PAGE, B]);
    expect(sent.filter((request) => !request.released).length).toBe(0);
  });

  const chain = (hops: number) =>
    Object.fromEntries([
      ...Array.from({ length: hops }, (_, i) => [
        `https://pages.example/${i}`,
        redirect(`/${i + 1}`),
      ]),
      [`https://pages.example/${hops}`, OK],
    ]);

  test('AC-2: five redirects are followed', async () => {
    const { read } = setup(chain(5));
    expect(await read('https://pages.example/0')).toMatchObject({
      ok: true,
      url: 'https://pages.example/5',
    });
  });

  test('AC-2: a sixth redirect is not followed', async () => {
    const { read, pages } = setup(chain(6));
    expect(await read('https://pages.example/0')).toMatchObject({
      ok: false,
      code: 'unavailable',
      url: 'https://pages.example/0',
    });
    expect(pages().length).toBe(6);
  });

  test.each([
    'http://pages.example/b',
    'https://undeclared.example/b',
    'https://user@pages.example/b',
    'https://pages.example:8443/b',
  ])('AC-2: a redirect to %s is not requested', async (target) => {
    const { read, pages } = setup({ [PAGE]: redirect(target) });
    expect(await read(PAGE)).toMatchObject({ ok: false, code: 'unavailable', url: PAGE });
    expect(pages().map((request) => request.url)).toEqual([PAGE]);
  });

  test('AC-2: each hop obeys robots.txt, and the error keeps the URL asked for', async () => {
    const { read, pages } = setup({
      [PAGE]: redirect(FAR),
      'https://other.example/robots.txt': robotsTxt('User-agent: *', 'Disallow: /a'),
      [FAR]: OK,
    });
    expect(await read(PAGE)).toMatchObject({ ok: false, code: 'blocked_by_robots', url: PAGE });
    expect(pages().map((request) => request.url)).toEqual([PAGE]);
  });

  test('AC-2: each hop takes its own slot', async () => {
    const { read, pages } = setup({ [PAGE]: redirect('/b'), [B]: OK });
    await read(PAGE);
    expect(pages().map((request) => request.at)).toEqual([0, 1000]);
  });
});

describe('AC-3: robots.txt', () => {
  const rules = robotsTxt('User-agent: *', 'Disallow: /private');

  test('AC-3: it is requested once per host and kept', async () => {
    const { read, fetcher, run, urls, hosts } = setup({
      [ROBOTS]: rules,
      [PAGE]: OK,
      [B]: OK,
      [C]: OK,
    });
    await read(PAGE);
    await read(B);
    await run(fetcher()(C));
    expect(urls()).toEqual([ROBOTS, PAGE, B, C]);
    expect(await hosts.robots('pages.example')).toMatchObject({
      body: rules.body,
      expiresAt: new Date(Date.parse(START) + 24 * 3600_000),
    });
  });

  test('AC-3: it is asked for again after 24 hours, not before', async () => {
    const { read, advance, urls } = setup({ [ROBOTS]: rules, [PAGE]: OK });
    const asked = () => urls().filter((url) => url === ROBOTS).length;
    await read(PAGE);
    advance(24 * 3600_000 - 1);
    await read(PAGE);
    expect(asked()).toBe(1);
    advance(2);
    await read(PAGE);
    expect(asked()).toBe(2);
  });

  test('AC-3: a disallowed URL is blocked_by_robots and never requested', async () => {
    const url = 'https://pages.example/private/x';
    const { read, urls } = setup({ [ROBOTS]: rules, [url]: OK });
    expect(await read(url)).toMatchObject({ ok: false, code: 'blocked_by_robots', url });
    expect(urls()).toEqual([ROBOTS]);
  });

  test.each([401, 403, 404, 410])('AC-3: a %i allows everything', async (status) => {
    const { read, urls } = setup({
      [ROBOTS]: { status, body: 'User-agent: *\nDisallow: /\n' },
      [PAGE]: OK,
      [B]: OK,
    });
    expect((await read(PAGE)).ok).toBe(true);
    expect((await read(B)).ok).toBe(true);
    expect(urls()).toEqual([ROBOTS, PAGE, B]);
  });

  test.each([
    ['a 500', { status: 500 }],
    ['a 503', { status: 503 }],
    ['no answer', { error: new TypeError('fetch failed') }],
    ['a body over 2 MiB', { body: new Uint8Array(2 * MiB + 1).fill(35) }],
  ])('AC-3: %s is unavailable, not kept, and the page is not requested', async (_, reply) => {
    let broken = true;
    const { read, urls } = setup({ [ROBOTS]: () => (broken ? reply : rules), [PAGE]: OK });
    expect(await read(PAGE)).toMatchObject({ ok: false, code: 'unavailable', url: PAGE });
    expect(urls()).toEqual([ROBOTS]);
    broken = false;
    expect((await read(PAGE)).ok).toBe(true);
    expect(urls()).toEqual([ROBOTS, ROBOTS, PAGE]);
  });

  test('AC-3: a body of exactly 2 MiB is accepted', async () => {
    const { read } = setup({
      [ROBOTS]: { body: new Uint8Array(2 * MiB).fill(35) },
      [PAGE]: OK,
    });
    expect((await read(PAGE)).ok).toBe(true);
  });

  test('AC-3: a redirected robots.txt is followed without a robots.txt of its own', async () => {
    const moved = 'https://other.example/rules.txt';
    const { read, urls } = setup({
      [ROBOTS]: redirect(moved),
      [moved]: rules,
      [PAGE]: OK,
    });
    expect((await read(PAGE)).ok).toBe(true);
    expect(await read('https://pages.example/private')).toMatchObject({
      code: 'blocked_by_robots',
    });
    expect(urls()).toEqual([ROBOTS, moved, PAGE]);
  });

  test.each(['http://pages.example/r.txt', 'https://undeclared.example/robots.txt'])(
    'AC-3: a robots.txt redirected to %s is unavailable',
    async (target) => {
      const { read, urls } = setup({ [ROBOTS]: redirect(target), [PAGE]: OK });
      expect(await read(PAGE)).toMatchObject({ ok: false, code: 'unavailable' });
      expect(urls()).toEqual([ROBOTS]);
    },
  );

  test('AC-3: a robots.txt that redirects for ever stops after five hops', async () => {
    const { read, urls } = setup({ [ROBOTS]: redirect('/robots.txt'), [PAGE]: OK });
    expect(await read(PAGE)).toMatchObject({ ok: false, code: 'unavailable' });
    expect(urls()).toEqual(Array(6).fill(ROBOTS));
  });
});

describe('AC-4: pace', () => {
  const routes = { [PAGE]: OK, [B]: OK, [C]: OK, [FAR]: OK };
  const times = (pages: { at: number }[]) => pages.map((request) => request.at).sort((a, b) => a - b);

  test('AC-4: pages of a host are spaced by SOURCE_MIN_INTERVAL_MS; robots.txt takes no slot', async () => {
    const { readAll, pages } = setup(routes, { env: { SOURCE_MIN_INTERVAL_MS: '1500' } });
    await readAll(PAGE, B, C);
    expect(times(pages())).toEqual([0, 1500, 3000]);
  });

  test.each([
    ['Crawl-delay is longer', ['Crawl-delay: 3'], '1000', 3000],
    ['Request-rate is longer', ['Crawl-delay: 2', 'Request-rate: 1/5'], '1000', 5000],
    ['the minimum is longer', ['Crawl-delay: 2', 'Request-rate: 1/3'], '4000', 4000],
  ])('AC-4: the longest interval wins: %s', async (_, lines, min, spacing) => {
    const { readAll, pages } = setup(
      { ...routes, [ROBOTS]: robotsTxt('User-agent: *', ...lines) },
      { env: { SOURCE_MIN_INTERVAL_MS: min } },
    );
    await readAll(PAGE, B);
    expect(times(pages())).toEqual([0, spacing]);
  });

  test('AC-4: two hosts do not wait for each other', async () => {
    const { readAll, pages } = setup(routes);
    await readAll(PAGE, FAR);
    expect(times(pages())).toEqual([0, 0]);
  });

  test('AC-4: two fetchers over the same HostAccess share the pace', async () => {
    const { run, fetcher, pages } = setup(routes);
    await run(Promise.all([fetcher()(PAGE), fetcher()(B)]));
    expect(times(pages())).toEqual([0, 1000]);
  });
});

describe('AC-5: one deadline', () => {
  const env = { SOURCE_TIMEOUT_MS: '5000' };
  const timesOut = async (routes: Parameters<typeof setup>[0]) => {
    const world = setup(routes, { env });
    expect(await world.read(PAGE)).toMatchObject({ ok: false, code: 'timeout', url: PAGE });
    expect(world.elapsed()).toBe(5000);
    expect(world.sent.at(-1)?.signal.aborted).toBe(true);
    expect(world.pending()).toBe(0);
    return world;
  };

  test('AC-5: while reading robots.txt', async () => {
    const { urls } = await timesOut({ [ROBOTS]: { hang: true }, [PAGE]: OK });
    expect(urls()).toEqual([ROBOTS]);
  });

  test('AC-5: while waiting for the page', async () => {
    await timesOut({ [PAGE]: { hang: true } });
  });

  test('AC-5: after a redirect', async () => {
    await timesOut({ [PAGE]: redirect('/b'), [B]: { hang: true } });
  });

  test('AC-5: while reading the body', async () => {
    const { sent } = await timesOut({ [PAGE]: { body: 'half', stall: true } });
    expect(sent.at(-1)?.released).toBe(true);
  });

  test('AC-5: the steps share the deadline', async () => {
    await timesOut({
      [ROBOTS]: { status: 404, delay: 3000 },
      [PAGE]: { ...OK, delay: 3000 },
    });
  });

  test('AC-5: a slot after the deadline is a timeout at once and is not reserved', async () => {
    const { read, elapsed, advance, pages, reserved } = setup(
      { [ROBOTS]: robotsTxt('User-agent: *', 'Crawl-delay: 60'), [PAGE]: OK, [B]: OK },
      { env },
    );
    expect((await read(PAGE)).ok).toBe(true);
    expect(await read(B)).toMatchObject({ ok: false, code: 'timeout', url: B });
    expect(elapsed()).toBe(0);
    expect(reserved.length).toBe(1);
    expect(pages().length).toBe(1);
    advance(60_000);
    expect((await read(B)).ok).toBe(true);
    expect(elapsed()).toBe(60_000);
  });
});

describe('AC-6: size limit', () => {
  const env = { SOURCE_MAX_BYTES: '10' };
  const bytes = (n: number) => new Uint8Array(n).fill(97);

  test('AC-6: a body of exactly the limit is read', async () => {
    const { read } = setup({ [PAGE]: { body: [bytes(6), bytes(4)] } }, { env });
    const result = await read(PAGE);
    expect(result.ok && result.body.length).toBe(10);
  });

  test.each([undefined, '1', '10'])(
    'AC-6: one byte more is too_large when Content-Length is %s',
    async (length) => {
      const headers: Record<string, string> = length ? { 'content-length': length } : {};
      const { read } = setup({ [PAGE]: { headers, body: [bytes(6), bytes(5)] } }, { env });
      expect(await read(PAGE)).toMatchObject({ ok: false, code: 'too_large', url: PAGE });
    },
  );

  test('AC-6: the stream is cut', async () => {
    function* endless() {
      for (let i = 0; i < 10_000; i++) yield bytes(4);
    }
    const { read, pages } = setup({ [PAGE]: { body: endless() } }, { env });
    expect(await read(PAGE)).toMatchObject({ ok: false, code: 'too_large' });
    expect(pages()[0]?.chunks).toBe(3);
    expect(pages()[0]?.released).toBe(true);
  });

  // The default limit, 16 MiB, in chunks of 1 MiB that share one buffer.
  const chunk = bytes(MiB);
  const sixteen = Array.from({ length: 16 }, () => chunk);

  test('size limit AC-3: by default a page of exactly 16777216 bytes is read whole', async () => {
    const { read } = setup({ [PAGE]: { body: sixteen } });
    const result = await read(PAGE);
    expect(result.ok ? result.body.length : result.detail).toBe(16_777_216);
  });

  test('size limit AC-3: by default one byte more is too_large', async () => {
    const { read } = setup({ [PAGE]: { body: [...sixteen, chunk.subarray(0, 1)] } });
    const result = await read(PAGE);
    // Primitives only: a wrong success would carry 16 MiB into the failure message.
    expect(result.ok ? 'read' : [result.code, result.detail]).toEqual([
      'too_large',
      'over 16777216 bytes',
    ]);
  });
});

describe('AC-7: unavailable', () => {
  test.each([201, 204, 206, 300, 302, 304, 400, 404, 410, 429, 500, 503])(
    'AC-7: a final %i carries the status',
    async (status) => {
      const { read, sent } = setup({ [PAGE]: { status, body: 'no' } });
      const result = await read(PAGE);
      expect(result).toMatchObject({ ok: false, code: 'unavailable', url: PAGE, status });
      expect(!result.ok && result.detail).toContain(String(status));
      expect(sent.filter((request) => !request.released).length).toBe(0);
    },
  );

  const failure = (code: string) =>
    new TypeError('fetch failed', { cause: Object.assign(new Error(code), { code }) });

  test('AC-7: DNS, connection and TLS failures are told apart in detail', async () => {
    const details: string[] = [];
    for (const code of ['ENOTFOUND', 'ECONNREFUSED', 'CERT_HAS_EXPIRED']) {
      const { read, pending } = setup({ [PAGE]: { error: failure(code) } });
      const result = await read(PAGE);
      expect(result).toMatchObject({ ok: false, code: 'unavailable', url: PAGE });
      if (!result.ok) details.push(result.detail);
      expect(pending()).toBe(0);
    }
    expect(new Set(details).size).toBe(3);
  });

  test('AC-7: a body that breaks half way is unavailable', async () => {
    const { read } = setup({ [PAGE]: { body: 'half', breaks: failure('ECONNRESET') } });
    expect(await read(PAGE)).toMatchObject({ ok: false, code: 'unavailable', url: PAGE });
  });

});

describe('AC-4: proceed, asked after the wait and before the page', () => {
  test('AC-4: false requests nothing but robots.txt and is unavailable', async () => {
    const { fetcher, run, urls } = setup({ [PAGE]: OK });
    const result = await run(fetcher()(PAGE, undefined, async () => false));
    expect(result).toMatchObject({ ok: false, code: 'unavailable', url: PAGE });
    expect(!result.ok && result.detail).toBeTruthy();
    expect(!result.ok && result.detail).not.toMatch(/^request failed/);
    expect(urls()).toEqual([ROBOTS]);
  });

  test('AC-4: it is awaited once the slot has come', async () => {
    const { fetcher, run, urls, elapsed } = setup({ [PAGE]: OK, [B]: OK });
    const fetchSource = fetcher();
    await run(fetchSource(PAGE));
    const asked: { at: number; sent: string[] }[] = [];
    const result = await run(
      fetchSource(B, undefined, async () => {
        asked.push({ at: elapsed(), sent: urls() });
        return true;
      }),
    );
    expect(result).toMatchObject({ ok: true, url: B });
    expect(asked).toEqual([{ at: 1000, sent: [ROBOTS, PAGE] }]);
    expect(urls()).toEqual([ROBOTS, PAGE, B]);
  });
});
