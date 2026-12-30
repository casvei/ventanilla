export interface Config {
  databaseUrl: string;
  sourceCacheTtlSeconds: number;
  sourceTimeoutMs: number;
  sourceMinIntervalMs: number;
  sourceMaxBytes: number;
}

const DEFAULT_DATABASE_URL = 'postgres://ventanilla:ventanilla@localhost:55432/ventanilla';

// Reads a variable as a positive safe integer in decimal digits. The error names the variable only,
// so a value that came from a secret-bearing environment is never echoed.
function positiveInteger(env: Record<string, string | undefined>, name: string, fallback: number): number {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = /^[0-9]+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive safe integer in decimal digits`);
  }
  return value;
}

export function loadConfig(env: Record<string, string | undefined>): Config {
  return {
    databaseUrl: env.DATABASE_URL || DEFAULT_DATABASE_URL,
    sourceCacheTtlSeconds: positiveInteger(env, 'SOURCE_CACHE_TTL_SECONDS', 21600),
    sourceTimeoutMs: positiveInteger(env, 'SOURCE_TIMEOUT_MS', 10000),
    sourceMinIntervalMs: positiveInteger(env, 'SOURCE_MIN_INTERVAL_MS', 1000),
    sourceMaxBytes: positiveInteger(env, 'SOURCE_MAX_BYTES', 5242880),
  };
}

// The time of the daily run, `HH:MM` GMT. The error names the variable only.
function timeOfDay(env: Record<string, string | undefined>, name: string, fallback: string): string {
  const value = env[name] || fallback;
  if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(value)) {
    throw new Error(`${name} must be a time of the day as HH:MM, from 00:00 to 23:59`);
  }
  return value;
}

// What only the watch jobs read. Without a directory, the summary goes to standard output only.
export function loadWatchConfig(env: Record<string, string | undefined>): {
  reportDir?: string;
  dailyAt: string;
} {
  const dailyAt = timeOfDay(env, 'WATCH_DAILY_AT', '01:30');
  return env.WATCH_REPORT_DIR ? { reportDir: env.WATCH_REPORT_DIR, dailyAt } : { dailyAt };
}
