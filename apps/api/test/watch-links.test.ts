import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadGraph, parseVocabulary, type ModelNode } from '@ventanilla/graph-schema';
import { describe, expect, test } from 'vitest';
import { createMemorySourceCache } from '../src/adapters/memory/source-cache.ts';
import { robotsTxt, type Reply, type Route } from './fetcher-fakes.ts';
import { changesAndConfirmations, loadDuringRun } from './watch-scenarios.ts';
import {
  A,
  A_OK,
  B1,
  B2,
  blocked,
  gone,
  graphOf,
  HOST_A,
  HOST_B,
  maintenance,
  moved,
  node,
  page,
  pointerOf,
  summary,
  unavailable,
  world,
  type WatchResult,
} from './watch-world.ts';

const FALLBACK = `https://${HOST_B}/fallback`;

// One watched node and a healthy page on the same host, so that no failure is a host outage.
const watched = (routes: Record<string, Route> = {}) =>
  world(graphOf([node('a', A), node('keep', A_OK)]), {
    routes: { [A]: page(), [A_OK]: page(), ...routes },
  });

const pendingUrls = (result: WatchResult) => result.pending.map((entry) => entry.url);

describe('readings', () => {
  test('#83 AC-1: every pointer and fallback is checked, each page once, hosts side by side', async () => {
    const slow: Reply = { ...page(), delay: 5000 };
    const w = await world(
      graphOf([
        node('a1', A, 'css:#one', { fallback_url: FALLBACK }),
        node('a1-again', A, 'css:#one', { fallback_url: FALLBACK }),
        node('a2', A, 'css:#two'),
        node('a3', A_OK, 'css:#one', { fallback_url: A }),
        node('b1', B1),
        node('b2', B2),
      ]),
      { routes: { [A]: slow, [A_OK]: slow, [B1]: page(), [B2]: page(), [FALLBACK]: page() } },
    );
    const cache = createMemorySourceCache();
    const pointer = { url: B1, locator: 'css:#one' };
    const cached = {
      text: 'Cached text.',
      url: B1,
      fetched_at: w.clock.now().toISOString(),
      content_hash: 'v1:cached',
    };
    await cache.put(
      pointer,
      { ok: true, trust: 'untrusted', from_cache: false, ...cached },
      new Date('2027-01-01T00:00:00.000Z'),
    );

    await w.run();

    const keys = w.calls.pointers.map((p) => `${p.url} ${p.locator}`);
    expect([...new Set(keys)].sort()).toEqual(
      [`${A} css:#one`, `${A} css:#two`, `${A_OK} css:#one`, `${B1} css:#one`, `${B2} css:#one`].sort(),
    );
    expect([...new Set(w.calls.links)].sort()).toEqual([A, FALLBACK].sort());

    const pages = w.pages();
    expect(pages.map((sent) => sent.url).sort()).toEqual([A, A_OK, B1, B2, FALLBACK].sort());
    for (const host of [HOST_A, HOST_B]) {
      const at = pages.filter((sent) => new URL(sent.url).hostname === host).map((sent) => sent.at);
      at.slice(1).forEach((time, i) => expect(time - at[i]!).toBeGreaterThanOrEqual(1000));
    }
    const other = pages.filter((sent) => new URL(sent.url).hostname === HOST_B);
    expect(other.filter((sent) => sent.at >= 5000)).toEqual([]);
    expect(await cache.get(pointer, w.clock.now())).toEqual(cached);
  });

  test('#83 AC-2: a reading less than 20 h after the counted one does not count; at 20 h it does', async () => {
    // One page only, so that no pacing moves the time of the reading.
    const w = await world(graphOf([node('a', A)]), { routes: { [A]: gone } });
    await w.run();
    // More than the pause between two pages of a host, which the second run takes up.
    w.advance(20 * 3_600_000 - 1001);
    expect((await w.run()).changed).toEqual([]);
    expect(await w.statusOf('a')).toBe('ok');
    w.advance(1001);
    expect(summary((await w.run()).changed)).toEqual(['a link_degraded']);
  });

  test('#83 AC-2: a run repeated on the same day changes nothing', async () => {
    const w = await world(graphOf([node('a', A), node('keep', A_OK), node('b1', B1), node('b2', B2)]), {
      routes: { [A]: gone, [A_OK]: page(), [B1]: unavailable, [B2]: unavailable },
    });
    await w.run();
    await w.day();
    const third = await w.day();
    expect(third.notices).toEqual([HOST_B]);
    const observed = await w.observed();

    const again = await w.run();

    expect([again.changed, again.lifted, again.notices]).toEqual([[], [], []]);
    expect(await w.observed()).toEqual(observed);
  });

  test.for<[string, Reply, number, string]>([
    ['gone', gone, 2, 'gone'],
    ['moved', moved(`https://${HOST_A}/new/place`), 2, 'moved'],
    ['redirected_to_home', moved(`https://${HOST_A}/`), 2, 'redirected_to_home'],
    ['blocked', blocked, 2, 'blocked'],
    ['a new fingerprint', page('Another text.'), 2, ''],
    ['zone_missing', maintenance, 3, 'zone_missing'],
    ['unavailable', unavailable, 3, 'unavailable'],
  ])('#83 AC-3: %s changes the status at its number of readings', async ([, reply, needed, outcome]) => {
    const w = await watched();
    await w.run(); // the baseline
    w.routes[A] = reply;

    for (let reading = 1; reading < needed; reading++) {
      const result = await w.day();
      expect(result.changed).toEqual([]);
      expect(result.pending).toEqual([
        expect.objectContaining({ url: A, locator: 'css:#one', ...(outcome && { outcome }) }),
      ]);
      expect(await w.statusOf('a')).toBe('ok');
    }
    const last = await w.day();

    expect(last.changed.map((change) => change.node)).toEqual(['a']);
    expect(await w.statusOf('a')).not.toBe('ok');
  });

  test('#83 AC-3: a different counted outcome starts the count again', async () => {
    const w = await watched({ [A]: gone });
    await w.run();
    w.routes[A] = blocked;
    expect((await w.day()).changed).toEqual([]);
    w.routes[A] = gone;
    expect((await w.day()).changed).toEqual([]);
    w.routes[A] = page();
    expect((await w.day()).changed).toEqual([]);
    w.routes[A] = gone;
    expect((await w.day()).changed).toEqual([]);
    expect(summary((await w.day()).changed)).toEqual(['a link_degraded']);
  });

  test('#83 AC-3: the count of a pointer that left the graph is deleted', async () => {
    const w = await watched({ [A]: gone, [B1]: page() });
    await w.run();
    await w.load(graphOf([node('a', B1), node('keep', A_OK)]));
    await w.day();
    await w.load(graphOf([node('a', A), node('keep', A_OK)]));

    expect((await w.day()).changed).toEqual([]);
    expect(summary((await w.day()).changed)).toEqual(['a link_degraded']);
  });

  test.for<[string, Reply, number, string]>([
    ['gone', gone, 2, 'link_degraded'],
    ['moved', moved(`https://${HOST_A}/new/place`), 2, 'link_degraded'],
    ['redirected_to_home', moved(`https://${HOST_A}/`), 2, 'link_degraded'],
    ['zone_missing', maintenance, 3, 'link_degraded'],
    ['unavailable', unavailable, 3, 'link_degraded'],
    ['blocked', blocked, 2, 'unverifiable'],
    ['a new fingerprint', page('Another text.'), 2, 'needs_review'],
  ])('#83 AC-4: %s is observed on every node of the pointer', async ([, reply, needed, status]) => {
    const w = await world(
      graphOf(
        [node('a', A), node('twin', A), node('keep', A_OK), node('dependent', A_OK)],
        [{ from: 'dependent', type: 'needs', to: 'a' }],
      ),
      { routes: { [A]: page(), [A_OK]: page() } },
    );
    await w.run();
    w.routes[A] = reply;
    let result!: WatchResult;
    for (let reading = 1; reading <= needed; reading++) result = await w.day();

    expect(summary(result.changed)).toEqual([`a ${status}`, `twin ${status}`]);
    expect(summary(await w.observed())).toEqual([`a ${status}`, `twin ${status}`]);
    expect(await w.statusOf('a')).toBe(status);
    expect(await w.statusOf('twin')).toBe(status);
    expect(await w.statusOf('dependent')).toBe(status === 'needs_review' ? status : 'ok');
  });

  test.for<[string, string, string]>([
    ['moved', `https://${HOST_A}/new/place`, `https://${HOST_A}/new/place`],
    ['redirected_to_home', `https://${HOST_A}/`, `https://${HOST_A}/`],
    ['moved to an undeclared host', 'https://elsewhere.example/new/place', 'elsewhere.example'],
  ])('#83 AC-4: the observation of a pointer %s carries the target', async ([, to, stored]) => {
    const w = await watched({ [A]: moved(to) });
    await w.run();
    const result = await w.day();

    expect(result.changed.map((change) => change.target)).toEqual([stored]);
    expect((await w.observed()).map((o) => o.target)).toEqual([stored]);
  });

  test('#83 AC-4: a target without a host is left out and the run ends well', async () => {
    const w = await watched({ [A]: moved('mailto:someone@elsewhere.example') });
    await w.run();
    const result = await w.day();

    expect(summary(result.changed)).toEqual(['a link_degraded']);
    expect((await w.observed()).map((o) => o.target)).toEqual([undefined]);
  });

  const visiting = robotsTxt('User-agent: *', 'Visit-time: 1100-1300');

  test('#83 AC-6: not_checked keeps the count of a change', async () => {
    const w = await watched({ [A]: gone, [`https://${HOST_A}/robots.txt`]: visiting });
    await w.run(); // 12:00
    const outside = await w.after(20); // 08:00
    expect([outside.changed, outside.lifted]).toEqual([[], []]);
    expect(await w.statusOf('a')).toBe('ok');

    expect(summary((await w.after(4)).changed)).toEqual(['a link_degraded']);
  });

  test('#83 AC-6: not_checked keeps the count of a recovery', async () => {
    const w = await watched({ [A]: gone, [`https://${HOST_A}/robots.txt`]: visiting });
    await w.run();
    await w.day();
    w.routes[A] = page();
    await w.day(); // 1st good reading
    const outside = await w.after(20);
    expect(outside.lifted).toEqual([]);
    expect(await w.statusOf('a')).toBe('link_degraded');

    expect(summary((await w.after(4)).lifted)).toEqual(['a link_degraded']);
  });
});

describe('host outages', () => {
  // Three pointers on two pages of HOST_B, and a healthy host.
  const hosted = (routes: Record<string, Route> = {}) =>
    world(
      graphOf([
        node('b1', B1),
        node('b1-two', B1, 'css:#two'),
        node('b2', B2),
        node('keep', A_OK),
      ]),
      { routes: { [A_OK]: page(), [B1]: page(), [B2]: page(), ...routes } },
    );
  const down = { [B1]: maintenance, [B2]: unavailable };

  test('#83 AC-5: the third outage degrades the nodes of the host with one notice', async () => {
    const w = await hosted(down);
    for (const result of [await w.run(), await w.day()]) {
      expect(result.outages).toEqual([HOST_B]);
      expect([result.changed, result.notices]).toEqual([[], []]);
    }
    const third = await w.day();
    expect(third.outages).toEqual([HOST_B]);
    expect(third.notices).toEqual([HOST_B]);
    expect(summary(third.changed)).toEqual([
      'b1 link_degraded',
      'b1-two link_degraded',
      'b2 link_degraded',
    ]);
    expect((await w.observed()).map((o) => o.cause)).toEqual(Array(3).fill('host_outage'));
    expect(await w.statusOf('keep')).toBe('ok');

    const fourth = await w.day();
    expect([fourth.changed, fourth.notices]).toEqual([[], []]);
    // No pointer counted a reading on its own.
    expect((await w.observed()).map((o) => o.cause)).toEqual(Array(3).fill('host_outage'));
  });

  test('#83 AC-5: with one pointer of the host answering there is no outage', async () => {
    const w = await hosted({ [B1]: maintenance, [B2]: page() });
    await w.run();
    await w.day();
    const third = await w.day();

    expect([third.outages, third.notices]).toEqual([[], []]);
    expect(summary(third.changed)).toEqual(['b1 link_degraded', 'b1-two link_degraded']);
    expect((await w.observed()).filter((o) => o.cause === 'host_outage')).toEqual([]);
  });

  test('#83 AC-5: with one page checked there is no outage', async () => {
    const w = await world(graphOf([node('b1', B1), node('b1-two', B1, 'css:#two')]), {
      routes: { [B1]: unavailable },
    });
    await w.run();
    await w.day();
    const third = await w.day();

    expect([third.outages, third.notices]).toEqual([[], []]);
    expect(third.changed).toHaveLength(2);
    expect((await w.observed()).filter((o) => o.cause === 'host_outage')).toEqual([]);
  });

  test('#83 AC-5: outages less than 20 h apart count once', async () => {
    const w = await hosted(down);
    await w.run();
    await w.after(1);
    const third = await w.after(1);

    expect([third.changed, third.notices]).toEqual([[], []]);
    expect(await w.observed()).toEqual([]);
  });

  test('#83 AC-5: a run where the host answers breaks the row', async () => {
    const w = await hosted(down);
    await w.run();
    await w.day();
    w.routes[B1] = page();
    w.routes[B2] = page();
    await w.day();
    Object.assign(w.routes, down);
    await w.day();
    const second = await w.day();

    expect([second.changed, second.notices]).toEqual([[], []]);
    expect((await w.day()).notices).toEqual([HOST_B]);
  });

  test('#83 AC-5: a run where nothing of the host is checked does not break the row', async () => {
    const robots = `https://${HOST_B}/robots.txt`;
    const w = await hosted({
      ...down,
      [robots]: robotsTxt('User-agent: *', 'Visit-time: 1100-1300'),
    });
    await w.run(); // 12:00
    await w.after(24);
    const outside = await w.after(20); // 08:00
    expect([outside.outages, outside.notices]).toEqual([[], []]);

    expect((await w.after(4)).notices).toEqual([HOST_B]);
  });

  test('#83 AC-5: a reading in an outage neither adds to a count nor breaks it', async () => {
    const w = await hosted({ [B1]: maintenance });
    await w.run(); // zone_missing, 1st
    await w.day(); // 2nd
    w.routes[B2] = unavailable;
    expect((await w.day()).changed).toEqual([]); // outage
    w.routes[B2] = page();

    expect(summary((await w.day()).changed)).toEqual(['b1 link_degraded', 'b1-two link_degraded']);
  });
});

describe('recovery and baseline', () => {
  test.for<[string, Reply, number]>([
    ['link_degraded', gone, 2],
    ['unverifiable', blocked, 2],
  ])('#83 AC-7: %s is lifted by the second good reading', async ([status, reply, needed]) => {
    const w = await watched({ [A]: reply });
    await w.run();
    for (let reading = 2; reading <= needed; reading++) await w.day();
    expect(await w.statusOf('a')).toBe(status);
    const before = await w.nodeOf('a');
    w.routes[A] = page();

    expect((await w.day()).lifted).toEqual([]);
    expect(await w.statusOf('a')).toBe(status);
    const second = await w.day();

    expect(summary(second.lifted)).toEqual([`a ${status}`]);
    expect(await w.observed()).toEqual([]);
    expect(await w.nodeOf('a')).toEqual({ ...before, status: 'ok' });
  });

  test('#83 AC-7: host_outage is lifted', async () => {
    const w = await world(graphOf([node('b1', B1), node('b2', B2)]), {
      routes: { [B1]: unavailable, [B2]: unavailable },
    });
    await w.run();
    await w.day();
    await w.day();
    w.routes[B1] = page();
    w.routes[B2] = page();
    expect((await w.day()).lifted).toEqual([]);

    expect(summary((await w.day()).lifted)).toEqual(['b1 link_degraded', 'b2 link_degraded']);
    expect(await w.observed()).toEqual([]);
  });

  test('#83 AC-7: a lift is reported when the node keeps needs_review, which only a load clears', async () => {
    const w = await watched();
    await w.run();
    w.routes[A] = gone;
    await w.day();
    await w.day();
    const before = await w.nodeOf('a');
    w.routes[A] = page('Another text.');
    await w.day();
    const second = await w.day();

    expect(summary(second.lifted)).toEqual(['a link_degraded']);
    expect(await w.statusOf('a')).toBe('needs_review');
    for (let i = 0; i < 3; i++) expect((await w.day()).lifted).toEqual([]);
    expect(await w.statusOf('a')).toBe('needs_review');
    const after = await w.nodeOf('a');
    expect(pointerOf(after!)).toEqual(pointerOf(before!));

    await w.load(graphOf([node('a', A, 'css:#one', { last_verified: '2026-03-20' }), node('keep', A_OK)]));
    expect(await w.statusOf('a')).toBe('ok');
  });

  test('#83 AC-7: a link still broken after a load cleared it is observed again', async () => {
    const w = await watched({ [A]: gone });
    await w.run();
    await w.day();
    await w.load(graphOf([node('a', A, 'css:#one', { last_verified: '2026-03-03' }), node('keep', A_OK)]));
    expect(await w.observed()).toEqual([]);

    expect(summary((await w.day()).changed)).toEqual(['a link_degraded']);
  });

  test('#83 AC-8: the first good reading is the baseline', async () => {
    const w = await watched({ [A]: page('v1') });
    for (const result of [await w.run(), await w.day(), await w.day()]) {
      expect([result.changed, result.pending, result.varying]).toEqual([[], [], []]);
    }
    expect(await w.observed()).toEqual([]);
  });

  const twins = (verified: string) =>
    graphOf([node('a', A, 'css:#one', { last_verified: verified }), node('b', A)]);

  test('#83 AC-8: a confirmed node takes a new baseline and its twin keeps its own', async () => {
    const w = await world(twins('2026-01-01'), { routes: { [A]: page('v1') } });
    await w.run();
    w.routes[A] = page('v2');
    await w.day(); // 03-03
    await w.load(twins('2026-03-03'));
    const next = await w.day();

    expect(summary(next.changed)).toEqual(['b needs_review']);
    await w.day();
    expect(await w.statusOf('a')).toBe('ok');
  });

  test('#83 AC-8: a confirmation does not cover a content first read after its day', async () => {
    const w = await world(twins('2026-01-01'), { routes: { [A]: page('v1') } });
    await w.run(); // 03-02
    w.routes[A] = page('v2');
    await w.day(); // 03-03
    await w.load(twins('2026-03-02'));
    const next = await w.day();

    expect(summary(next.changed)).toEqual(['a needs_review', 'b needs_review']);
  });

  test('#83 AC-8: a content that varies on every reading changes no status until it settles', async () => {
    const w = await watched({ [A]: page('v1') });
    await w.run();
    let result!: WatchResult;
    for (const text of ['v2', 'v3', 'v4']) {
      w.routes[A] = page(text);
      result = await w.day();
    }
    expect(result.varying).toEqual([
      expect.objectContaining({ node: 'a', message: 'content varies on every reading' }),
    ]);
    expect(result.changed).toEqual([]);
    expect(await w.statusOf('a')).toBe('ok');

    expect(summary((await w.day()).changed)).toEqual(['a needs_review']);
  });

  const withFallback = (routes: Record<string, Route>) =>
    world(graphOf([node('a', A, 'css:#one', { fallback_url: FALLBACK }), node('keep', A_OK)]), {
      routes: { [A]: page(), [A_OK]: page(), [FALLBACK]: page(), ...routes },
    });

  test('#83 AC-9: a broken fallback is reported and changes no status', async () => {
    const w = await withFallback({ [FALLBACK]: gone });
    const first = await w.run();
    expect(first.fallbacks).toEqual([]);
    expect(pendingUrls(first)).toEqual([FALLBACK]);
    const second = await w.day();

    expect(second.fallbacks).toEqual([{ node: 'a', url: FALLBACK, state: 'broken' }]);
    expect([second.changed, second.no_working_link]).toEqual([[], []]);
    expect(await w.statusOf('a')).toBe('ok');
  });

  test('#83 AC-9: with url and fallback broken the node has no working link', async () => {
    const w = await withFallback({ [A]: gone, [FALLBACK]: gone });
    expect((await w.run()).no_working_link).toEqual([]);

    expect((await w.day()).no_working_link).toEqual(['a']);
  });

  test('#83 AC-9: a blocked fallback is blocked, not broken', async () => {
    const w = await withFallback({ [A]: gone, [FALLBACK]: blocked });
    await w.run();
    const second = await w.day();

    expect(second.fallbacks).toEqual([{ node: 'a', url: FALLBACK, state: 'blocked' }]);
    expect(second.no_working_link).toEqual([]);
  });
});

describe('safety of what is stored', () => {
  test.for(['allowedHosts', 'robots', 'reserve'] as const)(
    '#83 AC-11: a failure of our storage at %s ends the run and counts nothing',
    async (part) => {
      const w = await world(
        graphOf([
          node('gone', A),
          node('keep', A_OK),
          node('slow', A_OK, 'css:#missing'), // three readings
          node('b1', B1),
          node('b2', B2),
        ]),
        { routes: { [A]: gone, [A_OK]: page(), [B1]: unavailable, [B2]: unavailable } },
      );
      await w.run(); // gone and slow: 1st; outage: 1st
      w.storage.fail = part;
      w.advance(24 * 3_600_000);
      await expect(w.run()).rejects.toThrow(`storage down: ${part}`);
      expect(await w.observed()).toEqual([]);
      w.storage.fail = undefined;

      const second = await w.day();
      expect(summary(second.changed)).toEqual(['gone link_degraded']);
      expect(second.notices).toEqual([]);
      const third = await w.day();
      expect(third.notices).toEqual([HOST_B]);
      expect(summary(third.changed)).toEqual([
        'b1 link_degraded',
        'b2 link_degraded',
        'slow link_degraded',
      ]);
    },
  );

  test('#83 AC-12: each change of content is a cause of its own', async () => {
    await changesAndConfirmations();
  });

  test.each([
    ['checked', 'another url'],
    ['beforeRecord', 'another url'],
    ['checked', 'removed'],
    ['beforeRecord', 'removed'],
  ] as const)('#83 AC-13: a load at %s, node %s', async (moment, change) => {
    await loadDuringRun(undefined, moment, change);
  });
});

describe('the seed graph', () => {
  const GRAPH = new URL('../../../graph/', import.meta.url);
  const BOE_API = 'https://www.boe.es/datosabiertos/api/legislacion-consolidada/id';
  const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

  // Every page of the seed with the zones that its pointers name.
  function answers(nodes: ModelNode[]): Record<string, Reply> {
    const zones = new Map<string, Set<string>>();
    const routes: Record<string, Reply> = {};
    const zonesOf = (url: string) => {
      const key = new URL(url).href;
      let found = zones.get(key);
      if (!found) zones.set(key, (found = new Set()));
      return found;
    };
    for (const { url, locator, fallback_url } of nodes) {
      if (typeof fallback_url === 'string') zonesOf(fallback_url);
      if (typeof url !== 'string' || typeof locator !== 'string') continue;
      if (locator.startsWith('boe:')) {
        const law = new URL(url).searchParams.get('id');
        routes[`${BOE_API}/${law}/texto/bloque/${locator.slice(4)}`] = {
          headers: { 'content-type': 'application/xml' },
          body: '<response><data><bloque><version fecha_vigencia="20000101"><p>Text.</p></version></bloque></data></response>',
        };
      } else if (locator.startsWith('heading:')) {
        zonesOf(url).add(`<h2>${escape(locator.slice(8))}</h2><p>Text.</p>`);
      } else if (locator.startsWith('css:#')) {
        zonesOf(url).add(`<div id="${locator.slice(5)}">Text.</div>`);
      } else {
        const [tag, name] = locator.slice(4).split('.');
        zonesOf(url).add(`<${tag} class="${name ?? ''}">Text.</${tag}>`);
      }
    }
    for (const [url, found] of zones) {
      routes[url] = {
        headers: { 'content-type': 'text/html; charset=utf-8' },
        body: `<html><body><main><p>Page.</p>${[...found].join('')}</main></body></html>`,
      };
    }
    return routes;
  }

  test('#83 AC-14: the seed is checked whole, and only an outage of a host degrades it', async () => {
    const loaded = await loadGraph(fileURLToPath(GRAPH));
    const vocabulary = parseVocabulary(readFileSync(new URL('vocabulary.yaml', GRAPH), 'utf8'));
    if (!loaded.ok || !vocabulary.ok) throw new Error('graph/ does not load');
    const { nodes } = loaded.model;
    const routes = answers(nodes);
    const w = await world(
      { ...loaded.model, graph_version: vocabulary.registry.graph_version },
      {
        routes: { ...routes },
        directions: Object.fromEntries(
          vocabulary.registry.relation_types.map((r) => [r.name, r.propagation]),
        ),
      },
    );
    const pointed = nodes.filter((n) => typeof n.url === 'string' && typeof n.locator === 'string');
    const distinct = (values: string[]) => [...new Set(values)].sort();
    const pointers = distinct(pointed.map((n) => `${n.url} ${n.locator}`));
    const fallbacks = distinct(
      nodes.flatMap((n) => (typeof n.fallback_url === 'string' ? [n.fallback_url] : [])),
    );

    for (const hours of [0, 24]) {
      const result = await w.after(hours);
      expect(distinct(w.calls.pointers.map((p) => `${p.url} ${p.locator}`))).toEqual(pointers);
      expect(distinct(w.calls.links)).toEqual(fallbacks);
      expect([result.changed, result.pending, result.outages]).toEqual([[], [], []]);
    }
    expect(await w.observed()).toEqual([]);

    const host = 'portal.seg-social.gob.es';
    const onHost = (url: string) => new URL(url).hostname === host;
    expect(Object.keys(routes).filter(onHost).length).toBeGreaterThan(1);
    for (const url of Object.keys(routes).filter(onHost)) w.routes[url] = unavailable;
    const results = [await w.day(), await w.day(), await w.day()];

    const expected = pointed.filter((n) => onHost(n.url as string)).map((n) => n.id).sort();
    expect(results.flatMap((r) => r.notices)).toEqual([host]);
    expect((await w.observed()).map((o) => o.node).sort()).toEqual(expected);
    expect(summary(results[2]!.changed)).toEqual(expected.map((id) => `${id} link_degraded`));
  });
});
