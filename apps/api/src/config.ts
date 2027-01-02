export interface Config {
  databaseUrl: string;
  sourceCacheTtlSeconds: number;
  sourceTimeoutMs: number;
  sourceMinIntervalMs: number;
  sourceMaxBytes: number;
  askSourceTimeoutMs: number;
  apiHost: string;
  apiPort: number;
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

// The port of `serve`. The error names the variable only.
function portNumber(env: Record<string, string | undefined>, name: string, fallback: number): number {
  const raw = env[name] || String(fallback);
  const value = /^[0-9]+$/.test(raw) ? Number(raw) : NaN;
  if (!(value >= 1 && value <= 65535)) throw new Error(`${name} must be a whole number from 1 to 65535`);
  return value;
}

export function loadConfig(env: Record<string, string | undefined>): Config {
  return {
    databaseUrl: env.DATABASE_URL || DEFAULT_DATABASE_URL,
    sourceCacheTtlSeconds: positiveInteger(env, 'SOURCE_CACHE_TTL_SECONDS', 21600),
    sourceTimeoutMs: positiveInteger(env, 'SOURCE_TIMEOUT_MS', 10000),
    sourceMinIntervalMs: positiveInteger(env, 'SOURCE_MIN_INTERVAL_MS', 1000),
    sourceMaxBytes: positiveInteger(env, 'SOURCE_MAX_BYTES', 16777216),
    askSourceTimeoutMs: positiveInteger(env, 'ASK_SOURCE_TIMEOUT_MS', 3000),
    // Not checked here: `serve` fails when it cannot listen.
    apiHost: env.API_HOST || '127.0.0.1',
    apiPort: portNumber(env, 'API_PORT', 8080),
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

// The repository and the token of the issue channel; without a token it is off. Both variables are
// read on every call. The errors name the variables only.
function githubChannel(env: Record<string, string | undefined>): { repo: string; token: string } | undefined {
  const repo = env.WATCH_GITHUB_REPO;
  const token = env.WATCH_GITHUB_TOKEN;
  if (!token) return undefined;
  // Anything else cannot go in a header, and the error of the HTTP client would repeat it.
  if (!/^[\x21-\x7e]+$/.test(token)) {
    throw new Error('WATCH_GITHUB_TOKEN must be printable ASCII characters with no space');
  }
  const name = /^[A-Za-z0-9-]+\/([A-Za-z0-9._-]+)$/.exec(repo ?? '')?.[1];
  if (!name || name === '.' || name === '..') {
    throw new Error('WATCH_GITHUB_REPO must be the repository of the issues, as owner/name');
  }
  return { repo: repo!, token };
}

// What only the watch jobs read. Without a directory, the summary goes to standard output only.
export function loadWatchConfig(env: Record<string, string | undefined>): {
  reportDir?: string;
  dailyAt: string;
  github?: { repo: string; token: string };
} {
  const dailyAt = timeOfDay(env, 'WATCH_DAILY_AT', '01:30');
  const github = githubChannel(env);
  return {
    dailyAt,
    ...(env.WATCH_REPORT_DIR ? { reportDir: env.WATCH_REPORT_DIR } : {}),
    ...(github ? { github } : {}),
  };
}
