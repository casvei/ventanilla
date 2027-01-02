// The monthly spend limit around a model: the worst case of a call is stored before the model gets
// it, and replaced with the real cost at `end`. A call that never ends keeps its worst case.
import type { LlmConfig, LlmPrice } from '../config.ts';
import type { ClockPort } from '../ports/clock.ts';
import {
  picoEur,
  SpendLimitError,
  type LlmReservation,
  type LlmSettlement,
  type LlmUsagePort,
} from '../ports/llm-usage.ts';
import type { LlmEvent, LlmMessage, LlmOptions, LlmPort, LlmTool } from '../ports/llm.ts';

type Reported = Extract<LlmEvent, { type: 'end' }>['usage'];

// A token of text covers at least one byte; twice the bytes covers the same text written again with
// more spaces or escapes, and the fixed part the marks and the preamble that a provider adds.
function worstCase(
  price: LlmPrice,
  messages: readonly LlmMessage[],
  tools: readonly LlmTool[],
  options: LlmOptions | undefined,
): bigint {
  const output = options?.max_output_tokens;
  if (output === undefined || !Number.isSafeInteger(output) || output <= 0) {
    throw new SpendLimitError('output');
  }
  const json = JSON.stringify([messages, tools, options?.output_schema]);
  const input =
    2 * new TextEncoder().encode(json).length + 1024 + 32 * (messages.length + tools.length);
  return BigInt(input) * price.input + BigInt(output) * price.output;
}

// A count that is not a whole number from 0 is not reported.
const count = (value: number | null): number | null =>
  value !== null && Number.isSafeInteger(value) && value >= 0 ? value : null;

function costOf(price: LlmPrice | 'free', reserved: bigint, usage: Reported): bigint {
  const { cost_eur } = usage;
  if (cost_eur !== null && Number.isFinite(cost_eur) && cost_eur >= 0) return picoEur(String(cost_eur));
  if (price === 'free') return 0n;
  const input = count(usage.input_tokens);
  const output = count(usage.output_tokens);
  // A count is needed only when its price is not 0.
  if ((price.input && input === null) || (price.output && output === null)) return reserved;
  // Reasoning tokens are part of the output tokens.
  return BigInt(input ?? 0) * price.input + BigInt(output ?? 0) * price.output;
}

const settlement = (price: LlmPrice | 'free', reserved: bigint, usage: Reported): LlmSettlement => ({
  cost: costOf(price, reserved, usage),
  inputTokens: count(usage.input_tokens) ?? 0,
  outputTokens: count(usage.output_tokens) ?? 0,
  reasoningTokens: count(usage.reasoning_tokens) ?? 0,
});

export function createLimitedLlm({
  llm,
  model,
  usage,
  clock,
  config,
}: {
  llm: LlmPort;
  model: string;
  usage: LlmUsagePort;
  clock: ClockPort;
  config: LlmConfig;
}): LlmPort {
  const price = config.prices.get(model);
  return {
    // A generator: nothing happens until the first next(), and every failure arrives there.
    async *chat(messages, tools, options) {
      options?.signal?.throwIfAborted();
      if (price === undefined) throw new SpendLimitError('price');
      const reservation: LlmReservation = {
        day: clock.now().toISOString().slice(0, 10),
        model,
        cost: price === 'free' ? 0n : worstCase(price, messages, tools, options),
      };
      const limit = price === 'free' ? null : config.monthlyLimit;
      if (!(await usage.reserve(reservation, limit))) throw new SpendLimitError('limit');
      for await (const event of llm.chat(messages, tools, options)) {
        if (event.type === 'end') {
          // Before `end` is given, so that a caller that stops there is counted. A failed
          // settlement does not lose the answer: the reservation stays.
          try {
            await usage.settle(reservation, settlement(price, reservation.cost, event.usage));
          } catch {
            // The stored worst case is the safe side.
          }
        }
        yield event;
      }
    },
  };
}
