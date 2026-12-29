// The BOE watch (`watch boe`, #86) on the in-memory adapters, with fake time and a fake transport
// under the real fetcher. No database.
//
// Contract these tests expect, besides what the Specification of #86 names:
// - `app/watch-boe.ts`: `createWatchBoe({ changes, graph, store, observations, notices, notifier,
//   manualChecks, clock })` returns one call per run, `({ date? , summary? })`, resolving to
//   `{ text, failed }`. `{}` is the daily run.
// - `adapters/sources/boe-changes.ts`: `createBoeChanges({ fetchSource })` is the port over the
//   fetcher, and `parseSummary(xml)` gives what `summary` takes.
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { ModelEdge, ModelNode } from '@ventanilla/graph-schema';
import { describe, expect, test } from 'vitest';
import { createMemoryGraph } from '../src/adapters/memory/graph.ts';
import { createMemoryNoticeStore } from '../src/adapters/memory/notice-store.ts';
import { createMemoryObservations } from '../src/adapters/memory/observations.ts';
import { createMemoryWatchStore } from '../src/adapters/memory/watch-store.ts';
import { createFetcher } from '../src/adapters/sources/fetch-source.ts';
import { runCli } from '../src/cli.ts';
import { loadConfig } from '../src/config.ts';
import type { Summary } from '../src/ports/notifier.ts';
import type { ObservationsPort } from '../src/ports/observations.ts';
import { setup, type Reply, type Route } from './fetcher-fakes.ts';
import { graphOf, node } from './watch-world.ts';

const API = 'https://www.boe.es/datosabiertos/api';
const L1 = 'BOE-A-2000-1';
const L2 = 'BOE-A-2000-2';
// Amending norms.
const X = 'BOE-A-2026-100';
const Y = 'BOE-A-2026-200';
const NOW = '2026-07-30T10:00:00.000Z';

const sumUrl = (day: string) => `${API}/boe/sumario/${day}`;
const lawUrl = (law: string) => `${API}/legislacion-consolidada/id/${law}`;
const analysisUrl = (law: string) => `${lawUrl(law)}/analisis`;
const metadataUrl = (law: string) => `${lawUrl(law)}/metadatos`;
const blockUrl = (law: string, anchor: string) => `${lawUrl(law)}/texto/bloque/${anchor}`;

const xml = (data: string): Reply => ({
  headers: { 'content-type': 'application/xml' },
  body: `<?xml version="1.0" encoding="utf-8"?>\n<response><status><code>200</code><text>ok</text></status><data>${data}</data></response>`,
});

const summaryXml = (day: string, ids: string[], title = 'An invented item'): Reply =>
  xml(
    `<sumario><metadatos><publicacion>BOE</publicacion><fecha_publicacion>${day}</fecha_publicacion></metadatos>` +
      `<diario numero="1"><seccion codigo="1" nombre="I"><departamento nombre="D"><epigrafe nombre="E">` +
      ids.map((id) => `<item><identificador>${id}</identificador><titulo>${title}</titulo></item>`).join('') +
      `</epigrafe></departamento></seccion></diario></sumario>`,
  );

const analysisXml = (refs: string[], relacion = 'SE MODIFICA', texto = 'the art. 1'): Reply =>
  xml(
    `<analisis><referencias><posteriores>${refs
      .map(
        (id) =>
          `<posterior><id_norma>${id}</id_norma><relacion codigo="270">${relacion}</relacion><texto>${texto}</texto></posterior>`,
      )
      .join('')}</posteriores></referencias></analisis>`,
  );

const metadataXml = (law: string, flags: { repealed?: string; annulled?: boolean; repeal?: boolean } = {}): Reply =>
  xml(
    `<metadatos><identificador>${law}</identificador><titulo>An invented law</titulo>` +
      `<estatus_derogacion>${flags.repeal || flags.repealed ? 'S' : 'N'}</estatus_derogacion>` +
      (flags.repealed ? `<fecha_derogacion>${flags.repealed}</fecha_derogacion>` : '') +
      `<estatus_anulacion>${flags.annulled ? 'S' : 'N'}</estatus_anulacion></metadatos>`,
  );

// `fecha_vigencia` is left out when `from` is undefined.
type Version = [norm: string, from?: string];
const blockXml = (anchor: string, versions: Version[]): Reply =>
  xml(
    `<bloque id="${anchor}" tipo="precepto">${versions
      .map(
        ([norm, from]) =>
          `<version id_norma="${norm}" fecha_publicacion="20260730"${from === undefined ? '' : ` fecha_vigencia="${from}"`}><p>Invented text.</p></version>`,
      )
      .join('')}</bloque>`,
  );

// The version every block starts with: the one of its own law.
const original = (law: string): Version => [law, '20000101'];

const linked = (id: string, law: string, anchor: string, extra: Record<string, string> = {}): ModelNode =>
  node(id, `https://www.boe.es/buscar/act.php?id=${law}`, `boe:${anchor}`, extra);
// The node of the law itself, with no block.
const norm = (id: string, law: string): ModelNode =>
  node(id, `https://www.boe.es/buscar/act.php?id=${law}`, 'css:h3');
const procedure = (id: string): ModelNode => ({
  id,
  type: 'Invented',
  title: `Title of ${id}`,
  status: 'ok',
  last_verified: '2026-01-01',
});
const needs = (from: string, to: string): ModelEdge => ({ from, type: 'needs', to });

const DIRECTIONS = { needs: 'target_to_source' } as const;

interface Job {
  (request: { date?: string; summary?: unknown }): Promise<{ text: string; failed: boolean }>;
}

// Every law of the graph answers with no later reference and in force, until a test says otherwise.
async function world(nodes: ModelNode[], edges: ModelEdge[] = [], start = NOW) {
  const { createWatchBoe } = await import('../src/app/watch-boe.ts');
  const { createBoeChanges, parseSummary } = await import('../src/adapters/sources/boe-changes.ts');

  const routes: Record<string, Route> = {};
  for (const { url } of nodes) {
    const law = typeof url === 'string' ? new URL(url).searchParams.get('id') : null;
    if (!law) continue;
    routes[analysisUrl(law)] = analysisXml([]);
    routes[metadataUrl(law)] = metadataXml(law);
  }
  const fakes = setup(routes, { start });
  const memory = createMemoryGraph();
  const observations = createMemoryObservations(memory);
  const store = createMemoryWatchStore(memory);
  const notices = createMemoryNoticeStore(memory);
  const load = (next: ModelNode[], links = edges) => memory.loadGraph(graphOf(next, links), DIRECTIONS);
  await load(nodes);

  const control: { fail?: Error; beforeRecord?: () => Promise<void> } = {};
  const sent: Summary[] = [];
  const port: ObservationsPort = {
    list: () => observations.list(),
    lift: (lifted) => observations.lift(lifted),
    record: async (observation) => {
      const hook = control.beforeRecord;
      control.beforeRecord = undefined;
      await hook?.();
      return observations.record(observation);
    },
  };
  const job = createWatchBoe({
    changes: createBoeChanges({
      fetchSource: createFetcher({
        transport: fakes.transport,
        clock: fakes.clock,
        hosts: fakes.hosts,
        allowedHosts: async () => new Set(['www.boe.es']),
        config: loadConfig({}),
      }),
    }),
    graph: memory,
    store,
    observations: port,
    notices,
    notifier: {
      notify: async (summary: Summary) => {
        if (control.fail) throw control.fail;
        sent.push(structuredClone(summary));
      },
    },
    manualChecks: async () => [],
    clock: fakes.clock,
  }) as unknown as Job;

  const requests = () => fakes.pages().map((request) => request.url);
  return {
    routes,
    control,
    sent,
    load,
    requests,
    // The days of the summaries asked for so far.
    days: () => requests().flatMap((url) => /\/sumario\/(\d+)$/.exec(url)?.[1] ?? []),
    blocks: () => requests().filter((url) => url.includes('/bloque/')),
    run: (request: { date?: string; summary?: unknown } = {}) => fakes.run(job(request)),
    parse: (reply: Reply) => parseSummary(reply.body as string) as unknown,
    observed: async () =>
      (await observations.list())
        .map(({ node: id, cause, reason, effective_date }) => ({ node: id, cause, reason, effective_date }))
        .sort((a, b) => `${a.node} ${a.cause}`.localeCompare(`${b.node} ${b.cause}`)),
    observedNodes: async () => (await observations.list()).map(({ node: id }) => id).sort(),
    statusOf: async (id: string) => (await memory.statusOf(id))?.effective,
  };
}

// L1 amended by X in article a1, published today; article a2 of the same law did not change.
async function amended(versions: Version[] = [[X, '20260801']], extra: Record<string, string> = {}) {
  const w = await world(
    [linked('art-1', L1, 'a1', extra), linked('art-2', L1, 'a2', extra), norm('law-1', L1), procedure('task'), procedure('goal')],
    [needs('task', 'art-1'), needs('goal', 'task')],
  );
  w.routes[sumUrl('20260730')] = summaryXml('20260730', [X]);
  w.routes[analysisUrl(L1)] = analysisXml([X]);
  w.routes[blockUrl(L1, 'a1')] = blockXml('a1', [original(L1), ...versions]);
  w.routes[blockUrl(L1, 'a2')] = blockXml('a2', [original(L1)]);
  return w;
}

const daysFrom = (first: string, count: number): string[] =>
  Array.from({ length: count }, (_, i) =>
    new Date(Date.parse(`${first}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10).replaceAll('-', ''),
  );

describe('what watch boe reads', () => {
  test('#86 AC-1: the daily run asks for the last 15 days, today included', async () => {
    const w = await world([linked('art-1', L1, 'a1')]);
    expect(await w.run()).toMatchObject({ failed: false });
    expect(w.days().sort()).toEqual(daysFrom('2026-07-16', 15));
  });

  test('#86 AC-1: the days are those of Madrid near midnight', async () => {
    const w = await world([linked('art-1', L1, 'a1')], [], '2026-07-30T22:30:00.000Z');
    await w.run();
    expect(w.days().sort()).toEqual(daysFrom('2026-07-17', 15));
  });

  test('#86 AC-1: with a date only that day is asked for', async () => {
    const w = await world([linked('art-1', L1, 'a1')]);
    await w.run({ date: '2026-07-28' });
    expect(w.days()).toEqual(['20260728']);
  });

  test('#86 AC-1: with a summary of a file no summary is asked for', async () => {
    const w = await amended();
    delete w.routes[sumUrl('20260730')];
    expect(await w.run({ summary: w.parse(summaryXml('20260730', [X])) })).toMatchObject({ failed: false });
    expect(w.days()).toEqual([]);
    expect(await w.observedNodes()).toEqual(['art-1']);
  });

  test('#86 AC-1: a day that answers 404 is not an error', async () => {
    const w = await amended();
    expect(await w.run()).toMatchObject({ failed: false });
    expect(await w.observedNodes()).toEqual(['art-1']);
  });

  test('#86 AC-1: a date with no summary ends well and says so', async () => {
    const w = await world([linked('art-1', L1, 'a1')]);
    const result = await w.run({ date: '2026-07-26' });
    expect(result.failed).toBe(false);
    expect(result.text).toMatch(/summar/i);
  });
});

describe('which nodes are affected', () => {
  test('#86 AC-2: the node whose block has a version of a matched reference', async () => {
    const w = await amended();
    await w.run();
    expect(await w.observedNodes()).toEqual(['art-1']);
    expect(await w.statusOf('art-2')).toBe('ok');
    expect(await w.statusOf('law-1')).toBe('ok');
  });

  test('#86 AC-2: with no later reference in the summaries no block is asked for', async () => {
    const w = await amended();
    w.routes[analysisUrl(L1)] = analysisXml([Y]);
    await w.run();
    expect(w.requests()).toContain(analysisUrl(L1));
    expect(w.blocks()).toEqual([]);
    expect(await w.observed()).toEqual([]);
  });

  test('#86 AC-2: titles, relacion and texto do not change the result', async () => {
    const plain = await amended();
    await plain.run();
    const worded = await amended();
    worded.routes[sumUrl('20260730')] = summaryXml('20260730', [X], `Se deroga ${L1} y ${Y}`);
    worded.routes[analysisUrl(L1)] = analysisXml([X], 'SE DEROGA', `the whole law, by ${Y}`);
    await worded.run();
    expect(await worded.observed()).toEqual(await plain.observed());
    expect((await worded.observed()).map(({ node: id, cause }) => [id, cause])).toEqual([['art-1', X]]);
  });

  test('#86 AC-2: each law and each block is asked for once, also when nodes share them', async () => {
    const w = await world([linked('first', L1, 'a1'), linked('second', L1, 'a1'), linked('third', L1, 'a2')]);
    w.routes[sumUrl('20260729')] = summaryXml('20260729', [X]);
    w.routes[sumUrl('20260730')] = summaryXml('20260730', [X]);
    w.routes[analysisUrl(L1)] = analysisXml([X]);
    w.routes[blockUrl(L1, 'a1')] = blockXml('a1', [original(L1), [X, '20260801']]);
    w.routes[blockUrl(L1, 'a2')] = blockXml('a2', [original(L1)]);
    await w.run();
    expect(await w.observedNodes()).toEqual(['first', 'second']);
    expect(w.requests().filter((url) => url.startsWith(lawUrl(L1))).sort()).toEqual(
      [analysisUrl(L1), metadataUrl(L1), blockUrl(L1, 'a1'), blockUrl(L1, 'a2')].sort(),
    );
  });

  test('#86 AC-2: a law that is itself in the summaries does not mark its first versions', async () => {
    const w = await amended();
    w.routes[sumUrl('20260729')] = summaryXml('20260729', [L1]);
    await w.run();
    expect(await w.observedNodes()).toEqual(['art-1']);
  });

  test('#86 AC-2: a law in the summaries with no later reference has no block asked for', async () => {
    const w = await amended();
    w.routes[sumUrl('20260730')] = summaryXml('20260730', [L1]);
    await w.run();
    expect(w.requests()).toContain(analysisUrl(L1));
    expect(w.blocks()).toEqual([]);
    expect(await w.observed()).toEqual([]);
  });
});

describe('what changes', () => {
  test.each([
    ['past', '20260701', '2026-07-01'],
    ['future', '20270101', '2027-01-01'],
  ])('#86 AC-3: a %s date is the effective date, and dependents need review', async (_, from, effective) => {
    const w = await amended([[X, from]]);
    await w.run();
    expect(await w.observed()).toEqual([{ node: 'art-1', cause: X, reason: X, effective_date: effective }]);
    for (const id of ['art-1', 'task', 'goal']) expect(await w.statusOf(id)).toBe('needs_review');
    expect(w.sent).toHaveLength(1);
    expect(w.sent[0]!.run.job).toBe('boe');
    expect(w.sent[0]!.changes).toMatchObject([{ node: 'art-1', cause: X, effective_date: effective }]);
  });

  test.each([
    ['missing', undefined],
    ['short', '2026081'],
    ['no calendar day', '20260230'],
  ])('#86 AC-3: a %s fecha_vigencia leaves no effective date', async (_, from) => {
    const w = await amended([[X, from]]);
    await w.run();
    expect(await w.observed()).toEqual([{ node: 'art-1', cause: X, reason: X, effective_date: undefined }]);
    expect(await w.statusOf('goal')).toBe('needs_review');
  });

  test('#86 AC-3: of several versions of one publication the earliest usable date is kept', async () => {
    const w = await amended([[X, '20260901'], [X, '20260801'], [X, ''], [X, '20261001']]);
    await w.run();
    expect(await w.observed()).toEqual([{ node: 'art-1', cause: X, reason: X, effective_date: '2026-08-01' }]);
  });

  test('#86 AC-4: a change in an article that is not linked is only told', async () => {
    const w = await amended([]);
    const result = await w.run();
    expect(result.failed).toBe(false);
    expect(result.text).toContain(L1);
    expect(await w.observed()).toEqual([]);
    expect(await w.statusOf('task')).toBe('ok');
    expect(w.sent).toEqual([]);
  });

  test.each([
    ['repealed', { repealed: '20260601' }, 'law_repealed', '2026-06-01'],
    ['repealed with no date', { repeal: true }, 'law_repealed', undefined],
    ['annulled', { annulled: true }, 'law_annulled', undefined],
  ])('#86 AC-4: a %s law marks all its nodes', async (_, flags, cause, effective) => {
    const w = await world([linked('art-1', L1, 'a1'), norm('law-1', L1), linked('other', L2, 'a1')]);
    w.routes[metadataUrl(L1)] = metadataXml(L1, flags);
    await w.run();
    expect(await w.observed()).toEqual([
      { node: 'art-1', cause, reason: cause, effective_date: effective },
      { node: 'law-1', cause, reason: cause, effective_date: effective },
    ]);
    expect(await w.statusOf('other')).toBe('ok');
  });

  test('#86 AC-4: a law both repealed and annulled gives both causes', async () => {
    const w = await world([linked('art-1', L1, 'a1')]);
    w.routes[metadataUrl(L1)] = metadataXml(L1, { repeal: true, annulled: true });
    await w.run();
    expect((await w.observed()).map(({ cause }) => cause)).toEqual(['law_annulled', 'law_repealed']);
  });
});

describe('repeated runs', () => {
  test.each([
    ['daily run', {}],
    ['run of a date', { date: '2026-07-30' }],
  ])('#86 AC-8: a repeated %s sends no second notice', async (_, request) => {
    const w = await amended();
    await w.run(request);
    await w.run(request);
    expect(w.sent).toHaveLength(1);
  });

  test('#86 AC-8: the daily run skips a change published before last_verified', async () => {
    const w = await amended([[X, '20260801']], { last_verified: '2026-07-31' });
    await w.run();
    expect(await w.observed()).toEqual([]);
    expect(w.sent).toEqual([]);
  });

  test.each([
    ['the same day', '2026-07-30'],
    ['no last_verified', undefined],
  ])('#86 AC-8: the daily run does not skip with %s', async (_, verified) => {
    const w = await amended([[X, '20260801']], { last_verified: verified as string });
    await w.run();
    expect(await w.observedNodes()).toEqual(['art-1']);
  });

  test('#86 AC-8: --date and --summary skip no change', async () => {
    for (const option of ['date', 'summary']) {
      const w = await amended([[X, '20260801']], { last_verified: '2026-07-31' });
      await w.run(
        option === 'date' ? { date: '2026-07-30' } : { summary: w.parse(summaryXml('20260730', [X])) },
      );
      expect(await w.observedNodes(), option).toEqual(['art-1']);
    }
  });

  test('#86 AC-8: only the daily run skips a repeal dated before last_verified', async () => {
    const repealed = async () => {
      const w = await world([linked('art-1', L1, 'a1', { last_verified: '2026-07-01' })]);
      w.routes[metadataUrl(L1)] = metadataXml(L1, { repealed: '20260601' });
      return w;
    };
    const daily = await repealed();
    await daily.run();
    expect(await daily.observed()).toEqual([]);
    const byDate = await repealed();
    await byDate.run({ date: '2026-07-30' });
    expect(await byDate.observedNodes()).toEqual(['art-1']);
    const byFile = await repealed();
    await byFile.run({ summary: byFile.parse(summaryXml('20260730', [])) });
    expect(await byFile.observedNodes()).toEqual(['art-1']);
  });
});

describe('what cannot be read', () => {
  const outage: Reply = {
    headers: { 'content-type': 'text/html' },
    body: '<html><body><p>Down for maintenance.</p></body></html>',
  };

  test.each([
    ['500', { status: 500 } as Reply],
    ['an outage page', outage],
  ])('#86 AC-11: a summary that answers %s is told and the rest goes on', async (_, reply) => {
    const w = await amended();
    w.routes[sumUrl('20260727')] = reply;
    const result = await w.run();
    expect(result.failed).toBe(false);
    expect(result.text).toMatch(/2026-?07-?27/);
    expect(await w.observedNodes()).toEqual(['art-1']);
  });

  test.each([
    ['analysis that answers 500', analysisUrl(L2), { status: 500 } as Reply],
    ['analysis with no analisis', analysisUrl(L2), xml('')],
    ['metadata with no metadatos', metadataUrl(L2), outage],
  ])('#86 AC-11: a law with an %s is told and the rest goes on', async (_, url, reply) => {
    const w = await world([linked('art-1', L1, 'a1'), linked('other', L2, 'a1')]);
    w.routes[sumUrl('20260730')] = summaryXml('20260730', [X]);
    w.routes[analysisUrl(L1)] = analysisXml([X]);
    w.routes[blockUrl(L1, 'a1')] = blockXml('a1', [original(L1), [X, '20260801']]);
    w.routes[url] = reply;
    const result = await w.run();
    expect(result.failed).toBe(false);
    expect(result.text).toContain(L2);
    expect(await w.observedNodes()).toEqual(['art-1']);
  });

  test.each([
    ['answers 500', { status: 500 } as Reply],
    ['has no version', xml('<bloque id="a2"></bloque>')],
  ])('#86 AC-11: a block that %s is told and the rest goes on', async (_, reply) => {
    const w = await amended();
    w.routes[blockUrl(L1, 'a2')] = reply;
    const result = await w.run();
    expect(result.failed).toBe(false);
    expect(result.text).toContain(L1);
    expect(result.text).toMatch(/\ba2\b/);
    expect(await w.observedNodes()).toEqual(['art-1']);
  });

  test.each([
    ['500', { status: 500 } as Reply],
    ['an outage page', outage],
  ])('#86 AC-11: a date whose summary answers %s fails', async (_, reply) => {
    const w = await world([linked('art-1', L1, 'a1')]);
    w.routes[sumUrl('20260730')] = reply;
    const result = await w.run({ date: '2026-07-30' });
    expect(result.failed).toBe(true);
    expect(result.text).toMatch(/2026-?07-?30/);
  });

  test('#86 AC-11: a daily run that fails to read summaries and gets none fails', async () => {
    const w = await world([linked('art-1', L1, 'a1')]);
    w.routes[sumUrl('20260729')] = { status: 500 };
    expect((await w.run()).failed).toBe(true);
  });

  test('#86 AC-11: a run that read its summaries but no law ends well and names each law', async () => {
    const w = await world([linked('art-1', L1, 'a1'), linked('other', L2, 'a1')]);
    w.routes[sumUrl('20260730')] = summaryXml('20260730', [X]);
    w.routes[analysisUrl(L1)] = { status: 500 };
    w.routes[analysisUrl(L2)] = { status: 500 };
    const result = await w.run();
    expect(result.failed).toBe(false);
    expect(result.text).toContain(L1);
    expect(result.text).toContain(L2);
  });
});

describe('the notice', () => {
  test('#86 AC-12: a failed notice does not fail the run, and the next run sends it', async () => {
    const w = await amended();
    w.control.fail = new Error('the notifier is down');
    expect((await w.run()).failed).toBe(false);
    expect(w.sent).toEqual([]);
    w.control.fail = undefined;
    await w.run();
    expect(w.sent).toHaveLength(1);
    expect(w.sent[0]!.changes).toMatchObject([{ node: 'art-1', cause: X }]);
  });
});

describe('a graph load during the run, and a second amendment', () => {
  test('#86 AC-13: a removed node keeps no observation', async () => {
    const w = await amended();
    // The edge to the removed node goes with it.
    w.control.beforeRecord = () =>
      w.load(
        [linked('art-2', L1, 'a2'), norm('law-1', L1), procedure('task'), procedure('goal')],
        [needs('goal', 'task')],
      );
    expect(await w.run()).toMatchObject({ failed: false });
    expect(await w.observed()).toEqual([]);
  });

  test('#86 AC-13: a node with a changed pointer keeps no observation of the old one', async () => {
    const w = await amended();
    w.control.beforeRecord = () =>
      w.load([linked('art-1', L1, 'a7'), linked('art-2', L1, 'a2'), norm('law-1', L1), procedure('task'), procedure('goal')]);
    expect(await w.run()).toMatchObject({ failed: false });
    expect(await w.observed()).toEqual([]);
    expect(await w.statusOf('task')).toBe('ok');
  });

  test('#86 AC-13: a second amendment is another cause with its own notice', async () => {
    const w = await amended();
    await w.run();
    w.routes[sumUrl('20260730')] = summaryXml('20260730', [X, Y]);
    w.routes[analysisUrl(L1)] = analysisXml([X, Y]);
    w.routes[blockUrl(L1, 'a1')] = blockXml('a1', [original(L1), [X, '20260801'], [Y, '20260901']]);
    await w.run();
    expect((await w.observed()).map(({ cause }) => cause)).toEqual([X, Y]);
    expect(w.sent).toHaveLength(2);
    expect(w.sent[1]!.changes.map(({ cause }) => cause)).toEqual([Y]);
  });
});

// The command with a database that must not be reached and a transport that must not be used.
async function refused(argv: string[], env: Record<string, string> = {}) {
  const reached = { database: 0, requests: 0 };
  const result = await runCli(argv, {
    env,
    clock: { now: () => new Date(NOW), sleep: async () => {} },
    transport: async () => {
      reached.requests += 1;
      throw new Error('no request expected');
    },
    connect: async () => {
      reached.database += 1;
      throw new Error('no database expected');
    },
  });
  expect(reached).toEqual({ database: 0, requests: 0 });
  expect(result.exitCode).toBe(1);
  expect(result.stderr).toMatch(/^[^\n]+\n$/);
  return result;
}

const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/boe/${name}`, import.meta.url));

describe('refusals of the command', () => {
  test.each([
    ['a missing file', fixture('no-such-summary.xml')],
    ['a file that is not XML', fileURLToPath(new URL('../package.json', import.meta.url))],
    ['another XML', fixture('BOE-A-1996-4447_a32.xml')],
  ])('#86 AC-9: %s is refused with its name', async (_, file) => {
    const { stderr } = await refused(['watch', 'boe', '--summary', file]);
    expect(stderr).toContain(file);
  });

  test.each([
    ['--date and --summary', ['--date', '2026-07-30', '--summary', 'summary.xml']],
    ['a date that does not exist', ['--date', '2026-02-30']],
    ['a date with another form', ['--date', '30-07-2026']],
    ['a short date', ['--date', '2026-7-3']],
    ['an unknown option', ['--nope']],
  ])('#86 AC-10: %s is refused', async (_, options) => {
    const { stderr } = await refused(['watch', 'boe', ...options]);
    expect(stderr).toMatch(/watch boe|--date|--summary/);
  });

  test('#86 AC-10: the usage text lists watch boe', async () => {
    expect((await refused(['nonsense'])).stderr).toContain('watch boe');
  });

  test('#86 AC-12: a report directory inside the clone is refused', async () => {
    const inside = fileURLToPath(new URL('./reports', import.meta.url));
    const { stderr } = await refused(['watch', 'boe'], { WATCH_REPORT_DIR: inside });
    expect(stderr).toContain('WATCH_REPORT_DIR');
  });
});

describe('the time of the daily run', () => {
  test('#87 AC-9: a malformed WATCH_DAILY_AT is refused', async () => {
    const result = await refused(['watch', 'boe'], { WATCH_DAILY_AT: '25:00' });
    expect(result).toMatchObject({ exitCode: 1, stdout: '', connections: 0 });
    expect(result.stderr).toMatch(/^[^\n]*WATCH_DAILY_AT[^\n]*\n$/);
  });
});

describe('the recorded answers', () => {
  const read = (name: string) => readFile(fixture(name), 'utf8');

  test('#86 AC-5: the summary of 2026-07-30 and the answers of the law are recorded', async () => {
    expect(await readdir(fixture(''))).toEqual(
      expect.arrayContaining([
        'sumario-20260730.xml',
        'BOE-A-1996-4447_analisis.xml',
        'BOE-A-1996-4447_metadatos.xml',
      ]),
    );
    const summary = await read('sumario-20260730.xml');
    expect(summary).toContain('<fecha_publicacion>20260730</fecha_publicacion>');
    expect(summary).toContain('<identificador>BOE-A-2026-16557</identificador>');
    expect(await read('BOE-A-1996-4447_analisis.xml')).toContain('<id_norma>BOE-A-2026-16557</id_norma>');
    expect(await read('BOE-A-1996-4447_metadatos.xml')).toContain('<estatus_derogacion>N</estatus_derogacion>');
  });

  test('#86 AC-5: the README of the fixtures names the recordings and the invented answers', async () => {
    const readme = await read('README.md');
    for (const name of ['sumario-20260730.xml', 'BOE-A-1996-4447_analisis.xml', 'BOE-A-1996-4447_metadatos.xml']) {
      expect(readme).toContain(name);
    }
    expect(readme).toMatch(/invented/i);
  });
});
