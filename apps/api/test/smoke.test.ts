import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadGraph } from '@ventanilla/graph-schema';
import { describe, expect, test } from 'vitest';
import { loadConfig, SOURCE_ERROR_CODES, type Transport } from '../src/index.ts';
import { fakeClock } from './fetcher-fakes.ts';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const read = (path: string): string => readFileSync(`${ROOT}${path}`, 'utf8');
const { version } = JSON.parse(read('apps/api/package.json')) as { version: string };

type Smoke = typeof import('../smoke/sources.ts');
type Graph = Parameters<Smoke['runSmoke']>[0]['graph'];

interface Pointer {
  url: string;
  locator: string;
  fallback_url?: string;
}

const graphOf = (pointers: Pointer[]): Graph =>
  ({
    nodes: pointers.map((pointer, i) => ({
      id: `n${i}`,
      type: 'OfficialPage',
      title: `Node ${i}`,
      description: 'Node',
      scope: 'state',
      status: 'ok',
      ...pointer,
    })),
    edges: [],
    variables: [],
  }) as unknown as Graph;

const lawUrl = (law: string) => `https://www.boe.es/buscar/act.php?id=${law}`;
const apiUrl = (law: string, anchor: string) =>
  `https://www.boe.es/datosabiertos/api/legislacion-consolidada/id/${law}/texto/bloque/${anchor}`;
const article = (anchor: string): Pointer => ({ url: lawUrl('BOE-A-2000-1'), locator: `boe:${anchor}` });
const ARTICLES = ['a1', 'a2', 'a3', 'a4', 'a5'].map(article);
const ONE = 'https://one.example/page';
const TWO = 'https://two.example/page';

// Characters of every article and every page served below.
const CHARS = 2468;
const TEXT = 'x'.repeat(CHARS);
const XML = `<response><data><bloque><version fecha_vigencia="20000101"><p>${TEXT}</p></version></bloque></data></response>`;
const HTML = `<html><body><main><p>${TEXT}</p></main></body></html>`;

interface Reply {
  status?: number;
  headers?: Record<string, string>;
  body?: string;
  /** Fake ms before the response. */
  delay?: number;
  /** Fake ms before the body ends. */
  bodyDelay?: number;
  hang?: boolean;
}

interface Sent {
  url: string;
  headers: Record<string, string>;
  at: number;
}

interface Options {
  routes?: Record<string, Reply>;
  env?: Record<string, string>;
  /** Fake ms of every page and robots.txt request without a route of its own. */
  delay?: number;
  robotsDelay?: number;
}

// Runs the smoke on a fake transport and a fake clock. `robots.txt` answers 404 by default, the
// BOE API answers one article and every other URL one page.
async function smoke(graph: Graph, options: Options = {}) {
  const { runSmoke } = (await import('../smoke/sources.ts')) as Smoke;
  const time = fakeClock();
  const began = time.clock.now().getTime();
  const sent: Sent[] = [];
  let open = 0;
  let mostOpen = 0;
  const transport: Transport = async (url, { headers, signal }) => {
    sent.push({ url, headers, at: time.clock.now().getTime() - began });
    const robots = url.endsWith('/robots.txt');
    const reply: Reply =
      options.routes?.[url] ??
      (robots
        ? { status: 404, delay: options.robotsDelay }
        : {
            delay: options.delay,
            headers: { 'content-type': url.includes('/datosabiertos/') ? 'application/xml' : 'text/html' },
            body: url.includes('/datosabiertos/') ? XML : HTML,
          });
    // Page requests in flight, from the request to the end or cancellation of its body.
    let ended = robots;
    const end = () => {
      if (!ended) open--;
      ended = true;
    };
    if (!robots) mostOpen = Math.max(mostOpen, ++open);
    try {
      if (reply.hang) {
        await new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
      }
      if (reply.delay) await time.clock.sleep(reply.delay, signal);
    } catch (error) {
      end();
      throw error;
    }
    let read = false;
    return {
      status: reply.status ?? 200,
      headers: new Headers(reply.headers),
      body: {
        [Symbol.asyncIterator]: (): AsyncIterator<Uint8Array> => ({
          async next() {
            if (!read) {
              read = true;
              if (reply.bodyDelay) await time.clock.sleep(reply.bodyDelay, signal);
              return { done: false, value: new TextEncoder().encode(reply.body ?? '') };
            }
            end();
            return { done: true, value: undefined };
          },
          async return() {
            end();
            return { done: true, value: undefined };
          },
        }),
      },
    };
  };
  const result = await time.run(
    runSmoke({ graph, transport, clock: time.clock, config: loadConfig(options.env ?? {}) }),
  );
  const lines = result.stdout.split('\n').filter((line) => line.trim() !== '');
  return {
    ...result,
    lines,
    sent,
    mostOpen: () => mostOpen,
    pages: () => sent.filter((request) => !request.url.endsWith('/robots.txt')),
  };
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const number = (value: number) => new RegExp(`(?<!\\d)${value}(?!\\d)`);
const isArticle = (line: string, { url, locator }: Pointer) =>
  line.includes(new URL(url).searchParams.get('id')!) &&
  new RegExp(`(#|boe:)${escape(locator.slice(4))}(?![\\w-])`).test(line);
const isPage = (line: string, url: string) =>
  new RegExp(`${escape(url)}(?![\\w#/?&=+%-])`).test(line);

function lineOf(lines: string[], source: Pointer | string): string {
  const found = lines.filter((line) =>
    typeof source === 'string' ? isPage(line, source) : isArticle(line, source),
  );
  const name = typeof source === 'string' ? source : `${source.url} ${source.locator}`;
  expect(found.length, `lines of ${name} in:\n${lines.join('\n')}`).toBe(1);
  return found[0];
}

const codesIn = (line: string) => SOURCE_ERROR_CODES.filter((code) => line.includes(code));
// A latency that was not measured is a lone `-`.
const NO_LATENCY = /(^|[\s=:|(])-($|[\s,;|)]|ms\b)/;

describe('AC-1: what the smoke run reads and prints', () => {
  test('reads every distinct boe: pointer of the seed and the first page of each HTML host', async () => {
    const loaded = await loadGraph(`${ROOT}graph`);
    if (!loaded.ok) throw new Error('the seed does not load');
    const nodes = loaded.model.nodes as unknown as Pointer[];
    const articles = new Map<string, Pointer>();
    const pages = new Map<string, Pointer>();
    for (const node of nodes) {
      if (node.locator.startsWith('boe:')) articles.set(`${node.url} ${node.locator}`, node);
      else if (!pages.has(new URL(node.url).hostname)) pages.set(new URL(node.url).hostname, node);
    }

    const run = await smoke(loaded.model);

    expect(articles.size).toBeGreaterThanOrEqual(5);
    for (const pointer of articles.values()) lineOf(run.lines, pointer);
    for (const pointer of pages.values()) {
      const rest = run.lines.filter((line) => ![...articles.values()].some((a) => isArticle(line, a)));
      lineOf(rest, pointer.url);
    }
    expect(run.lines.length).toBeGreaterThanOrEqual(articles.size + pages.size);
    const expected = [
      ...[...articles.values()].map(({ url, locator }) =>
        apiUrl(new URL(url).searchParams.get('id')!, locator.slice(4)),
      ),
      ...[...pages.values()].map(({ url }) => new URL(url).href),
    ];
    expect(run.pages().map(({ url }) => url).sort()).toEqual(expected.sort());
    expect(run.exitCode).toBe(0);
  });

  test('one page per HTML host, www.boe.es included; repeated pointers once; no fallback_url', async () => {
    const run = await smoke(
      graphOf([
        ...ARTICLES,
        ARTICLES[0],
        { url: lawUrl('BOE-A-2000-2'), locator: 'page' },
        { url: ONE, locator: 'page', fallback_url: 'https://fallback.example/x' },
        { url: 'https://one.example/other', locator: 'page' },
        { url: TWO, locator: 'page' },
      ]),
    );
    expect(run.pages().map(({ url }) => url).sort()).toEqual(
      [
        ...['a1', 'a2', 'a3', 'a4', 'a5'].map((a) => apiUrl('BOE-A-2000-1', a)),
        lawUrl('BOE-A-2000-2'),
        ONE,
        TWO,
      ].sort(),
    );
    expect(run.lines.filter((line) => isArticle(line, ARTICLES[0])).length).toBe(1);
    expect(run.exitCode).toBe(0);
  });

  test('each line has the result, the cold latency of the page request and the characters', async () => {
    const run = await smoke(
      graphOf([
        ...ARTICLES,
        { url: ONE, locator: 'page' },
        { url: TWO, locator: 'page' },
      ]),
      {
        delay: 1370,
        robotsDelay: 777,
        routes: {
          [ONE]: { delay: 1370, bodyDelay: 500, headers: { 'content-type': 'text/html' }, body: HTML },
          [TWO]: { status: 302, delay: 310, headers: { location: `${TWO}/moved` } },
          [`${TWO}/moved`]: { delay: 420, headers: { 'content-type': 'text/html' }, body: HTML },
        },
      },
    );
    const expected: [Pointer | string, number][] = [
      ...ARTICLES.map((pointer): [Pointer, number] => [pointer, 1370]),
      [ONE, 1870],
      [TWO, 730],
    ];
    for (const [source, latency] of expected) {
      const line = lineOf(run.lines, source);
      expect(line).toMatch(number(latency));
      expect(line).toMatch(number(CHARS));
      expect(codesIn(line)).toEqual([]);
    }
    expect(run.mostOpen()).toBe(1);
    expect(run.exitCode).toBe(0);
  });

  test('exits 1 when an article fails', async () => {
    const six = [...ARTICLES, article('a6')];
    const run = await smoke(graphOf(six), {
      routes: { [apiUrl('BOE-A-2000-1', 'a6')]: { status: 500 } },
    });
    expect(codesIn(lineOf(run.lines, six[5]))).toEqual(['unavailable']);
    expect(run.exitCode).toBe(1);
  });

  test('exits 1 when fewer than five articles were read', async () => {
    const run = await smoke(graphOf([...ARTICLES.slice(0, 4), ARTICLES[0], { url: ONE, locator: 'page' }]));
    for (const pointer of ARTICLES.slice(0, 4)) expect(codesIn(lineOf(run.lines, pointer))).toEqual([]);
    expect(run.exitCode).toBe(1);
  });

  test('a page that fails is printed and does not change the exit code', async () => {
    const run = await smoke(graphOf([...ARTICLES, { url: ONE, locator: 'page' }]), {
      routes: { [ONE]: { status: 500 } },
    });
    expect(codesIn(lineOf(run.lines, ONE))).toEqual(['unavailable']);
    expect(run.exitCode).toBe(0);
  });

  test.each([
    ['disallowed', 'User-agent: *\nDisallow: /\n'],
    ['outside its hours', 'User-agent: *\nVisit-time: 0100-0645\n'],
  ])('a page %s by robots.txt is printed as that, without a latency', async (_, body) => {
    const run = await smoke(graphOf([...ARTICLES, { url: ONE, locator: 'page' }]), {
      routes: { 'https://one.example/robots.txt': { body } },
    });
    const line = lineOf(run.lines, ONE);
    expect(line).toMatch(/robots|hours|visit/i);
    expect(line).not.toMatch(/fail|error/i);
    expect(line.replace(ONE, '')).toMatch(NO_LATENCY);
    expect(run.pages().map(({ url }) => url)).not.toContain(ONE);
    expect(run.exitCode).toBe(0);
  });
});

describe('AC-2: make smoke', () => {
  // Each rule of the Makefile: its target with its prerequisites and recipe.
  const rules = () =>
    read('Makefile')
      .split('\n')
      .filter((line) => line !== '' && !line.startsWith('#'))
      .reduce<string[]>((all, line) => {
        if (line.startsWith('\t')) all[all.length - 1] += `\n${line}`;
        else all.push(line);
        return all;
      }, []);

  test('smoke runs the script, is phony and nothing else changes', () => {
    const all = rules();
    const phony = all.find((rule) => rule.startsWith('.PHONY:'))!.split(/\s+/).slice(1);
    expect(phony.sort()).toEqual(
      ['graph-validate', 'harness', 'lint', 'smoke', 'test', 'tests', 'typecheck'],
    );
    expect(all).toContain('smoke: node_modules/.install.stamp\n\tnode apps/api/smoke/sources.ts');
    expect(all.filter((rule) => !rule.startsWith('.PHONY:') && !rule.startsWith('smoke:'))).toEqual([
      'node_modules/.install.stamp: pnpm-lock.yaml\n\tpnpm install --frozen-lockfile\n\ttouch $@',
      'lint: node_modules/.install.stamp\n\tpnpm lint',
      'typecheck: node_modules/.install.stamp\n\tpnpm typecheck',
      'graph-validate: node_modules/.install.stamp\n\tpnpm graph validate graph/',
      'test: node_modules/.install.stamp\n\tpnpm test',
      'tests: test',
      'harness: lint typecheck graph-validate test',
    ]);
    for (const file of readdirSync(`${ROOT}.github/workflows`)) {
      expect(read(`.github/workflows/${file}`).includes('smoke'), file).toBe(false);
    }
  });
});

describe('AC-3: the reads go through the fetcher and the readers', () => {
  const pages = graphOf([...ARTICLES, { url: ONE, locator: 'page' }]);

  test('asks robots.txt first, sends the User-Agent and keeps the spacing on a host', async () => {
    const run = await smoke(pages, { env: { SOURCE_MIN_INTERVAL_MS: '3000' } });
    for (const { headers } of run.sent) {
      expect(new Headers(headers).get('user-agent')).toBe(
        `ventanilla/${version} (+https://github.com/casvei/ventanilla)`,
      );
    }
    const urls = run.sent.map(({ url }) => url);
    for (const origin of ['https://www.boe.es', 'https://one.example']) {
      expect(urls.filter((url) => url.startsWith(origin))[0]).toBe(`${origin}/robots.txt`);
      expect(urls.filter((url) => url === `${origin}/robots.txt`).length).toBe(1);
    }
    const boe = run.pages().filter(({ url }) => url.startsWith('https://www.boe.es'));
    expect(boe.length).toBe(5);
    for (let i = 1; i < boe.length; i++) expect(boe[i].at - boe[i - 1].at).toBeGreaterThanOrEqual(3000);
  });

  test('keeps the size and time limits', async () => {
    const run = await smoke(graphOf([...ARTICLES, { url: ONE, locator: 'page' }, { url: TWO, locator: 'page' }]), {
      env: { SOURCE_MAX_BYTES: '3000' },
      routes: { [ONE]: { body: 'y'.repeat(3001) }, [TWO]: { hang: true } },
    });
    expect(codesIn(lineOf(run.lines, ONE))).toEqual(['too_large']);
    expect(codesIn(lineOf(run.lines, TWO))).toEqual(['timeout']);
    expect(run.exitCode).toBe(0);
  });

  test('allows the hosts of url and fallback_url of the graph and no other', async () => {
    const declared = 'https://declared.example/moved';
    const run = await smoke(
      graphOf([
        ...ARTICLES,
        { url: ONE, locator: 'page', fallback_url: 'https://declared.example/x' },
        { url: TWO, locator: 'page' },
      ]),
      {
        routes: {
          [ONE]: { status: 302, headers: { location: declared } },
          [TWO]: { status: 302, headers: { location: 'https://undeclared.example/a' } },
        },
      },
    );
    expect(codesIn(lineOf(run.lines, ONE))).toEqual([]);
    expect(codesIn(lineOf(run.lines, TWO))).toEqual(['unavailable']);
    expect(run.sent.map(({ url }) => url)).toContain(declared);
    expect(run.sent.filter(({ url }) => url.includes('undeclared.example')).length).toBe(0);
  });

  test('the script uses them, names no source and has no database', () => {
    const script = read('apps/api/smoke/sources.ts');
    for (const needed of [
      'createSourceReader',
      'openReader',
      'createFetcher',
      'createMemoryHostAccess',
      'import.meta.main',
    ]) {
      expect(script).toContain(needed);
    }
    expect(script).not.toMatch(/postgres|pglite|from 'pg'|\bfetch\(/i);
    expect(script).not.toMatch(/https?:\/\/|\.es\b|\bdgt\b|seg-social|agenciatributaria/i);
  });
});
