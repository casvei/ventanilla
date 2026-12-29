import { readFileSync } from 'node:fs';
import type { ModelNode } from '@ventanilla/graph-schema';
import { describe, expect, test } from 'vitest';
import { createMemorySourceCache } from '../src/adapters/memory/source-cache.ts';
import { createHtmlReader } from '../src/adapters/sources/html.ts';
import { createReadSource } from '../src/app/read-source.ts';
import {
  contentHash,
  createMemoryGraph,
  type SourceError,
  type SourcePointer,
  type SourceReaderPort,
  type SourceText,
} from '../src/index.ts';
import { PAGE, setup, START } from './fetcher-fakes.ts';

const TTL = 60;

const node = (id: string, url = PAGE, locator = 'page'): ModelNode => ({
  id,
  type: 'Invented',
  title: `Title of ${id}`,
  url,
  locator,
});

const NODES = [node('a'), node('twin'), node('other', 'https://pages.example/b')];

const textAt = (pointer: SourcePointer, at: Date): SourceText => ({
  ok: true,
  trust: 'untrusted',
  text: `text of ${pointer.url}`,
  url: `${pointer.url}#zone`,
  fetched_at: at.toISOString(),
  from_cache: false,
  content_hash: contentHash(`text of ${pointer.url}`),
});

const failureOf = (pointer: SourcePointer): SourceError => ({
  ok: false,
  code: 'unavailable',
  url: pointer.url,
  detail: 'down',
});

type Answer = (pointer: SourcePointer) => Promise<SourceText | SourceError>;

// The use case with a reader that records what it is asked. It asks `proceed` as the fetcher does.
async function harness(answer?: Answer) {
  let now = Date.parse(START);
  const clock = { now: () => new Date(now), sleep: async () => {} };
  const graph = createMemoryGraph();
  await graph.loadGraph({ graph_version: '1.0.0', nodes: NODES, edges: [], variables: [] }, {});
  const cache = createMemorySourceCache();
  const seen: { nodeId: string; pointer: SourcePointer; hash: string; at: Date }[] = [];
  const record = cache.recordFingerprint.bind(cache);
  cache.recordFingerprint = async (nodeId, pointer, hash, at) => {
    seen.push({ nodeId, pointer: { url: pointer.url, locator: pointer.locator }, hash, at });
    await record(nodeId, pointer, hash, at);
  };
  const asked: SourcePointer[] = [];
  const openReader = (proceed: () => Promise<boolean>): SourceReaderPort => ({
    async read(pointer) {
      if (!(await proceed())) return failureOf(pointer);
      asked.push({ url: pointer.url, locator: pointer.locator });
      return answer ? answer(pointer) : textAt(pointer, clock.now());
    },
  });
  const readSource = createReadSource({ graph, cache, openReader, clock, ttlSeconds: TTL });
  return {
    readSource,
    cache,
    seen,
    asked,
    now: () => new Date(now),
    advance: (ms: number) => {
      now += ms;
    },
  };
}

const POINTER = { url: PAGE, locator: 'page' };

const ok = (result: { source: SourceText | SourceError } | undefined): SourceText => {
  if (!result?.source.ok) throw new Error(`no text: ${JSON.stringify(result?.source)}`);
  return result.source;
};

describe('AC-1: readSource', () => {
  test('AC-1: a miss reads the pointer of the node and stores the text for the TTL', async () => {
    const { readSource, cache, asked, seen, now } = await harness();
    const result = await readSource('a');
    expect(result?.node).toStrictEqual(NODES[0]);
    expect(ok(result)).toStrictEqual(textAt(POINTER, now()));
    expect(asked).toStrictEqual([POINTER]);

    const end = now().getTime() + TTL * 1000;
    expect(await cache.get(POINTER, new Date(end - 1))).toMatchObject({
      text: `text of ${PAGE}`,
      url: `${PAGE}#zone`,
    });
    expect(await cache.get(POINTER, new Date(end))).toBeUndefined();
    expect(seen).toStrictEqual([
      { nodeId: 'a', pointer: POINTER, hash: contentHash(`text of ${PAGE}`), at: now() },
    ]);
  });

  test('AC-1: a hit records the fingerprint too', async () => {
    const { readSource, seen, advance, now } = await harness();
    await readSource('a');
    const first = now().getTime();
    advance(1000);
    await readSource('a');
    expect(seen.map((s) => [s.nodeId, s.hash])).toStrictEqual([
      ['a', contentHash(`text of ${PAGE}`)],
      ['a', contentHash(`text of ${PAGE}`)],
    ]);
    expect(seen[1]!.at.getTime()).toBeGreaterThanOrEqual(first);
    expect(seen[1]!.at.getTime()).toBeLessThanOrEqual(now().getTime());
  });

  test('AC-1: an unknown id gives undefined and reads nothing', async () => {
    const { readSource, asked, seen } = await harness();
    expect(await readSource('nowhere')).toBeUndefined();
    expect(asked).toHaveLength(0);
    expect(seen).toHaveLength(0);
  });
});

describe('AC-2: what the cache gives', () => {
  test('AC-2: a hit is the text of the miss, marked from_cache', async () => {
    const { readSource, asked, advance } = await harness();
    const miss = ok(await readSource('a'));
    advance(1000);
    const hit = ok(await readSource('a'));
    expect(miss.from_cache).toBe(false);
    expect(hit).toStrictEqual({ ...miss, from_cache: true });
    expect(asked).toHaveLength(1);
  });

  test('AC-2: two nodes with one pointer ask once, and each gets its fingerprint', async () => {
    const { readSource, asked, seen } = await harness();
    await readSource('a');
    const second = await readSource('twin');
    expect(second?.node.id).toBe('twin');
    expect(ok(second).from_cache).toBe(true);
    expect(asked).toHaveLength(1);
    expect(seen.map((s) => s.nodeId)).toStrictEqual(['a', 'twin']);
  });

  test('AC-2: an error is not cached and leaves no fingerprint', async () => {
    const { readSource, asked, seen, cache, now } = await harness(async (p) => failureOf(p));
    expect((await readSource('a'))?.source).toStrictEqual(failureOf(POINTER));
    expect((await readSource('a'))?.source).toStrictEqual(failureOf(POINTER));
    expect(asked).toHaveLength(2);
    expect(seen).toHaveLength(0);
    expect(await cache.get(POINTER, now())).toBeUndefined();
  });

  test('AC-2: only the text of the zone is stored', async () => {
    const fake = setup({
      [PAGE]: {
        headers: { 'content-type': 'text/html' },
        body: '<nav>menu</nav><main><p>the zone</p></main><footer>legal</footer>',
      },
    });
    const graph = createMemoryGraph();
    await graph.loadGraph({ graph_version: '1.0.0', nodes: NODES, edges: [], variables: [] }, {});
    const cache = createMemorySourceCache();
    const fetchSource = fake.fetcher();
    const readSource = createReadSource({
      graph,
      cache,
      openReader: (proceed) =>
        createHtmlReader({ fetchSource: (url) => fetchSource(url, undefined, proceed) }),
      clock: fake.clock,
      ttlSeconds: TTL,
    });
    await fake.run(readSource('a'));
    expect((await cache.get(POINTER, fake.clock.now()))?.text).toBe('the zone');
  });
});

describe('AC-3: expiry', () => {
  test.each([
    ['one millisecond before the limit', -1, 1],
    ['at the limit', 0, 2],
    ['after the limit', 1, 2],
  ])('AC-3: %s', async (_, offset, requests) => {
    const { readSource, asked, advance } = await harness();
    await readSource('a');
    advance(TTL * 1000 + offset);
    expect(ok(await readSource('a')).from_cache).toBe(requests === 1);
    expect(asked).toHaveLength(requests);
  });
});

describe('AC-4: reads at the same time', () => {
  // A reader whose answers wait until the test lets them go.
  function held() {
    const waiting: { pointer: SourcePointer; go: (fail?: Error) => void }[] = [];
    const answer: Answer = (pointer) =>
      new Promise((resolve, reject) => {
        waiting.push({
          pointer,
          go: (fail) => (fail ? reject(fail) : resolve(textAt(pointer, new Date(START)))),
        });
      });
    const turn = () => new Promise((resolve) => setImmediate(resolve));
    return { answer, waiting, turn };
  }

  test('AC-4: two reads of one pointer share one request', async () => {
    const { answer, waiting, turn } = held();
    const { readSource, asked, seen } = await harness(answer);
    const both = Promise.all([readSource('a'), readSource('twin')]);
    await turn();
    expect(waiting).toHaveLength(1);
    waiting[0]!.go();
    const [first, second] = await both;
    expect([first?.node.id, second?.node.id]).toStrictEqual(['a', 'twin']);
    expect(ok(first).text).toBe(ok(second).text);
    expect(asked).toHaveLength(1);
    expect(seen.map((s) => s.nodeId).sort()).toStrictEqual(['a', 'twin']);
  });

  test('AC-4: two pointers do not share a request', async () => {
    const { answer, waiting, turn } = held();
    const { readSource } = await harness(answer);
    const both = Promise.all([readSource('a'), readSource('other')]);
    await turn();
    expect(waiting).toHaveLength(2);
    for (const read of waiting) read.go();
    await both;
  });

  test('AC-4: a read that throws is removed from the reads in progress', async () => {
    const { answer, waiting, turn } = held();
    const { readSource } = await harness(answer);
    const both = Promise.allSettled([readSource('a'), readSource('twin')]);
    await turn();
    expect(waiting).toHaveLength(1);
    waiting[0]!.go(new Error('broken'));
    expect((await both).map((r) => r.status)).toStrictEqual(['rejected', 'rejected']);

    const again = readSource('a');
    await turn();
    expect(waiting).toHaveLength(2);
    waiting[1]!.go();
    expect(ok(await again).from_cache).toBe(false);
  });

  test('AC-4: a second process that waited for the host finds the text and does not ask', async () => {
    const fake = setup({
      [PAGE]: { headers: { 'content-type': 'text/html' }, body: '<main>hello</main>' },
    });
    const graph = createMemoryGraph();
    await graph.loadGraph({ graph_version: '1.0.0', nodes: NODES, edges: [], variables: [] }, {});
    const cache = createMemorySourceCache();
    // Two processes: nothing in memory in common, only the cache and the host access.
    const start = () => {
      const fetchSource = fake.fetcher();
      return createReadSource({
        graph,
        cache,
        openReader: (proceed) =>
          createHtmlReader({ fetchSource: (url) => fetchSource(url, undefined, proceed) }),
        clock: fake.clock,
        ttlSeconds: TTL,
      });
    };
    const results = await fake.run(Promise.all([start()('a'), start()('twin')]));
    expect(fake.pages()).toHaveLength(1);
    expect(results.map((r) => ok(r).text)).toStrictEqual(['hello', 'hello']);
    expect(results.map((r) => ok(r).from_cache).sort()).toStrictEqual([false, true]);
  });
});

test('AC-1: the use case imports no adapter', () => {
  const source = readFileSync(new URL('../src/app/read-source.ts', import.meta.url), 'utf8');
  expect(source).not.toMatch(/from\s+['"][^'"]*adapters/);
});
