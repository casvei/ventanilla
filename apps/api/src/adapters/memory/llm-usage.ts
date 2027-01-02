import type { LlmReservation, LlmUsagePort } from '../../ports/llm-usage.ts';

const keyOf = ({ day, model }: LlmReservation): string => JSON.stringify([day, model]);

export function createMemoryLlmUsage(): LlmUsagePort {
  const rows = new Map<
    string,
    { calls: number; cost: bigint; inputTokens: number; outputTokens: number; reasoningTokens: number }
  >();
  return {
    // Nothing is awaited between the sum and the write, so two calls cannot both take the last room.
    async reserve(reservation, limit) {
      if (limit !== null) {
        const month = `["${reservation.day.slice(0, 7)}-`;
        let total = reservation.cost;
        for (const [key, row] of rows) if (key.startsWith(month)) total += row.cost;
        if (total > limit) return false;
      }
      const key = keyOf(reservation);
      const row = rows.get(key) ?? { calls: 0, cost: 0n, inputTokens: 0, outputTokens: 0, reasoningTokens: 0 };
      rows.set(key, { ...row, calls: row.calls + 1, cost: row.cost + reservation.cost });
      return true;
    },

    async settle(reservation, settlement) {
      const row = rows.get(keyOf(reservation));
      if (!row) return;
      row.cost += settlement.cost - reservation.cost;
      row.inputTokens += settlement.inputTokens;
      row.outputTokens += settlement.outputTokens;
      row.reasoningTokens += settlement.reasoningTokens;
    },
  };
}
