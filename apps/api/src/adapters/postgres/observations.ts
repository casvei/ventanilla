import type { ModelNode } from '@ventanilla/graph-schema';
import { recorded, type Directions } from '../../app/observations.ts';
import type { Edge } from '../../app/propagation.ts';
import type { ObservationsPort } from '../../ports/observations.ts';
import type { Db } from './db.ts';
import {
  readTracked,
  saveDerived,
  toObservation,
  type ObservationRow,
} from './observation-rows.ts';

export function createPostgresObservations(db: Db): ObservationsPort {
  return {
    record: (observation) =>
      db.transaction(async (tx) => {
        // First, as a load does, so that neither sees the other half done.
        await tx.query('select 1 from graph_meta for update');
        const { rows: nodes } = await tx.query<ModelNode>(
          `select id, url, fallback_url, locator, last_verified from nodes`,
        );
        const { rows: edges } = await tx.query<Edge>(
          'select source as "from", type, target as "to" from edges',
        );
        const { rows: directions } = await tx.query<{ relation: string; direction: string }>(
          'select relation, direction from propagation',
        );
        const propagation = Object.fromEntries(
          directions.map((r) => [r.relation, r.direction]),
        ) as Directions;
        const stored = (await readTracked(tx)).find(
          ({ node, pointer, cause }) =>
            node === observation.node &&
            cause === observation.cause &&
            pointer.url === observation.pointer.url &&
            pointer.locator === observation.pointer.locator,
        );
        const next = recorded(stored, observation, { nodes, edges }, propagation);
        const { reason, effective_date, target } = next;
        if (stored) {
          await tx.query(
            'update observations set reason = $2, effective_date = $3, target = $4 where id = $1',
            [stored.id, reason, effective_date ?? null, target ?? null],
          );
          return;
        }
        const { rows } = await tx.query<{ id: number }>(
          `insert into observations (node, url, locator, status, cause, reason, effective_date,
                                     observed_at, last_verified, target)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           returning id`,
          [
            next.node,
            next.pointer.url,
            next.pointer.locator,
            next.status,
            next.cause,
            reason,
            effective_date ?? null,
            next.observed_at.toISOString(),
            next.last_verified ?? null,
            target ?? null,
          ],
        );
        await saveDerived(tx, rows[0]!.id, next.derived);
      }),

    async list() {
      const { rows } = await db.query<ObservationRow>('select * from observations order by id');
      return rows.map(toObservation);
    },

    async lift({ node, pointer, cause }) {
      await db.query(
        'delete from observations where node = $1 and url = $2 and locator = $3 and cause = $4',
        [node, pointer.url, pointer.locator, cause],
      );
    },
  };
}
