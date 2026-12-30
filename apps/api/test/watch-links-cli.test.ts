// `ventanilla watch links` without a database: what it refuses before it connects, and the URL of a
// request under `--against`.
//
// Contract these tests expect, besides what the Specification of #85 names:
// - `adapters/sources/against.ts` exports `againstUrl(base: URL, url: string): string`.
// - `CliDeps.lookup?: (hostname) => Promise<{ address: string; family: number }[]>` resolves names.
// - A refusal of `--against` or `--as-of` names the option on standard error.
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { runCli, type CliDeps } from '../src/cli.ts';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const BASE = 'http://127.0.0.1:8080';
const AS_OF = '2027-01-10T12:00:00Z';

type Lookup = (hostname: string) => Promise<{ address: string; family: number }[]>;
const addresses =
  (...found: string[]): Lookup =>
  async () =>
    found.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
const unexpected: Lookup = async (hostname) => {
  throw new Error(`no lookup expected: ${hostname}`);
};

// Runs the command with a transport and a `connect` that count their calls.
async function run(
  argv: string[],
  options: { env?: Record<string, string>; lookup?: Lookup; connect?: CliDeps['connect'] } = {},
) {
  let connections = 0;
  let requests = 0;
  const deps = {
    env: options.env ?? {},
    clock: { now: () => new Date(0), sleep: async () => {} },
    lookup: options.lookup ?? unexpected,
    transport: async (): Promise<never> => {
      requests += 1;
      throw new Error('no request expected');
    },
    connect: async (url: string) => {
      connections += 1;
      if (options.connect) return options.connect(url);
      throw new Error('the server is not there');
    },
  };
  const result = await runCli(argv, deps);
  return { ...result, connections, requests };
}

const oneLine = /^[^\n]+\n$/;

// The command got past its checks and failed only at the database.
function expectAccepted(result: Awaited<ReturnType<typeof run>>) {
  expect(result).toMatchObject({ exitCode: 1, connections: 1, requests: 0 });
  expect(result.stderr).toContain('cannot connect to PostgreSQL');
}

function expectRefused(result: Awaited<ReturnType<typeof run>>, named: string) {
  expect(result).toMatchObject({ exitCode: 1, stdout: '', connections: 0, requests: 0 });
  expect(result.stderr).toMatch(oneLine);
  expect(result.stderr).toContain(named);
}

describe('watch links: the command', () => {
  test.each([
    ['an unknown option', ['watch', 'links', '--force']],
    ['an argument', ['watch', 'links', 'now']],
    ['--against without a value', ['watch', 'links', '--against']],
    ['half the command', ['watch']],
  ])('#85 AC-1: %s ends with exit code 1 and the usage, which lists it', async (_, argv) => {
    const result = await run(argv);
    expectRefused(result, 'watch links');
    expect(result.stderr).toMatch(/usage/i);
  });

  test('#85 AC-1: no connection to the database ends with exit code 1 and one line', async () => {
    const result = await run(['watch', 'links']);
    expectAccepted(result);
    expect(result.stderr).toMatch(oneLine);
  });

  test('#85 AC-1: a storage error ends with exit code 1, one line, and closes', async () => {
    let closed = 0;
    const fail = async (): Promise<never> => {
      throw new Error('storage down');
    };
    const result = await run(['watch', 'links'], {
      connect: async () => ({
        db: { query: fail, exec: fail, transaction: fail, session: fail },
        close: async () => {
          closed += 1;
        },
      }),
    });
    expect(result).toMatchObject({ exitCode: 1, requests: 0 });
    expect(result.stderr).toMatch(oneLine);
    expect(result.stderr).toContain('storage down');
    expect(closed).toBe(1);
  });
});

describe('watch links: --against', () => {
  test.each([
    ['an IPv4 loopback address', 'http://127.0.0.1:8080'],
    ['another IPv4 loopback address', 'https://127.1.2.3'],
    ['an IPv6 loopback address', 'http://[::1]:8080'],
  ])('#85 AC-2: %s is accepted and not resolved', async (_, base) => {
    expectAccepted(await run(['watch', 'links', '--against', base]));
  });

  test('#85 AC-2: a name whose addresses are all loopback is accepted', async () => {
    const asked: string[] = [];
    const lookup: Lookup = async (hostname) => {
      asked.push(hostname);
      return addresses('127.0.0.1', '::1')(hostname);
    };
    expectAccepted(await run(['watch', 'links', '--against', 'http://sim.test:8080'], { lookup }));
    expect(asked).toEqual(['sim.test']);
  });

  test.each(['http://192.0.2.1', 'http://0.0.0.0:8080', 'http://[2001:db8::1]:8080'])(
    '#85 AC-2: the refused address %s ends with exit code 1 and no request',
    async (base) => {
      expectRefused(await run(['watch', 'links', '--against', base]), '--against');
    },
  );

  test.each([
    ['another address', addresses('192.0.2.1')],
    ['loopback and another address', addresses('127.0.0.1', '192.0.2.1')],
    ['no address', addresses()],
    [
      'nothing: it does not resolve',
      async (): Promise<never> => {
        throw Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' });
      },
    ],
  ])('#85 AC-2: a refused name, which resolves to %s', async (_, lookup) => {
    const result = await run(['watch', 'links', '--against', 'http://sim.test'], { lookup });
    expectRefused(result, '--against');
  });

  test.each([
    'not a url',
    '127.0.0.1:8080',
    'ftp://127.0.0.1',
    'file:///srv',
    'http://user@127.0.0.1',
    'http://user:word@127.0.0.1',
    'http://127.0.0.1/?a=1',
    'http://127.0.0.1/#part',
  ])('#85 AC-2: the refused base %s', async (base) => {
    expectRefused(await run(['watch', 'links', '--against', base]), '--against');
  });

  test.each([
    [BASE, 'https://pages.example/a', `${BASE}/pages.example/a`],
    [BASE, 'https://pages.example/robots.txt', `${BASE}/pages.example/robots.txt`],
    [`${BASE}/`, 'https://pages.example/', `${BASE}/pages.example/`],
    ['http://[::1]:8080', 'https://pages.example/a/b.php?id=X-1', 'http://[::1]:8080/pages.example/a/b.php?id=X-1'],
    [BASE, 'https://pages.example/a%2C+b/c?q=%2C+d', `${BASE}/pages.example/a%2C+b/c?q=%2C+d`],
  ])('#85 AC-2: the form of the request under %s for %s', async (base, url, expected) => {
    const { againstUrl } = await import('../src/adapters/sources/against.ts');
    expect(againstUrl(new URL(base), url)).toBe(expected);
  });
});

describe('watch links: --as-of', () => {
  test.each([AS_OF, '2027-01-10T13:00:00+01:00', '2027-01-10T12:00:00.000Z'])(
    '#85 AC-3: %s is accepted with --against',
    async (time) => {
      expectAccepted(await run(['watch', 'links', '--against', BASE, '--as-of', time]));
    },
  );

  test('#85 AC-3: without --against it ends with exit code 1 and no request', async () => {
    expectRefused(await run(['watch', 'links', '--as-of', AS_OF]), '--as-of');
  });

  test.each([
    'yesterday',
    '2027-01-10',
    '2027-01-10T12:00:00',
    '2027-13-10T12:00:00Z',
    '2027-02-30T12:00:00Z',
    '12:00:00Z',
  ])('#85 AC-3: %s is not a valid ISO time', async (time) => {
    const result = await run(['watch', 'links', '--against', BASE, '--as-of', time]);
    expectRefused(result, '--as-of');
  });
});

describe('watch links: the report directory', () => {
  test.each([
    ['with --against', ['watch', 'links', '--against', BASE]],
    ['without it', ['watch', 'links']],
  ])('#85 AC-9: a WATCH_REPORT_DIR inside the clone is refused, %s', async (_, argv) => {
    const env = { WATCH_REPORT_DIR: join(ROOT, 'reports-never-made') };
    expectRefused(await run(argv, { env }), 'WATCH_REPORT_DIR');
  });
});

describe('watch links: the time of the daily run', () => {
  test('#87 AC-9: a malformed WATCH_DAILY_AT is refused', async () => {
    const env = { WATCH_DAILY_AT: '25:00' };
    expectRefused(await run(['watch', 'links'], { env }), 'WATCH_DAILY_AT');
  });
});
