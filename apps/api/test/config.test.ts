import { afterEach, describe, expect, test, vi } from 'vitest';
import { loadConfig, type Config } from '../src/index.ts';

const DATABASE_URL = 'postgres://ventanilla:ventanilla@localhost:55432/ventanilla';
const DEFAULTS = {
  SOURCE_CACHE_TTL_SECONDS: 21600,
  SOURCE_TIMEOUT_MS: 10000,
  SOURCE_MIN_INTERVAL_MS: 1000,
  SOURCE_MAX_BYTES: 5242880,
};
const NUMBERS = Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[];

// The Specification names the variables but not the fields of Config, so values are compared.
const values = (config: Config): string[] => Object.values(config).map((v) => JSON.stringify(v)).sort();
const expected = (url: string, numbers: number[]): string[] =>
  [url, ...numbers].map((v) => JSON.stringify(v)).sort();
const defaults = expected(DATABASE_URL, Object.values(DEFAULTS));

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('AC-5: loadConfig', () => {
  test('returns the five defaults for missing variables', () => {
    expect(values(loadConfig({}))).toEqual(defaults);
  });

  test('returns the five defaults for empty variables', () => {
    const env = Object.fromEntries(['DATABASE_URL', ...NUMBERS].map((name) => [name, '']));
    expect(values(loadConfig(env))).toEqual(defaults);
  });

  test('returns the five values of the object', () => {
    const config = loadConfig({
      DATABASE_URL: 'postgres://u:p@db:5432/other',
      SOURCE_CACHE_TTL_SECONDS: '11',
      SOURCE_TIMEOUT_MS: '22',
      SOURCE_MIN_INTERVAL_MS: '33',
      SOURCE_MAX_BYTES: String(Number.MAX_SAFE_INTEGER),
    });
    expect(values(config)).toEqual(
      expected('postgres://u:p@db:5432/other', [11, 22, 33, Number.MAX_SAFE_INTEGER]),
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
