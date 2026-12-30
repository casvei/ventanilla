import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PGlite } from '@electric-sql/pglite';
import { loadGraph, parseVocabulary } from '@ventanilla/graph-schema';
import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { pgliteDb, type Db } from '../src/adapters/postgres/db.ts';
import { createPostgresGraph } from '../src/adapters/postgres/graph.ts';
import { migrate } from '../src/adapters/postgres/migrate.ts';
import { createPostgresObservations } from '../src/adapters/postgres/observations.ts';
import { createPostgresWatchStore } from '../src/adapters/postgres/watch-store.ts';
import { dependentsOf } from '../src/app/propagation.ts';
import { runCli } from '../src/cli.ts';
import { setup, type Route } from './fetcher-fakes.ts';
import { emptySchema, PGLITE_TIMEOUT_MS, startPglite } from './pglite.ts';
import { noticesAcrossRuns } from './summary-scenarios.ts';
import { changesAndConfirmations, loadDuringRun, longSequence } from './watch-scenarios.ts';

let pglite: PGlite;
let db: Db;

beforeAll(async () => {
  pglite = await startPglite();
}, PGLITE_TIMEOUT_MS);

afterAll(async () => {
  if (pglite && !pglite.closed) await pglite.close();
});

beforeEach(async () => {
  await emptySchema(pglite);
  db = pgliteDb(pglite);
  await migrate(db);
});

describe('the watch of links on PostgreSQL', () => {
  test('#83 AC-12: each change of content is a cause of its own', async () => {
    await changesAndConfirmations(db);
  });

  test.each([
    ['checked', 'another url'],
    ['beforeRecord', 'another url'],
    ['checked', 'removed'],
    ['beforeRecord', 'removed'],
  ] as const)('#83 AC-13: a load at %s, node %s', async (moment, change) => {
    await loadDuringRun(db, moment, change);
  });

  test('#83 AC-15: runs over one database give the results of the runs in memory', async () => {
    const inDatabase = await longSequence(db);
    const inMemory = await longSequence();
    expect(inDatabase.results).toEqual(inMemory.results);
    expect(inDatabase.observed).toEqual(inMemory.observed);
  });

  test('#83 AC-15: db:audit prints OK and the tables hold no text of the pages', async () => {
    const { world } = await longSequence(db);
    const { rows: tables } = await db.query<{ name: string }>(
      `select table_name as name from information_schema.tables
        where table_schema = current_schema()`,
    );
    for (const { name } of tables) {
      const { rows } = await db.query<{ row: string }>(
        `select to_jsonb(t)::text as row from "${name}" t`,
      );
      expect(rows.filter(({ row }) => /First text|Second text|for maintenance/.test(row))).toEqual(
        [],
      );
    }
    const result = await runCli(['db:audit'], {
      env: {},
      clock: world.clock,
      transport: world.transport,
      connect: async () => ({ db, close: async () => {} }),
    });
    expect(result).toMatchObject({ exitCode: 0, stderr: '' });
    expect(result.stdout.trim().split('\n').at(-1)).toBe('OK');
  });
});

describe('the notices of the watch on PostgreSQL', () => {
  test('#84 AC-9: a sent notice is not repeated and a failed one is sent, as in memory', async () => {
    const inDatabase = await noticesAcrossRuns(db);
    const inMemory = await noticesAcrossRuns();
    expect(inDatabase.sent).toEqual(inMemory.sent);
  });

  test('#84 AC-9: db:audit prints OK over the stored keys and lifts', async () => {
    const { world } = await noticesAcrossRuns(db);
    const result = await runCli(['db:audit'], {
      env: {},
      clock: world.clock,
      transport: world.transport,
      connect: async () => ({ db, close: async () => {} }),
    });
    expect(result).toMatchObject({ exitCode: 0, stderr: '' });
    expect(result.stdout.trim().split('\n').at(-1)).toBe('OK');
  });
});

// `watch links` over the seed: the pages of the simulated server through a fake transport, fake time,
// and no jump of the time while a query is in flight.
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const BASE = 'http://127.0.0.1:8080';
const HOUR = 3_600_000;
// After every `last_verified` of the seed.
const FIRST = Date.parse('2027-01-10T12:00:00.000Z');
// The time of the day `n` of a case: more than the life of a saved robots.txt apart.
const day = (n: number): string => new Date(FIRST + n * 48 * HOUR).toISOString();
const OUTCOMES = [
  'ok',
  'gone',
  'moved',
  'redirected_to_home',
  'blocked',
  'unavailable',
  'zone_missing',
  'not_checked',
];

// `db`, and whether a query or a transaction of it is in flight.
function tracked(target: Db) {
  let inFlight = 0;
  const track = async <T>(work: () => Promise<T>): Promise<T> => {
    inFlight += 1;
    try {
      return await work();
    } finally {
      inFlight -= 1;
    }
  };
  const counted: Db = {
    query: <T>(sql: string, params?: unknown[]) => track(() => target.query<T>(sql, params)),
    exec: (sql) => track(() => target.exec(sql)),
    transaction: (run) => track(() => target.transaction(run)),
    // Each statement of the session counts, not the session: the time moves while a job runs.
    session: (run) =>
      target.session((query) =>
        run(<T>(sql: string, params?: unknown[]) => track(() => query<T>(sql, params))),
      ),
  };
  return { db: counted, busy: () => inFlight > 0 };
}

async function seed() {
  const loaded = await loadGraph(join(ROOT, 'graph'));
  const vocabulary = parseVocabulary(readFileSync(join(ROOT, 'graph/vocabulary.yaml'), 'utf8'));
  if (!loaded.ok || !vocabulary.ok) throw new Error('the seed is not valid');
  const nodes = loaded.model.nodes as unknown as {
    id: string;
    url?: string;
    locator?: string;
    fallback_url?: string;
  }[];
  const links = new Set([
    ...nodes.flatMap(({ url, locator }) => (url && locator ? [`${url} ${locator}`] : [])),
    ...nodes.flatMap(({ fallback_url }) => (fallback_url ? [fallback_url] : [])),
  ]);
  const directions = Object.fromEntries(
    vocabulary.registry.relation_types.map((r) => [r.name, r.propagation]),
  );
  return { nodes, edges: loaded.model.edges, directions, links: links.size };
}

// The count of each outcome in an output, written as `<outcome> <n>` or `<outcome>: <n>`.
const countsIn = (text: string): Record<string, number> =>
  Object.fromEntries(
    OUTCOMES.flatMap((outcome) => {
      const found = new RegExp(`\\b${outcome}\\b[:= ]+(\\d+)`).exec(text);
      return found && Number(found[1]) > 0 ? [[outcome, Number(found[1])]] : [];
    }),
  );

// The nodes the summary tells as changed, with the status it gives them.
const changesIn = (text: string): Record<string, string> =>
  Object.fromEntries(
    text
      .split('\n\n')
      .flatMap((block) => {
        const node = /^Changed: (\S+) /m.exec(block)?.[1];
        const status = /^ {2}Status: \S+ -> (\S+) /m.exec(block)?.[1];
        return node && status ? [[node, status]] : [];
      }),
  );

// The seed loaded in the database of the case, and the command over it.
async function command() {
  const { answer } = await import('./simulated-server.ts');
  const scenarios: Record<string, string> = {};
  const under: { base?: string } = {};
  const routes = new Proxy({} as Record<string, Route>, {
    get: (_, url: string) => () => {
      const official = under.base ? `https://${url.slice(under.base.length + 1)}` : url;
      const { hostname, pathname, search } = new URL(official);
      return answer(hostname, `${pathname}${search}`, scenarios);
    },
  });
  const counted = tracked(db);
  const fakes = setup(routes, { start: day(0), busy: counted.busy });
  const deps = {
    clock: fakes.clock,
    transport: fakes.transport,
    connect: async () => ({ db: counted.db, close: async () => {} }),
  };
  const run = (argv: string[], env: Record<string, string> = {}) =>
    fakes.run(runCli(argv, { ...deps, env }));
  const loaded = await run(['graph', 'load']);
  expect(loaded).toMatchObject({ exitCode: 0, stderr: '' });
  const graph = await seed();
  return {
    ...graph,
    scenarios,
    deps,
    fakes,
    run,
    // A run on the day `n`, against the loopback base.
    on: (n: number, env: Record<string, string> = {}) => {
      under.base = BASE;
      return run(['watch', 'links', '--against', BASE, '--as-of', day(n)], env);
    },
    // The effective status of every node.
    statuses: async (): Promise<Record<string, string>> => {
      const port = createPostgresGraph(db);
      const found: Record<string, string> = {};
      for (const { id } of graph.nodes) found[id] = (await port.statusOf(id))!.effective;
      return found;
    },
  };
}

// The files of a report directory, or none when it was never made.
const filesIn = (dir: string): Promise<string[]> => readdir(dir).catch(() => []);

describe('watch links on PostgreSQL', () => {
  let tmp: string;

  beforeEach(async () => {
    tmp = await mkdtemp(join(tmpdir(), 'ventanilla-watch-'));
  });

  afterEach(async () => {
    await rm(tmp, { recursive: true, force: true });
  });

  test('#85 AC-1: the job runs on the database and prints the counts, and the summary when there is something new', async () => {
    const world = await command();
    const env = { WATCH_REPORT_DIR: join(tmp, 'reports') };
    // Without --against, the requests keep their official URL.
    const next = async () => {
      world.fakes.advance(48 * HOUR);
      return world.run(['watch', 'links'], env);
    };

    const first = await next();
    expect(first).toMatchObject({ exitCode: 0, stderr: '' });
    expect(countsIn(first.stdout)).toEqual({ ok: world.links });
    expect(first.stdout).not.toContain('Watch run');
    expect(await filesIn(env.WATCH_REPORT_DIR)).toEqual([]);
    expect((await createPostgresWatchStore(db).read()).links).toHaveLength(world.links);
    expect(world.fakes.urls().filter((url) => !url.startsWith('https://'))).toEqual([]);

    world.scenarios['vat-quarterly-return'] = '404';
    await next();
    const third = await next();
    expect(third).toMatchObject({ exitCode: 0, stderr: '' });
    expect(third.stdout).toContain('Watch run "link", ');
    expect(third.stdout).toContain('Changed: vat-quarterly-return');
    expect(countsIn(third.stdout)).toEqual({ ok: world.links - 1, gone: 1 });
    expect((await filesIn(env.WATCH_REPORT_DIR)).filter((name) => name.includes('-link-'))).toHaveLength(2);
  });

  test('#85 AC-1: a manual check of a node that the graph does not have ends with exit code 1', async () => {
    const world = await command();
    await createPostgresGraph(db).loadGraph(
      { graph_version: '1.0.0', nodes: [], edges: [], variables: [] },
      world.directions,
    );
    const result = await world.on(0);
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toMatch(/^[^\n]*unknown node[^\n]*\n$/);
  });

  test('#85 AC-3: --as-of is the time of the run, in the output and in the database', async () => {
    const world = await command();
    const within = (time: Date | string, n: number) => {
      const past = new Date(time).getTime() - Date.parse(day(n));
      expect(past).toBeGreaterThanOrEqual(0);
      expect(past).toBeLessThan(HOUR);
    };

    expect(await world.on(0)).toMatchObject({ exitCode: 0, stderr: '' });
    for (const link of (await createPostgresWatchStore(db).read()).links) within(link.counted_at, 0);
    world.scenarios['vat-quarterly-return'] = '404';
    await world.on(1);
    const result = await world.on(2);

    const [, started, ended] = /Watch run "link", (\S+) to (\S+)/.exec(result.stdout) ?? [];
    within(started ?? '', 2);
    within(ended ?? '', 2);
    const observed = await createPostgresObservations(db).list();
    expect(observed.map(({ node }) => node)).toEqual(['vat-quarterly-return']);
    within(observed[0]!.observed_at, 2);
  });

  test.each([
    { label: 'a 404', name: '404', node: 'vat-quarterly-return', status: 'link_degraded', cause: 'gone' },
    { label: 'a redirect to home', name: 'home', node: 'income-tax-instalment', status: 'link_degraded', cause: 'redirected_to_home' },
    { label: 'changed content', name: 'changed', node: 'obtain-digital-certificate', status: 'needs_review', cause: 'new_content_' },
    { label: 'a Disallow', name: 'disallow', node: 'modelo-036', status: 'unverifiable', cause: 'blocked' },
    { label: 'no change', name: undefined, node: 'vat-quarterly-return', status: 'ok', cause: '' },
  ])('#85 AC-5: $label on $node gives $status', async ({ name, node, status, cause }) => {
    const world = await command();
    expect(await world.on(0)).toMatchObject({ exitCode: 0, stderr: '' });
    const before = await world.statuses();
    expect(before[node]).toBe('ok');

    if (name) world.scenarios[node] = name;
    await world.on(1);
    const result = await world.on(2);
    expect(result).toMatchObject({ exitCode: 0, stderr: '' });

    const expected = { ...before, [node]: status };
    if (status === 'needs_review') {
      const dependents = dependentsOf(world.edges, world.directions, [node]).get(node)!;
      expect(dependents.size).toBeGreaterThan(0);
      for (const id of dependents) expected[id] = 'needs_review';
    }
    const after = await world.statuses();
    expect(after).toEqual(expected);
    expect(changesIn(result.stdout)).toEqual(name ? { [node]: after[node] } : {});
    if (name) expect(result.stdout).toContain(`-> ${status} (${cause}`);
    else expect(countsIn(result.stdout)).toEqual({ ok: world.links });
    if (status === 'unverifiable') {
      expect(result.stdout).toMatch(new RegExp(`Manual check, unverifiable:\\n(- .*\\n)*- ${node}\\n`));
    }

    const urls = world.fakes.urls();
    expect(urls.filter((url) => !url.startsWith(`${BASE}/`))).toEqual([]);
    expect(urls.some((url) => url.endsWith('/robots.txt'))).toBe(true);
  });

  test('#85 AC-6: a first broken reading changes no status and is pending, with the counts', async () => {
    const world = await command();
    await world.on(0);
    const before = await world.statuses();
    world.scenarios['vat-quarterly-return'] = '404';
    const { url, locator } = world.nodes.find(({ id }) => id === 'vat-quarterly-return')!;
    const pending = `Pending readings:\n- ${url} ${locator} -> gone`;

    const result = await world.on(1);
    expect(result).toMatchObject({ exitCode: 0, stderr: '' });
    expect(result.stdout).toContain(pending);
    expect(result.stdout).not.toContain('Watch run');
    expect(countsIn(result.stdout)).toEqual({ ok: world.links - 1, gone: 1 });
    expect(await world.statuses()).toEqual(before);
    expect(await createPostgresObservations(db).list()).toEqual([]);

    // Less than 20 hours later the reading does not count, and the output still shows it.
    const soon = new Date(Date.parse(day(1)) + HOUR).toISOString();
    const again = await world.run(['watch', 'links', '--against', BASE, '--as-of', soon]);
    expect(again.stdout).toContain(pending);
    expect(countsIn(again.stdout)).toEqual({ ok: world.links - 1, gone: 1 });
    expect(await world.statuses()).toEqual(before);
  });

  test('#85 AC-8: a failed notice keeps exit code 0, and the next run sends it', async () => {
    const world = await command();
    // A file where the directory should be: the notice cannot be written.
    const file = join(tmp, 'taken');
    await writeFile(file, '');
    await world.on(0);
    world.scenarios['vat-quarterly-return'] = '404';
    await world.on(1);

    const failed = await world.on(2, { WATCH_REPORT_DIR: file });
    expect(failed.exitCode).toBe(0);
    expect(countsIn(failed.stdout)).toEqual({ ok: world.links - 1, gone: 1 });
    expect(failed.stderr).toMatch(/^[^\n]+\n$/);
    expect(failed.stderr).toMatch(/not sent/i);
    expect(failed.stderr).toMatch(/next run/i);

    const reports = join(tmp, 'reports');
    const next = await world.on(3, { WATCH_REPORT_DIR: reports });
    expect(next).toMatchObject({ exitCode: 0, stderr: '' });
    expect(next.stdout).toContain('Changed: vat-quarterly-return');
    expect(await filesIn(reports)).toHaveLength(2);
  });
});

// `watch boe` over the seed, with the recorded answers of the law that the summary of 2026-07-30
// amends and invented ones for the others.
const API = 'https://www.boe.es/datosabiertos/api';
const LAW = 'BOE-A-1996-4447';
const AMENDMENT = 'BOE-A-2026-16557';
const CHANGED = 'rd-84-1996-art-32';
const DEPENDENT = 'self-employed-registration';
const SUMMARY = join(ROOT, 'apps/api/test/fixtures/boe/sumario-20260730.xml');
const recorded = (name: string) =>
  readFileSync(join(ROOT, 'apps/api/test/fixtures/boe', name), 'utf8');
const invented = (data: string) => `<response><data>${data}</data></response>`;

async function boeCommand(start = '2027-01-10T12:00:00.000Z') {
  const { nodes } = await seed();
  const answers = new Map<string, string>();
  for (const { url } of nodes) {
    if (!url?.startsWith('https://www.boe.es/')) continue;
    const law = new URL(url).searchParams.get('id')!;
    const base = `${API}/legislacion-consolidada/id/${law}`;
    answers.set(`${base}/analisis`, invented('<analisis><referencias><posteriores/></referencias></analisis>'));
    answers.set(
      `${base}/metadatos`,
      invented('<metadatos><estatus_derogacion>N</estatus_derogacion><estatus_anulacion>N</estatus_anulacion></metadatos>'),
    );
  }
  const base = `${API}/legislacion-consolidada/id/${LAW}`;
  const real = () => {
    answers.set(`${base}/analisis`, recorded(`${LAW}_analisis.xml`));
    answers.set(`${base}/metadatos`, recorded(`${LAW}_metadatos.xml`));
    answers.set(`${base}/texto/bloque/a32`, recorded(`${LAW}_a32.xml`));
    answers.set(
      `${base}/texto/bloque/a46`,
      invented(`<bloque id="a46"><version id_norma="${LAW}" fecha_publicacion="19960227" fecha_vigencia="19960301"><p>Invented.</p></version></bloque>`),
    );
  };

  // The deadline of a request (10 s by default) never comes; a shorter wait passes at once.
  let now = Date.parse(start);
  const clock = {
    now: () => new Date(now),
    sleep: (ms: number, signal?: AbortSignal) =>
      new Promise<void>((resolve, reject) => {
        if (ms >= 10_000) {
          signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
          return;
        }
        now += ms;
        resolve();
      }),
  };
  const run = (argv: string[], env: Record<string, string> = {}) =>
    runCli(argv, {
      env,
      clock,
      transport: async (url) => {
        const body = answers.get(url);
        return {
          status: body === undefined ? 404 : 200,
          headers: new Headers(),
          body: (async function* () {
            yield new TextEncoder().encode(body ?? '');
          })(),
        };
      },
      connect: async () => ({ db, close: async () => {} }),
    });
  expect(await run(['graph', 'load'])).toMatchObject({ exitCode: 0, stderr: '' });
  real();

  const graph = createPostgresGraph(db);
  return {
    nodes,
    answers,
    run,
    statusOf: async (id: string) => (await graph.statusOf(id))!,
    // The nodes with a cause of the amendment, and the node each cause comes from.
    amendedNodes: async (): Promise<[string, string][]> => {
      const found: [string, string][] = [];
      for (const { id } of nodes) {
        for (const cause of (await graph.statusOf(id))!.causes) {
          if (cause.reason === AMENDMENT) found.push([id, cause.origin]);
        }
      }
      return found.sort();
    },
  };
}

describe('watch boe on PostgreSQL', () => {
  let tmp: string;

  beforeEach(async () => {
    tmp = await mkdtemp(join(tmpdir(), 'ventanilla-boe-'));
  });

  afterEach(async () => {
    await rm(tmp, { recursive: true, force: true });
  });

  test('#86 AC-6: the summary of 2026-07-30 marks article 32 and the registration that depends on it', async () => {
    const world = await boeCommand();
    const result = await world.run(['watch', 'boe', '--summary', SUMMARY]);
    expect(result).toMatchObject({ exitCode: 0, stderr: '' });

    expect(await world.amendedNodes()).toEqual([
      [CHANGED, CHANGED],
      [DEPENDENT, CHANGED],
    ]);
    expect((await createPostgresObservations(db).list()).map(({ node }) => node)).toEqual([CHANGED]);
    expect((await world.statusOf(CHANGED)).effective).toBe('needs_review');
    expect((await world.statusOf('rd-84-1996-art-46')).effective).toBe('ok');

    expect(result.stdout).toContain(`Changed: ${CHANGED} (`);
    expect(result.stdout).toMatch(new RegExp(`Affected procedures:\\n(  - .*\\n)*  - ${DEPENDENT} \\(`));
    expect(result.stdout).toContain('Effective date: 2026-08-01');
    expect(result.stdout).toContain('Untouched nodes: 83.');
  });

  test('#86 AC-7: before the change is in force its effective date is stored and returned', async () => {
    const world = await boeCommand('2026-07-30T10:00:00.000Z');
    expect(await world.run(['watch', 'boe', '--summary', SUMMARY])).toMatchObject({ exitCode: 0, stderr: '' });
    const [observed] = await createPostgresObservations(db).list();
    expect(observed).toMatchObject({ node: CHANGED, cause: AMENDMENT, effective_date: '2026-08-01' });
    for (const id of [CHANGED, DEPENDENT]) {
      const causes = (await world.statusOf(id)).causes.filter(({ reason }) => reason === AMENDMENT);
      expect(causes.map(({ effective_date }) => effective_date)).toEqual(['2026-08-01']);
    }
  });

  test('#86 AC-8: the same command twice sends one notice', async () => {
    const world = await boeCommand();
    const env = { WATCH_REPORT_DIR: join(tmp, 'reports') };
    const argv = ['watch', 'boe', '--summary', SUMMARY];
    expect(await world.run(argv, env)).toMatchObject({ exitCode: 0, stderr: '' });
    const second = await world.run(argv, env);
    expect(second).toMatchObject({ exitCode: 0, stderr: '' });
    expect(second.stdout).not.toContain('Watch run');
    const files = await filesIn(env.WATCH_REPORT_DIR);
    expect(files).toHaveLength(2);
    expect(files.every((name) => name.includes('-boe-'))).toBe(true);
  });

  test('#86 AC-8: the daily run skips what a later confirmation covers, and --date does not', async () => {
    const world = await boeCommand('2026-07-30T10:00:00.000Z');
    world.answers.set(`${API}/boe/sumario/20260730`, recorded('sumario-20260730.xml'));
    expect(await world.run(['watch', 'boe'])).toMatchObject({ exitCode: 0, stderr: '' });
    expect(await createPostgresObservations(db).list()).toEqual([]);
    expect(await world.run(['watch', 'boe', '--date', '2026-07-30'])).toMatchObject({ exitCode: 0, stderr: '' });
    expect(await world.amendedNodes()).toHaveLength(2);
  });

  test('#86 AC-12: a failed notice keeps exit code 0, and the next run sends it', async () => {
    const world = await boeCommand();
    // A file where the directory should be: the notice cannot be written.
    const file = join(tmp, 'taken');
    await writeFile(file, '');
    const argv = ['watch', 'boe', '--summary', SUMMARY];

    const failed = await world.run(argv, { WATCH_REPORT_DIR: file });
    expect(failed.exitCode).toBe(0);
    expect(failed.stderr).toMatch(/^[^\n]*not sent[^\n]*\n$/i);

    const reports = join(tmp, 'reports');
    const next = await world.run(argv, { WATCH_REPORT_DIR: reports });
    expect(next).toMatchObject({ exitCode: 0, stderr: '' });
    expect(next.stdout).toContain(`Changed: ${CHANGED} (`);
    expect(await filesIn(reports)).toHaveLength(2);
  });
});

describe('watch daily on PostgreSQL', () => {
  test('#87 AC-7: over two days each job runs once a day, also when a run ends after midnight', async () => {
    const world = await command();
    const stop = new AbortController();
    const printed: { at: string; stdout: string; stderr: string }[] = [];
    const deps = {
      ...world.deps,
      env: { WATCH_DAILY_AT: '23:59', SOURCE_MIN_INTERVAL_MS: '5000' },
      service: {
        print: (output: { stdout: string; stderr: string }) => {
          printed.push({ ...output, at: world.fakes.clock.now().toISOString() });
          // The third wait: two days have passed.
          if (printed.filter(({ stdout }) => stdout.startsWith('Next run:')).length === 3) stop.abort();
        },
        stopSignal: () => stop.signal,
      },
    };

    const work = runCli(['watch', 'daily'], deps);
    // One `run` of the fake clock stops after 1000 timers.
    let result: Awaited<typeof work> | undefined;
    for (let round = 0; !result && round < 20; round++) {
      result = await world.fakes.run(work).catch((error: Error) => {
        if (error.message !== 'the read does not end') throw error;
        return undefined;
      });
    }

    expect(result).toMatchObject({ exitCode: 0 });
    const out = printed.map(({ stdout }) => stdout).join('');
    expect([...out.matchAll(/Next run: (\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/g)].map(([, at]) => at)).toEqual([
      '2027-01-10T23:59',
      '2027-01-11T23:59',
      '2027-01-12T23:59',
    ]);
    const links = printed.filter(({ stdout }) => /^Readings: /m.test(stdout));
    const boe = printed.filter(({ stdout }) => /BOE summar/.test(stdout));
    expect(links.map(({ at }) => at.slice(0, 10))).toEqual(['2027-01-11', '2027-01-12']);
    expect(boe).toHaveLength(2);
    expect(printed.map(({ stderr }) => stderr).join('')).toBe('');
  }, 60_000);
});

// Two processes over one database: a request can be held, so that a job stays in progress.
async function twoProcesses() {
  let now = Date.parse('2027-01-10T12:00:00.000Z');
  const clock = {
    now: () => new Date(now),
    // The deadline of a request never comes; a shorter wait passes at once.
    sleep: (ms: number, signal?: AbortSignal) =>
      new Promise<void>((resolve, reject) => {
        if (ms >= 10_000) {
          signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
          return;
        }
        now += ms;
        resolve();
      }),
  };
  let held: { reached: () => void; released: Promise<void> } | undefined;
  const transport = async () => {
    const gate = held;
    held = undefined;
    if (gate) {
      gate.reached();
      await gate.released;
    }
    return { status: 404, headers: new Headers(), body: (async function* () {})() };
  };
  // `sent` gets the requests of this run only: a job in progress goes on with its other hosts.
  const run = (argv: string[], target: Db = db, sent: string[] = []) =>
    runCli(argv, {
      env: {},
      clock,
      transport: (url) => {
        sent.push(url);
        return transport();
      },
      connect: async () => ({ db: target, close: async () => {} }),
    });
  expect(await run(['graph', 'load'])).toMatchObject({ exitCode: 0, stderr: '' });
  // Starts a job and returns once it is in the middle of a request.
  const hold = async (argv: string[], target?: Db) => {
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    const reached = new Promise<void>((resolve) => (held = { reached: resolve, released }));
    const done = run(argv, target);
    await Promise.race([
      reached,
      done.then((result) => {
        throw new Error(`the job ended without a request: ${result.stderr}`);
      }),
    ]);
    return { done, release };
  };
  const advance = (ms: number) => {
    now += ms;
  };
  return { clock, advance, transport, run, hold };
}

const refusal = (job: string) => ({
  exitCode: 1,
  stdout: '',
  stderr: `${job} is already running in another process: nothing was run\n`,
});

describe('the lock of each watch job', () => {
  test.each([
    ['watch links', 'watch boe', ['watch', 'links']],
    ['watch boe', 'watch links', ['watch', 'boe']],
    ['watch boe', 'watch links', ['watch', 'boe', '--summary', SUMMARY]],
  ])('#87 AC-3: a second %s runs nothing, %s is not blocked', async (name, other, second) => {
    const world = await twoProcesses();
    const first = await world.hold(name.split(' '));
    const sent: string[] = [];
    expect(await world.run(second, db, sent)).toEqual(refusal(name));
    expect(sent).toEqual([]);
    expect(await world.run(other.split(' '))).toMatchObject({ exitCode: 0 });
    first.release();
    // It ran to its end. The other job moved the clock, so a request of it may be too late.
    expect(await first.done).toMatchObject({ stderr: '' });
    expect(await world.run(name.split(' '))).toMatchObject({ exitCode: 0 });
  });

  test('#87 AC-3: the job can run again after the first one fails', async () => {
    const world = await twoProcesses();
    let down = false;
    const failing = (query: Db['query']): Db['query'] =>
      <T>(sql: string, params?: unknown[]) =>
        down && !sql.includes('advisory')
          ? Promise.reject(new Error('storage down'))
          : query<T>(sql, params);
    const broken: Db = {
      query: failing(db.query),
      exec: (sql) => db.exec(sql),
      transaction: (run) => (down ? Promise.reject(new Error('storage down')) : db.transaction(run)),
      session: (run) => db.session((query) => run(failing(query))),
    };
    const first = await world.hold(['watch', 'links'], broken);
    expect(await world.run(['watch', 'links'])).toEqual(refusal('watch links'));
    down = true;
    first.release();
    expect(await first.done).toMatchObject({ exitCode: 1 });
    expect(await world.run(['watch', 'links'])).toMatchObject({ exitCode: 0 });
  });

  test('#87 AC-3: watch daily reports a job held by hand and runs the other one', async () => {
    const world = await twoProcesses();
    const first = await world.hold(['watch', 'links']);
    const stop = new AbortController();
    let stdout = '';
    let stderr = '';
    let waits = 0;
    const daily = runCli(['watch', 'daily'], {
      env: {},
      clock: {
        now: world.clock.now,
        // The first wait, for the next day, passes at once; the second one ends the command.
        sleep: (ms: number, signal?: AbortSignal) => {
          if (ms < 60_000) return world.clock.sleep(ms, signal);
          if (++waits > 1) {
            stop.abort();
            return Promise.reject(stop.signal.reason);
          }
          world.advance(ms);
          return Promise.resolve();
        },
      },
      transport: world.transport,
      connect: async () => ({ db, close: async () => {} }),
      service: {
        print: (output: { stdout: string; stderr: string }) => {
          stdout += output.stdout;
          stderr += output.stderr;
        },
        stopSignal: () => stop.signal,
      },
    } as Parameters<typeof runCli>[1]);
    expect(await daily).toMatchObject({ exitCode: 0 });
    expect(stderr).toContain(refusal('watch links').stderr);
    expect(stderr).toContain('watch links failed');
    expect(stderr).not.toContain('watch boe');
    expect(stdout).toContain('BOE');
    first.release();
    await first.done;
  });
});
