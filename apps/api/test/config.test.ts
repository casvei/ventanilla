import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { loadLlmConfig, loadWatchConfig } from '../src/config.ts';
import { loadConfig, type Config } from '../src/index.ts';

const DATABASE_URL = 'postgres://ventanilla:ventanilla@localhost:55432/ventanilla';
const DEFAULTS = {
  SOURCE_CACHE_TTL_SECONDS: 21600,
  SOURCE_TIMEOUT_MS: 10000,
  SOURCE_MIN_INTERVAL_MS: 1000,
  SOURCE_MAX_BYTES: 16777216,
  ASK_SOURCE_TIMEOUT_MS: 3000,
  API_PORT: 8080,
};
const API_HOST = '127.0.0.1';
const NUMBERS = Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[];

// The Specification names the variables but not the fields of Config, so values are compared.
const values = (config: Config): string[] => Object.values(config).map((v) => JSON.stringify(v)).sort();
const expected = (url: string, numbers: number[], host = API_HOST): string[] =>
  [url, host, ...numbers].map((v) => JSON.stringify(v)).sort();
const defaults = expected(DATABASE_URL, Object.values(DEFAULTS));

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('AC-5: loadConfig', () => {
  test('returns the defaults for missing variables', () => {
    expect(values(loadConfig({}))).toEqual(defaults);
  });

  test('returns the defaults for empty variables', () => {
    const env = Object.fromEntries(['DATABASE_URL', ...NUMBERS].map((name) => [name, '']));
    expect(values(loadConfig(env))).toEqual(defaults);
  });

  test('returns the values of the object', () => {
    const config = loadConfig({
      DATABASE_URL: 'postgres://u:p@db:5432/other',
      SOURCE_CACHE_TTL_SECONDS: '11',
      SOURCE_TIMEOUT_MS: '22',
      SOURCE_MIN_INTERVAL_MS: '33',
      SOURCE_MAX_BYTES: String(Number.MAX_SAFE_INTEGER),
      ASK_SOURCE_TIMEOUT_MS: '44',
      API_HOST: '0.0.0.0',
      API_PORT: '55',
    });
    expect(values(config)).toEqual(
      expected('postgres://u:p@db:5432/other', [11, 22, 33, Number.MAX_SAFE_INTEGER, 44, 55], '0.0.0.0'),
    );
  });

  test.each(NUMBERS)('puts %s in one field of its own', (name) => {
    const base = loadConfig({}) as unknown as Record<string, unknown>;
    const changed = loadConfig({ [name]: '7' }) as unknown as Record<string, unknown>;
    const keys = Object.keys(base).filter((key) => base[key] !== changed[key]);
    expect(keys.map((key) => [base[key], changed[key]])).toEqual([[DEFAULTS[name], 7]]);
  });

  test('does not read the process environment', () => {
    vi.stubEnv('DATABASE_URL', 'postgres://from-process');
    for (const name of NUMBERS) vi.stubEnv(name, '7');
    expect(values(loadConfig({}))).toEqual(defaults);
  });

  describe.each(NUMBERS)('%s', (name) => {
    test.each(['0', '-1', '1.5', '1e3', 'abc', '+5', '0x10', '9007199254740993'])(
      'rejects %s naming the variable',
      (value) => {
        expect(() => loadConfig({ [name]: value })).toThrow(name);
      },
    );

    test.each(['-7391', '73.91', '739e1', 'zq7x'])('does not repeat the value %s', (value) => {
      let message = '';
      try {
        loadConfig({ [name]: value });
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).toContain(name);
      expect(message).not.toContain(value);
    });
  });
});

describe('ASK_SOURCE_TIMEOUT_MS', () => {
  test('#113 AC-5: loadConfig gives 3000 without the variable', () => {
    expect(Object.values(loadConfig({}))).toContain(3000);
  });

  test('#113 AC-5: loadConfig refuses 0 naming only the variable', () => {
    let message = '';
    try {
      loadConfig({ ASK_SOURCE_TIMEOUT_MS: '0' });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('ASK_SOURCE_TIMEOUT_MS');
    const rest = message.replaceAll('ASK_SOURCE_TIMEOUT_MS', '');
    for (const name of ['DATABASE_URL', ...NUMBERS]) expect(rest).not.toContain(name);
  });

  test('#113 AC-5: .env.example lists the variable with its default', () => {
    const example = readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8');
    expect(example.split('\n')).toContain('ASK_SOURCE_TIMEOUT_MS=3000');
  });
});

describe('the issue channel of loadWatchConfig', () => {
  const TOKEN = 'invented-token-for-tests';
  const REPO = 'example-owner/example.repo_1';
  const github = (env: Record<string, string>): unknown =>
    (loadWatchConfig(env) as { github?: unknown }).github;
  const messageOf = (env: Record<string, string>): string => {
    try {
      loadWatchConfig(env);
      return '';
    } catch (error) {
      return (error as Error).message;
    }
  };

  test('#90 AC-2: the repository and the token are returned', () => {
    expect(github({ WATCH_GITHUB_REPO: REPO, WATCH_GITHUB_TOKEN: TOKEN })).toEqual({
      repo: REPO,
      token: TOKEN,
    });
  });

  test('#90 AC-2: without a token the channel is off, and both variables are still read', () => {
    const off: Record<string, string>[] = [{}, { WATCH_GITHUB_TOKEN: '' }, { WATCH_GITHUB_REPO: 'malformed' }];
    for (const env of off) {
      const read = new Set<string>();
      const config = loadWatchConfig(
        new Proxy<Record<string, string>>(env, {
          get: (target, name) => {
            read.add(String(name));
            return target[String(name)];
          },
        }),
      );
      expect(config).not.toHaveProperty('github');
      expect([...read]).toEqual(expect.arrayContaining(['WATCH_GITHUB_REPO', 'WATCH_GITHUB_TOKEN']));
    }
  });

  test.each(['', 'zq7-only', 'zq7/b/c', '/zq7', 'zq7/', 'zq_7/name', 'zq7/.', 'zq7/..', 'zq7/na me', 'zq7/name?x'])(
    '#90 AC-2: with a token the repository "%s" is refused by name, without values',
    (repo) => {
      const message = messageOf({ WATCH_GITHUB_REPO: repo, WATCH_GITHUB_TOKEN: TOKEN });
      expect(message).toContain('WATCH_GITHUB_REPO');
      expect(message).not.toContain(TOKEN);
      if (repo !== '') expect(message).not.toContain(repo);
    },
  );

  test.each(['zq7 x', 'zq7\nx', 'zq7\u00e9x', 'zq7x\t'])(
    '#90 AC-2: the token %j is refused naming its variable only',
    (token) => {
      const message = messageOf({ WATCH_GITHUB_REPO: REPO, WATCH_GITHUB_TOKEN: token });
      expect(message).toContain('WATCH_GITHUB_TOKEN');
      expect(message).not.toContain('zq7');
      expect(message).not.toContain(REPO);
    },
  );

  test('#90 AC-2: loadConfig reads neither variable', () => {
    const env = { WATCH_GITHUB_REPO: 'malformed', WATCH_GITHUB_TOKEN: TOKEN };
    expect(loadConfig(env)).toEqual(loadConfig({}));
    expect(github({ WATCH_GITHUB_REPO: REPO, WATCH_GITHUB_TOKEN: TOKEN })).toBeDefined();
  });
});

describe('the API settings', () => {
  test('#112 AC-1: without API_HOST and API_PORT they are 127.0.0.1 and 8080', () => {
    for (const env of [{}, { API_HOST: '', API_PORT: '' }]) {
      expect(Object.values(loadConfig(env))).toEqual(expect.arrayContaining([API_HOST, 8080]));
    }
  });

  test.each([
    ['0.0.0.0', 1],
    ['::1', 65535],
    // The host is not checked here: `serve` fails when it cannot listen.
    ['not a host', 8081],
  ])('#112 AC-1: the host "%s" and the port %i are used', (host, port) => {
    const config = loadConfig({ API_HOST: host, API_PORT: String(port) });
    expect(Object.values(config)).toEqual(expect.arrayContaining([host, port]));
  });

  test.each(['0', '65536', '70000', '-7391', '73.91', '739e1', 'zq7x', ' 80'])(
    '#112 AC-1: the port "%s" is refused naming the variable and not the value',
    (value) => {
      let message = '';
      try {
        loadConfig({ API_PORT: value });
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).toContain('API_PORT');
      // The range of the message has digits of its own.
      if (value !== '0') expect(message).not.toContain(value);
    },
  );
});

describe('#115: the model settings', () => {
  const messageOf = (env: Record<string, string>): string => {
    try {
      loadLlmConfig(env);
    } catch (error) {
      return (error as Error).message;
    }
    return '';
  };

  test.each(['', '0', '7', '12.5', '0.000001'])('#115 AC-14: the limit "%s" is accepted', (value) => {
    expect(messageOf({ LLM_MONTHLY_LIMIT_EUR: value })).toBe('');
  });

  test.each([
    '',
    'some-model=0.10/0.45,other-model=free',
    ' some-model=0/1 , other-model=1/0 ',
    'vendor/some-model:tag=0.000001/2',
    'a=b=free',
  ])('#115 AC-14: the prices "%s" are accepted', (value) => {
    expect(messageOf({ LLM_PRICES: value })).toBe('');
  });

  test.each(['-7391', '+7391', '7391e1', '7391,5', '7391.1234567', 'zq7x'])(
    '#115 AC-14: the limit "%s" is refused naming the variable and not the value',
    (value) => {
      const message = messageOf({ LLM_MONTHLY_LIMIT_EUR: value });
      expect(message).toContain('LLM_MONTHLY_LIMIT_EUR');
      expect(message).not.toContain(value);
    },
  );

  test.each([
    'zq7',
    'zq7=',
    '=1/2',
    'zq7=7391',
    'zq7=1/2/3',
    'zq7=-7391/2',
    'zq7=+7391/2',
    'zq7=7391e1/2',
    'zq7=1,5/2',
    'zq7=7391.1234567/2',
    'zq7=1/7391.1234567',
    'zq7=0/0',
    'zq7=0.0/0.000000',
    'zq7=1/2,zq7=free',
    'zq7=free,',
    ',zq7=free',
    'zq7=free,,zq8=free',
  ])('#115 AC-14: the prices "%s" are refused naming the variable and not the value', (value) => {
    const message = messageOf({ LLM_PRICES: value });
    expect(message).toContain('LLM_PRICES');
    expect(message).not.toContain(value);
    expect(message).not.toMatch(/zq7|7391/);
  });

  test('#115 AC-14: loadConfig reads neither variable, loadLlmConfig refuses them', () => {
    const env = { LLM_MONTHLY_LIMIT_EUR: 'zq7x', LLM_PRICES: 'zq7x' };
    expect(loadConfig(env)).toEqual(loadConfig({}));
    expect(messageOf(env)).toMatch(/LLM_(MONTHLY_LIMIT_EUR|PRICES)/);
  });
});
