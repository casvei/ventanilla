import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type AddressInfo, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGraph } from '@ventanilla/graph-schema';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { runCli } from '../src/cli.ts';
import type { Db } from '../src/index.ts';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const ENTRY = join(ROOT, 'apps/api/bin/ventanilla.ts');
const STACK = /\n\s+at /;

let tmp: string;
let invalid: string;
let missing: string;

beforeAll(async () => {
  tmp = mkdtempSync(join(tmpdir(), 'ventanilla-cli-'));
  invalid = join(tmp, 'invalid');
  missing = join(tmp, 'missing');
  cpSync(join(ROOT, 'graph'), invalid, { recursive: true });
  writeFileSync(join(invalid, 'broken.yaml'), 'nodes: 3\n');
  if ((await loadGraph(invalid)).ok) throw new Error('the invalid graph is valid');
});

afterAll(() => {
  rmSync(tmp, { recursive: true, force: true });
});

const noTransport = async (): Promise<never> => {
  throw new Error('no request expected');
};

// Runs the command with a `connect` that only counts its calls.
async function run(argv: string[]) {
  let connections = 0;
  const result = await runCli(argv, {
    transport: noTransport,
    env: {},
    clock: { now: () => new Date(0), sleep: async () => {} },
    connect: async () => {
      connections += 1;
      throw new Error('no connection expected');
    },
  });
  return { ...result, connections };
}

const lines = (text: string): string[] => text.split('\n').filter((line) => line !== '');

describe('AC-2: refusals', () => {
  test('an invalid graph names the validate command', async () => {
    const result = await run(['graph', 'load', '--graph', invalid]);
    expect(result).toMatchObject({ exitCode: 1, stdout: '', connections: 0 });
    expect(lines(result.stderr)).toHaveLength(1);
    expect(result.stderr).toContain(`pnpm graph validate ${invalid}`);
  });

  test('a missing directory', async () => {
    const result = await run(['graph', 'load', '--graph', missing]);
    expect(result).toMatchObject({ exitCode: 1, stdout: '', connections: 0 });
    expect(lines(result.stderr)).toHaveLength(1);
    expect(result.stderr).toContain(missing);
    expect(result.stderr).not.toMatch(STACK);
  });

  test.each([
    ['no command', []],
    ['an unknown command', ['bogus']],
    ['half a command', ['graph']],
    ['an unknown subcommand', ['graph', 'drop']],
    ['a name every object has', ['constructor']],
    ['an unknown option', ['graph', 'load', '--force']],
    ['--graph without a directory', ['graph', 'load', '--graph']],
    ['AC-6: read-source without an id', ['read-source']],
    ['AC-6: read-source with two ids', ['read-source', 'a', 'b']],
    ['AC-4: db:audit with an argument', ['db:audit', 'now']],
  ])('%s prints the usage', async (_, argv) => {
    const result = await run(argv);
    expect(result).toMatchObject({ exitCode: 1, stdout: '', connections: 0 });
    expect(result.stderr).toMatch(/usage/i);
    expect(result.stderr).toContain('graph load');
    expect(result.stderr).toContain('read-source');
    expect(result.stderr).toContain('db:audit');
    expect(result.stderr).not.toMatch(STACK);
  });
});

describe('#87: the usage', () => {
  test.each([
    ['#87 AC-9: a bare watch', ['watch']],
    ['#87 AC-9: watch daily with an argument', ['watch', 'daily', 'now']],
    ['#87 AC-9: watch daily with an option', ['watch', 'daily', '--date', '2027-01-10']],
  ])('%s prints the usage, which lists watch daily', async (_, argv) => {
    const result = await run(argv);
    expect(result).toMatchObject({ exitCode: 1, stdout: '', connections: 0 });
    expect(lines(result.stderr)).toHaveLength(1);
    expect(result.stderr).toContain('pnpm ventanilla watch daily');
    expect(result.stderr).toContain('pnpm ventanilla watch status');
  });
});

describe('AC-1: what was opened is closed', () => {
  test('also when the migration fails', async () => {
    let closed = 0;
    const fail = async (): Promise<never> => {
      throw new Error('permission denied for schema public');
    };
    const db: Db = { query: fail, exec: fail, transaction: fail, session: fail };
    const result = await runCli(['graph', 'load'], {
      transport: noTransport,
      env: {},
      clock: { now: () => new Date(0), sleep: async () => {} },
      connect: async () => ({
        db,
        close: async () => {
          closed += 1;
        },
      }),
    });
    expect(result).toMatchObject({ exitCode: 1, stdout: '' });
    expect(lines(result.stderr)).toHaveLength(1);
    expect(result.stderr).not.toMatch(STACK);
    expect(closed).toBe(1);
  });
});

// Runs the real entry point, from a directory outside the repository.
function entry(args: string[], env: Record<string, string> = {}) {
  return new Promise<{ exitCode: number | null; stdout: string; stderr: string }>((done, fail) => {
    const child = spawn(process.execPath, [ENTRY, ...args], {
      cwd: tmp,
      env: { PATH: process.env.PATH, NO_COLOR: '1', ...env },
      timeout: 20_000,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('error', fail);
    child.on('close', (exitCode) => done({ exitCode, stdout, stderr }));
  });
}

// The answer of a PostgreSQL server that rejects the password.
function wrongPassword(): Buffer {
  const body = Buffer.from('SFATAL\0VFATAL\0C28P01\0Mpassword authentication failed\0\0');
  const head = Buffer.alloc(5);
  head.write('E');
  head.writeInt32BE(body.length + 4, 1);
  return Buffer.concat([head, body]);
}

// A server that closes the first `closing` connections before it is ready, then rejects the password.
async function fakeServer(closing: number) {
  let connections = 0;
  const server = createServer((socket: Socket) => {
    connections += 1;
    const ready = connections > closing;
    socket.on('error', () => {});
    socket.once('data', () => (ready ? socket.end(wrongPassword()) : socket.end()));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  return {
    port,
    url: `postgres://someone:s3cretpw@127.0.0.1:${port}/inventory`,
    connections: () => connections,
    close: () => new Promise((done) => server.close(done)),
  };
}

describe('AC-2: the entry point', () => {
  test('pnpm ventanilla runs it', () => {
    const { scripts } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    expect(scripts.ventanilla).toBe('node apps/api/bin/ventanilla.ts');
  });

  test('writes the usage to stderr and exits 1', async () => {
    const result = await entry(['bogus']);
    expect(result).toMatchObject({ exitCode: 1, stdout: '' });
    expect(result.stderr).toMatch(/usage/i);
  });
});

describe('AC-4: the entry point with its real connection', () => {
  test.each([
    ['at once for a wrong password', 0],
    ['after connections closed before the server was ready', 2],
  ])('fails %s', async (_, closing) => {
    const server = await fakeServer(closing);
    try {
      const result = await entry(['graph', 'load'], { DATABASE_URL: server.url });
      expect(result).toMatchObject({ exitCode: 1, stdout: '' });
      expect(server.connections()).toBe(closing + 1);
      expect(lines(result.stderr)).toHaveLength(1);
      for (const part of ['127.0.0.1', String(server.port), 'inventory']) {
        expect(result.stderr).toContain(part);
      }
      expect(result.stderr).not.toContain('s3cretpw');
      expect(result.stderr).not.toMatch(STACK);
    } finally {
      await server.close();
    }
  });
});

// A database that answers every statement with no rows, until it is broken.
function fakeDb() {
  const state = { broken: false };
  const answer = async () => {
    if (state.broken) throw new Error('the database is gone');
    return { rows: [] };
  };
  const db: Db = {
    query: answer,
    exec: async () => void (await answer()),
    transaction: (run) => run(db),
    session: (run) => run(answer),
  };
  return { db, state };
}

// A port that was free a moment ago.
async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  await new Promise((done) => server.close(done));
  return port;
}

function serve(env: Record<string, string>) {
  const { db, state } = fakeDb();
  const stop = new AbortController();
  const seen = { connections: 0, closed: 0, printed: '' };
  let listening!: () => void;
  const printed = new Promise<void>((done) => (listening = done));
  const result = runCli(['serve'], {
    transport: noTransport,
    env,
    clock: {
      now: () => new Date(0),
      // No time passes: a wait ends only when it is cancelled.
      sleep: (_, signal) =>
        new Promise<void>((_done, fail) => {
          signal?.addEventListener('abort', () => fail(signal.reason), { once: true });
        }),
    },
    connect: async () => {
      seen.connections += 1;
      return {
        db,
        close: async () => {
          seen.closed += 1;
        },
      };
    },
    service: {
      print: ({ stdout, stderr }) => {
        seen.printed += stdout + stderr;
        listening();
      },
      stopSignal: () => stop.signal,
    },
  });
  return { result, printed, stop, seen, state };
}

describe('serve', () => {
  test.each(['0', '65536', 'zq7x'])(
    '#112 AC-1: the port "%s" ends serve before it connects',
    async (value) => {
      const { result, stop, seen } = serve({ API_PORT: value });
      stop.abort();
      const output = await result;
      expect(output).toMatchObject({ exitCode: 1, stdout: '' });
      expect(output.stderr).toContain('API_PORT');
      if (value !== '0') expect(output.stderr).not.toContain(value);
      expect(seen).toMatchObject({ connections: 0, printed: '' });
    },
  );

  test('#112 AC-1: serve answers at its address until it is stopped, then exits 0', async () => {
    const port = await freePort();
    const { result, printed, stop, seen, state } = serve({
      API_HOST: '127.0.0.1',
      API_PORT: String(port),
    });
    try {
      // Ends the wait also when the command ends without listening.
      await Promise.race([
        printed,
        result.then((output) => Promise.reject(new Error(`serve ended: ${output.stderr}`))),
      ]);
      expect(seen.printed).toBe(`Listening on http://127.0.0.1:${port}\n`);

      const health = await fetch(`http://127.0.0.1:${port}/health`);
      expect(health.status).toBe(200);
      expect(await health.json()).toEqual({ status: 'ok' });
      state.broken = true;
      const down = await fetch(`http://127.0.0.1:${port}/health`);
      expect(down.status).toBe(503);
      await down.arrayBuffer();
      expect(seen.closed).toBe(0);
    } finally {
      stop.abort();
    }
    expect(await result).toEqual({ exitCode: 0, stdout: '', stderr: '' });
    expect(seen).toMatchObject({ connections: 1, closed: 1 });
    expect(seen.printed).toBe(`Listening on http://127.0.0.1:${port}\n`);
  });

  test('#112 AC-1: an address in use ends serve with the error code of the system', async () => {
    const taken = createServer();
    await new Promise<void>((done) => taken.listen(0, '127.0.0.1', done));
    const { port } = taken.address() as AddressInfo;
    try {
      const { result, seen } = serve({ API_PORT: String(port) });
      const output = await result;
      expect(output).toMatchObject({ exitCode: 1, stdout: '' });
      expect(output.stderr).toContain('EADDRINUSE');
      expect(seen).toMatchObject({ closed: 1, printed: '' });
    } finally {
      await new Promise((done) => taken.close(done));
    }
  });
});
