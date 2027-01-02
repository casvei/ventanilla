import type { LlmUsagePort } from '../../ports/llm-usage.ts';
import type { Db } from './db.ts';
import { NAMESPACE } from './job-lock.ts';

// The second key of the lock of the reservations; the watch jobs have 1 and 2.
const RESERVATIONS = 3;

// An amount of 10^-12 EUR as the text of a numeric in EUR.
const eur = (pico: bigint): string => `${pico}e-12`;

const FITS = `
  select coalesce(sum(cost_eur), 0) + $2::numeric <= $3::numeric as fits
    from llm_usage
   where day >= date_trunc('month', $1::date::timestamp)
     and day < date_trunc('month', $1::date::timestamp) + interval '1 month'`;

const RESERVE = `
  insert into llm_usage (day, model, calls, input_tokens, output_tokens, reasoning_tokens, cost_eur)
  values ($1::date, $2, 1, 0, 0, 0, $3::numeric)
  on conflict (day, model) do update
    set calls = llm_usage.calls + 1, cost_eur = llm_usage.cost_eur + excluded.cost_eur`;

const SETTLE = `
  update llm_usage
     set cost_eur = cost_eur + $3::numeric,
         input_tokens = input_tokens + $4::bigint,
         output_tokens = output_tokens + $5::bigint,
         reasoning_tokens = reasoning_tokens + $6::bigint
   where day = $1::date and model = $2`;

export function createPostgresLlmUsage(db: Db): LlmUsagePort {
  return {
    reserve: ({ day, model, cost }, limit) =>
      db.transaction(async (tx) => {
        // The sum is a statement of its own: in one with the lock it would not see what was written
        // while the lock was waited for.
        await tx.query('select pg_advisory_xact_lock($1::int, $2::int)', [NAMESPACE, RESERVATIONS]);
        if (limit !== null) {
          const { rows } = await tx.query<{ fits: boolean }>(FITS, [day, eur(cost), eur(limit)]);
          if (!rows[0]!.fits) return false;
        }
        await tx.query(RESERVE, [day, model, eur(cost)]);
        return true;
      }),

    async settle({ day, model, cost }, settlement) {
      await db.query(SETTLE, [
        day,
        model,
        eur(settlement.cost - cost),
        settlement.inputTokens,
        settlement.outputTokens,
        settlement.reasoningTokens,
      ]);
    },
  };
}
