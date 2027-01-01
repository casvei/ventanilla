// Scenarios of #83 that both adapters run.
import { expect } from 'vitest';
import type { Db } from '../src/adapters/postgres/db.ts';
import {
  A,
  A_OK,
  B1,
  B2,
  gone,
  graphOf,
  HOST_B,
  maintenance,
  node,
  page,
  unavailable,
  world,
  type WatchResult,
} from './watch-world.ts';

// AC-12: changes A, B and C of one pointer; B brings back the first content, C that of A.
export async function changesAndConfirmations(db?: Db): Promise<void> {
  const nodes = (verified: string) =>
    graphOf([node('a', A, 'css:#one', { last_verified: verified })]);
  const w = await world(nodes('2026-01-01'), { db, routes: { [A]: page('v1') } });
  const causes = async () => (await w.observed()).map((o) => o.cause).sort();
  const twice = async (text: string) => {
    w.routes[A] = page(text);
    await w.day();
    await w.day();
  };

  await w.run(); // 03-02, the baseline
  await twice('v2'); // observed 03-04
  await w.day();
  await w.day();
  await twice('v1'); // observed 03-08
  expect(await causes()).toEqual(['new_content_20260304', 'new_content_20260308']);

  await w.load(nodes('2026-03-06'));
  expect(await causes()).toEqual(['new_content_20260308']);
  expect(await w.statusOf('a')).toBe('needs_review');

  await twice('v2'); // observed 03-10
  expect(await causes()).toEqual(['new_content_20260308', 'new_content_20260310']);
  await w.load(nodes('2026-03-09'));
  expect(await causes()).toEqual(['new_content_20260310']);
  expect(await w.statusOf('a')).toBe('needs_review');

  await w.load(nodes('2026-03-10'));
  expect(await causes()).toEqual([]);
  expect(await w.statusOf('a')).toBe('ok');
}

// AC-13: a load between the reading of a change and the end of its run.
export async function loadDuringRun(
  db: Db | undefined,
  moment: 'checked' | 'beforeRecord',
  change: 'another url' | 'removed',
): Promise<void> {
  const before = graphOf([node('a', A), node('keep', A_OK)]);
  const next = graphOf(
    change === 'removed' ? [node('keep', A_OK)] : [node('a', B1), node('keep', A_OK)],
  );
  const w = await world(before, { db, routes: { [A]: gone, [A_OK]: page(), [B1]: page() } });
  await w.run();

  let loads = 0;
  w.hooks[moment] = async () => {
    loads += 1;
    await w.load(next);
  };
  const result = await w.day();

  expect(loads).toBe(1);
  expect(await w.observed()).toEqual([]);
  expect(result.changed).toEqual([]);
  if (change === 'another url') expect(await w.statusOf('a')).toBe('ok');
  await w.day();
  expect(await w.observed()).toEqual([]);

  if (db && change === 'removed') {
    const { rows: tables } = await db.query<{ name: string }>(
      `select table_name as name from information_schema.tables
        where table_schema = current_schema()`,
    );
    for (const { name } of tables) {
      const { rows } = await db.query<{ row: string }>(
        `select to_jsonb(t)::text as row from "${name}" t`,
      );
      expect(rows.filter(({ row }) => /"(node|node_id|id)": "a"/.test(row))).toEqual([]);
    }
  }
}

const sorted = (result: WatchResult) =>
  Object.fromEntries(
    Object.entries(result).map(([key, list]) => [
      key,
      (list as unknown[]).map((entry) => JSON.stringify(entry)).sort(),
    ]),
  );

// AC-15: counts, a baseline, a new content, an outage and a recovery over ten runs.
export async function longSequence(db?: Db) {
  const graph = graphOf([
    node('a', A),
    node('keep', A_OK),
    node('b1', B1),
    node('b2', B2),
  ]);
  const w = await world(graph, {
    db,
    routes: { [A]: gone, [A_OK]: page('v1'), [B1]: page(), [B2]: page() },
  });
  const results = [await w.run()];
  results.push(await w.day()); // a: link_degraded
  w.routes[A_OK] = page('v2');
  w.routes[B1] = maintenance;
  w.routes[B2] = unavailable;
  results.push(await w.day());
  results.push(await w.day()); // keep: needs_review
  results.push(await w.day()); // host outage, 3rd
  results.push(await w.day());
  w.routes[A] = page();
  w.routes[B1] = page();
  w.routes[B2] = page();
  results.push(await w.day());
  results.push(await w.day()); // recovered

  expect(results[1]!.changed.map((c) => c.node)).toEqual(['a']);
  expect(results[3]!.changed.map((c) => c.node)).toEqual(['keep']);
  expect(results[4]!.notices).toEqual([HOST_B]);
  expect(results[5]!.notices).toEqual([]);
  expect(results[7]!.lifted.map((c) => c.node).sort()).toEqual(['a', 'b1', 'b2']);

  return { results: results.map(sorted), observed: (await w.observed()).sort((p, q) =>
      `${p.node} ${p.cause}`.localeCompare(`${q.node} ${q.cause}`),
    ), world: w };
}
