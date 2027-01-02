import {
  LlmError,
  type LlmErrorCode,
  type LlmEvent,
  type LlmMessage,
  type LlmPort,
  type LlmTool,
} from '../../ports/llm.ts';

// Parsed script of one call. Played as given; the fake does not check it.
interface FakeScript {
  events: LlmEvent[];
  error?: { code: LlmErrorCode };
  waits?: boolean;
}

interface FakeLlm extends LlmPort {
  readonly calls: { messages: readonly LlmMessage[]; tools: readonly LlmTool[] }[];
  /** Calls that found no script left. */
  readonly extraCalls: number;
}

// Rejects with the signal's reason when the signal aborts. Without a signal it waits for ever.
function untilAborted(signal?: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    if (!signal) return;
    if (signal.aborted) reject(signal.reason);
    else signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
}

async function* play(
  script: FakeScript | undefined,
  signal: AbortSignal | undefined,
): AsyncGenerator<LlmEvent> {
  for (const event of script?.events ?? []) {
    signal?.throwIfAborted();
    yield event;
  }
  // After `end` nothing is checked: an abort then changes nothing.
  if (!script) {
    signal?.throwIfAborted();
    throw new Error('fake LLM: no script left for this call');
  }
  if (script.error) {
    signal?.throwIfAborted();
    throw new LlmError(script.error.code);
  }
  if (script.waits) {
    signal?.throwIfAborted();
    await untilAborted(signal);
  }
}

export function createFakeLlm(scripts: readonly FakeScript[]): FakeLlm {
  const queue = [...scripts];
  const calls: FakeLlm['calls'] = [];
  let extraCalls = 0;
  return {
    calls,
    get extraCalls() {
      return extraCalls;
    },
    // Takes the script now, so that a call keeps its script even if it is aborted.
    chat(messages, tools, options) {
      calls.push(structuredClone({ messages, tools }));
      const script = queue.shift();
      if (!script) extraCalls += 1;
      return play(script, options?.signal);
    },
  };
}
