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
  const run = (argv: string[], env: Record<string, string> = {}) =>
    fakes.run(
      runCli(argv, {
        env,
        clock: fakes.clock,
        transport: fakes.transport,
        connect: async () => ({ db: counted.db, close: async () => {} }),
      }),
    );
  const loaded = await run(['graph', 'load']);
  expect(loaded).toMatchObject({ exitCode: 0, stderr: '' });
  const graph = await seed();
  return {
    ...graph,
    scenarios,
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
