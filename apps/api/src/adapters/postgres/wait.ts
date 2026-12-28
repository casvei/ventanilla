import type { ClockPort } from '../../ports/clock.ts';

const LIMIT_MS = 30_000;
const INTERVAL_MS = 500;

// Codes of a server that is still starting: nothing listens yet, the connection is reset,
// or the server answers that it is starting up.
const STARTING_CODES = new Set(['ECONNREFUSED', 'ECONNRESET', '57P03']);

// pg gives no code when the server closes the connection before it is ready.
// See lib/client.js in the pg package.
const CLOSED_BY_SERVER = 'Connection terminated unexpectedly';

function isStarting(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  return (typeof code === 'string' && STARTING_CODES.has(code)) || message === CLOSED_BY_SERVER;
}

// Connects until `connect` succeeds. Only errors of a server that is still starting are
// retried, every 500 ms, for at most 30 s of clock time. Any other error is thrown at once.
export async function connectWhenReady<C>(
  connect: (url: string) => Promise<C>,
  clock: ClockPort,
  url: string,
): Promise<C> {
  const started = clock.now().getTime();
  for (;;) {
    try {
      return await connect(url);
    } catch (error) {
      if (!isStarting(error) || clock.now().getTime() - started >= LIMIT_MS) throw error;
      await clock.sleep(INTERVAL_MS);
    }
  }
}
