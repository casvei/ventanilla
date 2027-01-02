// Model usage port: what each model used per GMT day, and the money reserved before a call.
// Amounts are whole numbers of 10^-12 EUR.

// A decimal text, exponent form included, as an amount; further decimals are rounded up.
export function picoEur(decimal: string): bigint {
  const [, whole, fraction = '', exponent = '0'] = /^(\d+)(?:\.(\d+))?(?:e([+-]\d+))?$/.exec(decimal)!;
  const digits = BigInt(whole + fraction);
  const shift = 12 + Number(exponent) - fraction.length;
  if (shift >= 0) return digits * 10n ** BigInt(shift);
  const divisor = 10n ** BigInt(-shift);
  return (digits + divisor - 1n) / divisor;
}

// Fixed text per cause: no amount, no model, nothing of the call.
const MESSAGE_BY_CAUSE = {
  limit: 'The monthly spend limit of the model was reached.',
  price: 'The model has no price.',
  output: 'The call has no max_output_tokens.',
};

export class SpendLimitError extends Error {
  readonly code = 'spend_limit';

  constructor(cause: keyof typeof MESSAGE_BY_CAUSE) {
    super(MESSAGE_BY_CAUSE[cause]);
  }
}

export interface LlmReservation {
  /** GMT day as `YYYY-MM-DD`. */
  day: string;
  model: string;
  /** The worst case of the call. */
  cost: bigint;
}

export interface LlmSettlement {
  cost: bigint;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
}

export interface LlmUsagePort {
  // Counts the call and adds its cost to the day, atomically over every process. With a limit, it
  // stores nothing and gives false when the month of the day would pass it.
  reserve(reservation: LlmReservation, limit: bigint | null): Promise<boolean>;
  // Replaces the reserved cost with the real one and adds the tokens, on the row of the reservation.
  settle(reservation: LlmReservation, settlement: LlmSettlement): Promise<void>;
}
