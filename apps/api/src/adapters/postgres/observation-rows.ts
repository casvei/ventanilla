// The rows of the observations tables, shared by the graph and the observations adapters.
import { causeOf, present, type Derived, type Tracked } from '../../app/observations.ts';
import type { Cause } from '../../ports/graph.ts';
import type { ObservedStatus, StoredObservation } from '../../ports/observations.ts';
import type { Db } from './db.ts';

export interface CauseRow {
  node: string;
  status: ObservedStatus;
  reason: string;
  effective_date: string | null;
  // A string when the row comes inside JSON.
  observed_at: Date | string;
}

export interface ObservationRow extends CauseRow {
  id: number;
  url: string;
  locator: string;
  cause: string;
  last_verified: string | null;
  target: string | null;
}

export type TrackedRow = Tracked & { id: number };

export const toObservation = (row: ObservationRow): StoredObservation =>
  present({
    ...row,
    id: undefined,
    url: undefined,
    locator: undefined,
    pointer: { url: row.url, locator: row.locator },
    observed_at: new Date(row.observed_at),
  }) as unknown as StoredObservation;

export const toCause = (row: CauseRow): Cause =>
  causeOf({ ...row, observed_at: new Date(row.observed_at) } as unknown as StoredObservation);

export async function readTracked(db: Db): Promise<TrackedRow[]> {
  const { rows } = await db.query<ObservationRow>('select * from observations order by id');
  const { rows: derived } = await db.query<Derived & { observation: number }>(
    'select * from derived_statuses',
  );
  return rows.map((row) => ({
    ...toObservation(row),
    id: row.id,
    derived: derived
      .filter((found) => found.observation === row.id)
      .map((found) => present({ ...found, observation: undefined })),
  }));
}

export async function saveDerived(db: Db, id: number, derived: Derived[]): Promise<void> {
  await db.query(
    `insert into derived_statuses (observation, node, last_verified, settled)
     select $1, node, last_verified, settled from jsonb_to_recordset($2::jsonb)
         as r(node text, last_verified text, settled boolean)`,
    [id, JSON.stringify(derived)],
  );
}

// Removes what a load settled and writes the derived statuses of what is left.
export async function saveReloaded(db: Db, kept: TrackedRow[]): Promise<void> {
  await db.query('delete from observations where not (id = any($1::integer[]))', [
    kept.map(({ id }) => id),
  ]);
  await db.query('delete from derived_statuses');
  const derived = kept.flatMap(({ id, derived }) =>
    derived.map((found) => ({ ...found, observation: id })),
  );
  await db.query(
    `insert into derived_statuses (observation, node, last_verified, settled)
     select observation, node, last_verified, settled from jsonb_to_recordset($1::jsonb)
         as r(observation integer, node text, last_verified text, settled boolean)`,
    [JSON.stringify(derived)],
  );
}
