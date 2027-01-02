// Model port. The stream gives events, then one `end`, or it throws an LlmError.
// Caller cancellation throws the signal's reason, never an LlmError.

export const LLM_ERROR_CODES = ['unavailable', 'timeout', 'rate_limited', 'invalid_output'] as const;

export type LlmErrorCode = (typeof LLM_ERROR_CODES)[number];

// Fixed text per code: no messages, no provider body.
const MESSAGE_BY_CODE: Record<LlmErrorCode, string> = {
  unavailable: 'The model is unavailable.',
  timeout: 'The model timed out.',
  rate_limited: 'The model rate limit was reached.',
  invalid_output: 'The model returned invalid output.',
};

export class LlmError extends Error {
  readonly code: LlmErrorCode;

  constructor(code: LlmErrorCode) {
    super(MESSAGE_BY_CODE[code]);
    this.code = code;
  }
}

export type LlmEvent =
  | { type: 'text'; text: string }
  | { type: 'tool_call'; id: string; name: string; arguments: Record<string, unknown> }
  | {
      type: 'end';
      usage: {
        input_tokens: number | null;
        output_tokens: number | null;
        reasoning_tokens: number | null;
        cost_eur: number | null;
      };
      duration_ms: number;
      finish_reason: 'stop' | 'tool_calls' | 'length' | 'content_filter';
    };

export type LlmMessage =
  | { role: 'system' | 'user'; content: string }
  | {
      role: 'assistant';
      content: string;
      tool_calls?: { id: string; name: string; arguments: Record<string, unknown> }[];
    }
  | { role: 'tool'; tool_call_id: string; content: string };

export interface LlmTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface LlmOptions {
  signal?: AbortSignal;
  max_output_tokens?: number;
  output_schema?: { name: string; schema: Record<string, unknown> };
}

export interface LlmPort {
  chat(
    messages: readonly LlmMessage[],
    tools: readonly LlmTool[],
    options?: LlmOptions,
  ): AsyncIterable<LlmEvent>;
}
