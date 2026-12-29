// Scenarios of #84 that both adapters run.
import { expect } from 'vitest';
import type { Db } from '../src/adapters/postgres/db.ts';
import { nodesOf, summaryWorld, type Summary } from './summary-world.ts';
import { A, A_OK, gone, graphOf, node, page } from './watch-world.ts';

const told = (summaries: Summary[]) =>
  summaries.map((s) => ({ changes: nodesOf(s.changes), lifted: nodesOf(s.lifted) }));

// Failed and good notices of changes and lifts, with a load that only repeats the graph between.
// With a database every step uses new objects over it, as separate daily processes do.
export async function noticesAcrossRuns(db?: Db) {
  const graph = graphOf([node('a', A), node('keep', A_OK)]);
  const w = await summaryWorld(graph, { db, routes: { [A]: gone, [A_OK]: page() } });
  const down = new Error('the notice is down');

  await w.cycle();
  w.control.fail = down;
  expect((await w.cycleAfterDay()).sent).toBe(false); // the change is found
  await w.load(graph);
  w.control.fail = undefined;
  expect((await w.cycleAfterDay()).sent).toBe(true); // and sent by the next run
  expect((await w.cycleAfterDay()).sent).toBe(false); // once

  w.routes[A] = page();
  await w.cycleAfterDay();
  w.control.fail = down;
  expect((await w.cycleAfterDay()).sent).toBe(false); // the lift is found
  await w.load(graph);
  w.control.fail = undefined;
  expect((await w.cycleAfterDay()).sent).toBe(true);
  expect((await w.cycleAfterDay()).sent).toBe(false);

  expect(told(w.sent)).toEqual([
    { changes: ['a'], lifted: [] },
    { changes: [], lifted: ['a'] },
  ]);
  const notices = [...w.sent];

  // Leaves a key and a lift waiting, for what reads the tables afterwards.
  await w.observe('keep', 'needs_review', 'BOE-A-2026-1');
  await w.send();
  w.routes[A] = gone;
  await w.cycleAfterDay();
  await w.cycleAfterDay();
  w.routes[A] = page();
  await w.cycleAfterDay();
  w.control.fail = down;
  await w.cycleAfterDay();
  return { world: w, sent: notices };
}
