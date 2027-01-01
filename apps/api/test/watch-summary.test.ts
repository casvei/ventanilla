import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGraph, parseVocabulary } from '@ventanilla/graph-schema';
import { describe, expect, test } from 'vitest';
import { nodesOf, plain, summaryWorld, titled, type Summary } from './summary-world.ts';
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
  node,
  page,
  unavailable,
  type WatchResult,
} from './watch-world.ts';

const FALLBACK = `https://${HOST_B}/fallback`;
const ROOT = new URL('../../../', import.meta.url);

const needs = (from: string, to: string) => ({ from, type: 'needs', to });
// `proc` needs `a`; `keep` keeps the host of `a` out of an outage.
const basic = () => graphOf([node('a', A), node('keep', A_OK), plain('proc')], [needs('proc', 'a')]);
const broken = () => summaryWorld(basic(), { routes: { [A]: gone, [A_OK]: page() } });
const down = new Error('the notice is down');

// A world where `a` was found broken by the second run.
async function found(fail?: Error) {
  const w = await broken();
  await w.cycle();
  w.control.fail = fail;
  const delivery = await w.cycleAfterDay();
  return { w, delivery };
}

// The link of `a` answers again, seen twice: the second run lifts.
async function recover(w: Awaited<ReturnType<typeof broken>>) {
  w.routes[A] = page();
  await w.cycleAfterDay();
  return w.cycleAfterDay();
}

async function breakAgain(w: Awaited<ReturnType<typeof broken>>) {
  w.routes[A] = gone;
  await w.cycleAfterDay();
  return w.cycleAfterDay();
}

const told = (summaries: Summary[]) =>
  summaries.map((s) => ({ changes: nodesOf(s.changes), lifted: nodesOf(s.lifted) }));

const CHANGE = { changes: ['a'], lifted: [] };
const LIFT = { changes: [], lifted: ['a'] };

describe('the content of the summary', () => {
  test('#84 AC-1: the run, the changes, the lifts, the readings, the outages, the checks and the counts', async () => {
    const BACK = `https://${HOST_A}/back`;
    const WAIT = `https://${HOST_A}/wait`;
    const WALL = `https://${HOST_A}/wall`;
    const C = 'third.example';
    const C1 = `https://${C}/1`;
    const C2 = `https://${C}/2`;
    const FALLBACK_GONE = `https://${HOST_B}/fallback-gone`;
    const FALLBACK_WALL = `https://${HOST_B}/fallback-wall`;
    const graph = graphOf(
      [
        node('broken', A, 'css:#one', { fallback_url: FALLBACK }),
        plain('proc'),
        node('keep', A_OK, 'css:#one', { fallback_url: FALLBACK_WALL }),
        node('back', BACK),
        node('wait', WAIT, 'css:#one', { fallback_url: FALLBACK_GONE }),
        node('walled', WALL),
        node('down1', C1),
        node('down2', C2),
      ],
      [needs('proc', 'broken')],
    );
    const w = await summaryWorld(graph, {
      routes: {
        ...Object.fromEntries([A, A_OK, WAIT, WALL, C1, C2, FALLBACK].map((url) => [url, page()])),
        [BACK]: gone,
        [FALLBACK_GONE]: gone,
        [FALLBACK_WALL]: blocked,
      },
    });
    w.control.manual = [{ node: 'proc', reason: 'The reader cannot see the fee.' }];
    await w.cycle();
    await w.cycleAfterDay(); // `back` is told as broken
    w.routes[BACK] = page();
    w.routes[A] = gone;
    w.routes[WALL] = blocked;
    await w.cycleAfterDay();
    w.routes[WAIT] = gone;
    w.routes[C1] = unavailable;
    w.routes[C2] = unavailable;
    w.advance(24 * 3_600_000);
    const started_at = w.clock.now();
    const watch = await w.run();
    w.advance(60_000);
    const { summary, sent } = await w.send(watch, { started_at });

    expect(sent).toBe(true);
    expect(w.sent.at(-1)).toEqual(summary);
    expect(summary.run).toEqual({ job: 'link', started_at, ended_at: w.clock.now() });
    const changes = [...summary.changes].sort((x, y) => x.node.localeCompare(y.node));
    expect(changes).toEqual([
      {
        ...titled('broken'),
        pointer: { url: A, locator: 'css:#one' },
        status_before: 'ok',
        status_after: 'link_degraded',
        cause: 'gone',
        fallback: FALLBACK,
        affected: [titled('proc')],
      },
      {
        ...titled('walled'),
        pointer: { url: WALL, locator: 'css:#one' },
        status_before: 'ok',
        status_after: 'unverifiable',
        cause: 'blocked',
        affected: [],
      },
    ]);
    expect(summary.lifted).toMatchObject([
      {
        ...titled('back'),
        pointer: { url: BACK, locator: 'css:#one' },
        status: 'link_degraded',
        cause: 'gone',
      },
    ]);
    expect(summary.pending).toEqual(
      expect.arrayContaining([{ url: WAIT, locator: 'css:#one', outcome: 'gone' }]),
    );
    expect(summary.outages).toEqual([C]);
    expect(summary.manual).toMatchObject({
      unverifiable: [{ node: 'walled' }],
      blocked_fallbacks: [{ node: 'keep', url: FALLBACK_WALL }],
      listed: [{ node: 'proc', reason: 'The reader cannot see the fee.' }],
    });
    expect(summary.broken_fallbacks).toMatchObject([{ node: 'wait', url: FALLBACK_GONE }]);
    expect(summary.counts).toEqual({ changes: 2, lifted: 1, untouched: 5 });
  });

  test('#84 AC-1: an amended article carries its date and leaves no dependent untouched', async () => {
    const graph = graphOf(
      [node('article', A), node('dependent', B1), node('other', B2)],
      [needs('dependent', 'article')],
    );
    const w = await summaryWorld(graph);
    await w.observe('article', 'needs_review', 'BOE-A-2026-1', { effective_date: '2027-01-01' });

    const { summary } = await w.send();

    expect(summary.changes).toMatchObject([
      {
        node: 'article',
        effective_date: '2027-01-01',
        status_before: 'ok',
        status_after: 'needs_review',
      },
    ]);
    expect(summary.counts).toEqual({ changes: 1, lifted: 0, untouched: 1 });
  });

  test('#84 AC-1: the status before leaves out what another change of the summary gives', async () => {
    const graph = graphOf([node('article', A), node('dependent', B1)], [needs('dependent', 'article')]);
    const w = await summaryWorld(graph);
    await w.observe('article', 'needs_review', 'BOE-A-2026-1');
    await w.observe('dependent', 'link_degraded', 'gone');

    const { summary } = await w.send();

    expect(summary.changes.find((c) => c.node === 'dependent')).toMatchObject({
      status_before: 'ok',
      status_after: 'needs_review',
    });
  });

  test('#84 AC-1: a status that was already more severe is the same before and after', async () => {
    const w = await summaryWorld(graphOf([{ ...node('a', A), status: 'needs_review' }]));
    await w.observe('a', 'link_degraded', 'gone');

    expect((await w.send()).summary.changes).toMatchObject([
      { status_before: 'needs_review', status_after: 'needs_review', cause: 'gone' },
    ]);
  });

  test.each(['broken', 'on a host in an outage'])(
    '#84 AC-1: a fallback that is %s is not given as working',
    async (state) => {
      const graph = graphOf([
        node('a', A, 'css:#one', { fallback_url: FALLBACK }),
        node('keep', A_OK),
        node('b1', B1),
        node('b2', B2),
      ]);
      const w = await summaryWorld(graph, {
        routes: {
          [A]: gone,
          [A_OK]: page(),
          [B1]: page(),
          [B2]: page(),
          [FALLBACK]: state === 'broken' ? gone : page(),
        },
      });
      await w.cycle();
      if (state !== 'broken') {
        w.routes[B1] = unavailable;
        w.routes[B2] = unavailable;
      }
      const { summary } = await w.cycleAfterDay();

      expect(nodesOf(summary.changes)).toEqual(['a']);
      expect(summary.changes[0]!.fallback).toBeUndefined();
    },
  );

  test('#84 AC-1: the rest of the watch result reaches the summary', async () => {
    const w = await summaryWorld(basic());
    await w.observe('a', 'link_degraded', 'gone');
    const varying = [
      { node: 'keep', pointer: { url: A_OK, locator: 'css:#one' }, message: 'varies' },
    ];
    const watch: WatchResult = {
      changed: [],
      lifted: [],
      pending: [],
      outages: [],
      notices: [],
      fallbacks: [{ node: 'a', url: FALLBACK, state: 'broken' }],
      no_working_link: ['a'],
      varying,
    };

    const { summary } = await w.send(watch);

    expect(summary.broken_fallbacks).toMatchObject([{ node: 'a', url: FALLBACK }]);
    expect(summary.no_working_link).toEqual(['a']);
    expect(summary.varying).toEqual(varying);
  });

  test.each([
    ['needs_review', 1],
    ['link_degraded', 4],
    ['unverifiable', 4],
  ] as const)(
    '#84 AC-2: a change to %s affects the last nodes that dependentsOf reaches',
    async (status, untouched) => {
      // step <- middle <- top, and step <- side.
      const graph = graphOf(
        [node('step', A), plain('middle'), plain('top'), plain('side'), node('lone', A_OK)],
        [needs('middle', 'step'), needs('top', 'middle'), needs('side', 'step')],
      );
      const w = await summaryWorld(graph);
      await w.observe('step', status, 'code');

      const { summary } = await w.send();

      expect(nodesOf(summary.changes)).toEqual(['step']);
      expect(nodesOf(summary.changes[0]!.affected)).toEqual(['side', 'top']);
      expect(summary.changes[0]!.affected).toEqual(
        expect.arrayContaining([titled('side'), titled('top')]),
      );
      expect(summary.counts.untouched).toBe(untouched);
      const own = status === 'needs_review' ? status : 'ok';
      expect([await w.statusOf('middle'), await w.statusOf('top')]).toEqual([own, own]);
    },
  );

  test('#84 AC-6: the three groups of the manual check list', async () => {
    const graph = graphOf([node('a', A, 'css:#one', { fallback_url: FALLBACK }), plain('fee')]);
    const w = await summaryWorld(graph, { routes: { [A]: blocked, [FALLBACK]: blocked } });
    w.control.manual = [{ node: 'fee', reason: 'Not on the page.' }];
    await w.cycle();

    const { summary } = await w.cycleAfterDay();

    expect(summary.manual).toMatchObject({
      unverifiable: [{ node: 'a' }],
      blocked_fallbacks: [{ node: 'a', url: FALLBACK }],
      listed: [{ node: 'fee', reason: 'Not on the page.' }],
    });
  });

  test('#84 AC-6: the manual checks file starts with the two DGT fees', async () => {
    const { readManualChecks } = await import('../src/adapters/notifier/manual-checks.ts');
    const entries = await readManualChecks(
      fileURLToPath(new URL('docs/sources/manual-checks.yaml', ROOT)),
    );

    expect(entries.slice(0, 2).map((entry) => entry.node)).toEqual(['dgt-fee-4-1', 'dgt-fee-1-5']);
    expect(entries.every((entry) => entry.reason.trim() !== '')).toBe(true);
  });

  test('#84 AC-6: an entry that names no node is an error, and nothing is sent or stored', async () => {
    const w = await summaryWorld(basic());
    await w.observe('a', 'link_degraded', 'gone');
    w.control.manual = [{ node: 'ghost-node', reason: 'Gone.' }];

    await expect(w.send()).rejects.toThrow('ghost-node');
    expect(w.sent).toEqual([]);

    w.control.manual = [];
    expect((await w.send()).sent).toBe(true);
    expect(told(w.sent)).toEqual([CHANGE]);
  });

  test('#84 AC-6: the entries are checked also when there is nothing to send', async () => {
    const w = await summaryWorld(basic());
    w.control.manual = [{ node: 'ghost-node', reason: 'Gone.' }];

    await expect(w.send()).rejects.toThrow('ghost-node');
  });
});

describe('one notice per change', () => {
  test('#84 AC-4: with no change nothing is notified, written or printed', async () => {
    const { createNotifier } = await import('../src/adapters/notifier/notifier.ts');
    const dir = mkdtempSync(join(tmpdir(), 'ventanilla-summary-'));
    try {
      const printed: string[] = [];
      const notifier = await createNotifier({
        reportDir: dir,
        write: (text: string) => void printed.push(text),
      });
      // A pending reading, a blocked fallback and a manual check do not cause a summary.
      const graph = graphOf([
        node('a', A, 'css:#one', { fallback_url: FALLBACK }),
        node('keep', A_OK),
      ]);
      const w = await summaryWorld(graph, {
        notifier,
        routes: { [A]: page(), [A_OK]: page(), [FALLBACK]: blocked },
      });
      w.control.manual = [{ node: 'keep', reason: 'Look.' }];
      await w.cycle();
      await w.cycleAfterDay();
      w.routes[A] = gone;
      const last = await w.cycleAfterDay();

      expect(last.watch.pending.length).toBeGreaterThan(0);
      expect([last.sent, last.error, last.summary.changes, last.summary.lifted]).toEqual([
        false,
        undefined,
        [],
        [],
      ]);
      expect(w.sent).toEqual([]);
      expect(printed).toEqual([]);
      expect(readdirSync(dir)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('#84 AC-5: a sent change is not repeated', async () => {
    const { w, delivery } = await found();

    expect(delivery.sent).toBe(true);
    expect((await w.cycleAfterDay()).sent).toBe(false);
    expect((await w.send(undefined, { job: 'other' })).sent).toBe(false);
    expect(told(w.sent)).toEqual([CHANGE]);
  });

  test('#84 AC-5: a failed notice does not fail the run and the next run sends it', async () => {
    const { w, delivery } = await found(down);

    expect([delivery.sent, delivery.error]).toEqual([false, down]);
    expect(nodesOf(delivery.summary.changes)).toEqual(['a']);
    w.control.fail = undefined;
    const next = await w.cycleAfterDay();
    expect([next.watch.changed, next.sent]).toEqual([[], true]);
    expect((await w.cycleAfterDay()).sent).toBe(false);
    expect(told(w.sent)).toEqual([CHANGE]);
  });

  test('#84 AC-5: either job sends what is pending, without a watch result', async () => {
    const { w } = await found(down);
    w.control.fail = undefined;

    const { sent, summary } = await w.send(undefined, { job: 'other' });

    expect([sent, summary.run.job, nodesOf(summary.changes)]).toEqual([true, 'other', ['a']]);
  });

  test('#84 AC-5: a lift is told once, and the same link breaking again is told again', async () => {
    const { w } = await found();
    await recover(w);
    expect((await w.cycleAfterDay()).sent).toBe(false);
    await breakAgain(w);

    expect(told(w.sent)).toEqual([CHANGE, LIFT, CHANGE]);
  });

  test('#84 AC-5: a lift whose notice failed is sent by the next run, also after the same graph is loaded', async () => {
    const { w } = await found();
    w.control.fail = down;
    expect((await recover(w)).sent).toBe(false);
    await w.load(basic());
    w.control.fail = undefined;

    expect((await w.cycleAfterDay()).summary.lifted).toMatchObject([
      { node: 'a', pointer: { url: A }, status: 'link_degraded', cause: 'gone' },
    ]);
    expect((await w.cycleAfterDay()).sent).toBe(false);
  });

  test('#84 AC-5: a change lifted before any notice about it is not reported', async () => {
    const { w } = await found(down);
    await recover(w);
    w.control.fail = undefined;

    expect((await w.cycleAfterDay()).sent).toBe(false);
    expect(w.sent).toEqual([]);
  });

  test('#84 AC-5: a waiting lift and the new break are both sent, and the new key stays', async () => {
    const { w } = await found();
    w.control.fail = down;
    await recover(w);
    await breakAgain(w);
    w.control.fail = undefined;

    await w.cycleAfterDay();
    expect((await w.cycleAfterDay()).sent).toBe(false);

    expect(told(w.sent)).toEqual([CHANGE, { changes: ['a'], lifted: ['a'] }]);
  });

  test('#84 AC-5: the same cause observed after a confirmation is a new change', async () => {
    const { w } = await found();
    await w.load(
      graphOf(
        [node('a', A, 'css:#one', { last_verified: '2026-03-03' }), node('keep', A_OK), plain('proc')],
        [needs('proc', 'a')],
      ),
    );
    await w.cycleAfterDay();

    expect(told(w.sent)).toEqual([CHANGE, CHANGE]);
  });

  test('#84 AC-5: the same cause observed after another pointer is a new change', async () => {
    const { w } = await found();
    w.routes[B1] = gone;
    await w.load(graphOf([node('a', B1), node('keep', A_OK), plain('proc')], [needs('proc', 'a')]));
    await w.watchOnly();
    await w.cycleAfterDay();

    expect(told(w.sent)).toEqual([CHANGE, CHANGE]);
  });

  test('#84 AC-5: keys that cannot be stored end the run, and the notice is repeated', async () => {
    const w = await broken();
    await w.cycle();
    w.control.failStoreAfterNotify = true;
    await expect(w.cycleAfterDay()).rejects.toThrow('the keys are down');
    w.control.failStoreAfterNotify = false;

    expect((await w.cycleAfterDay()).sent).toBe(true);
    expect(told(w.sent)).toEqual([CHANGE, CHANGE]);
  });
});

describe('the seed graph', () => {
  test('#84 AC-8: a broken Cl@ve registration names the two procedures and the DGT fees', async () => {
    const GRAPH = new URL('graph/', ROOT);
    const loaded = await loadGraph(fileURLToPath(GRAPH));
    const vocabulary = parseVocabulary(readFileSync(new URL('vocabulary.yaml', GRAPH), 'utf8'));
    if (!loaded.ok || !vocabulary.ok) throw new Error('graph/ does not load');
    const { nodes } = loaded.model;
    const w = await summaryWorld(
      { ...loaded.model, graph_version: vocabulary.registry.graph_version },
      {
        directions: Object.fromEntries(
          vocabulary.registry.relation_types.map((r) => [r.name, r.propagation]),
        ),
      },
    );
    const { readManualChecks } = await import('../src/adapters/notifier/manual-checks.ts');
    w.control.manual = await readManualChecks(
      fileURLToPath(new URL('docs/sources/manual-checks.yaml', ROOT)),
    );
    // Recorded on this node alone: `clave-registration` has the same pointer, so a broken page
    // would change both.
    await w.observe('register-in-clave', 'link_degraded', 'zone_missing');

    const { summary } = await w.send();

    const titleOf = (id: string) => ({ node: id, title: nodes.find((n) => n.id === id)!.title });
    expect(nodesOf(summary.changes)).toEqual(['register-in-clave']);
    expect([...summary.changes[0]!.affected].sort((a, b) => a.node.localeCompare(b.node))).toEqual([
      titleOf('self-employed-registration'),
      titleOf('used-car-transfer'),
    ]);
    expect(summary.manual.listed.map((entry) => entry.node)).toEqual(
      expect.arrayContaining(['dgt-fee-4-1', 'dgt-fee-1-5']),
    );
    expect(summary.counts.untouched).toBe(nodes.length - 1);
  });
});
