import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createMemoryHostAccess } from '../src/adapters/memory/host-access.ts';
import { createFetcher } from '../src/adapters/sources/fetch-source.ts';
import { transport } from '../src/adapters/sources/transport.ts';
import { loadConfig, type ClockPort } from '../src/index.ts';
import { START } from './fetcher-fakes.ts';

// The only tests that open a socket, always to a server of their own on the loopback interface.
let server: Server;
let base: string;
const seen: { path: string; headers: IncomingHttpHeaders }[] = [];

const listen = (target: Server): Promise<number> =>
  new Promise((resolve) => {
    target.listen(0, '127.0.0.1', () => resolve((target.address() as AddressInfo).port));
  });

beforeAll(async () => {
  server = createServer((request, response) => {
    const path = request.url ?? '';
    seen.push({ path, headers: request.headers });
    if (path === '/moved') {
      response.writeHead(302, { location: '/plain', 'set-cookie': 'id=1' }).end();
    } else if (path === '/gzip') {
      response.writeHead(200, { 'content-encoding': 'gzip' });
      response.end(gzipSync(Buffer.alloc(100_000, 'a')));
    } else if (path === '/stall') {
      response.writeHead(200).write('half');
    } else if (path === '/silent') {
      // never answers
    } else if (path === '/robots.txt') {
      response.writeHead(404).end();
    } else {
      response.writeHead(200, { 'content-type': 'text/plain' }).end('hello');
    }
  });
  base = `http://127.0.0.1:${await listen(server)}`;
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

const get = (path: string, signal = new AbortController().signal) =>
  transport(`${base}${path}`, { headers: { 'user-agent': 'test-agent' }, signal });

const read = async (body: AsyncIterable<Uint8Array>): Promise<string> => {
  const chunks: Uint8Array[] = [];
  for await (const chunk of body) chunks.push(chunk);
  return Buffer.concat(chunks).toString();
};

// Time stands still: a wait of nothing ends, and the deadline never comes by itself.
const stillClock: ClockPort = {
  now: () => new Date(START),
  sleep: (ms, signal) =>
    ms <= 0
      ? Promise.resolve()
      : new Promise((_, reject) => {
          signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
        }),
};

// The fetcher over the real transport; `origin` stands in for the declared https host.
const fetchFrom = (origin: string, maxBytes = '5242880') =>
  createFetcher({
    transport: (url, options) => transport(url.replace('https://pages.example', origin), options),
    clock: stillClock,
    hosts: createMemoryHostAccess(),
    allowedHosts: async () => new Set(['pages.example']),
    config: loadConfig({ SOURCE_MAX_BYTES: maxBytes }),
  });

describe('AC-8: the transport on a loopback server', () => {
  test('AC-8: gives status, headers and body, and sends the headers it is given', async () => {
    const response = await get('/plain');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/plain');
    expect(await read(response.body)).toBe('hello');
    expect(seen.at(-1)?.headers['user-agent']).toBe('test-agent');
  });

  test('AC-1: does not follow a redirect and keeps no cookie', async () => {
    seen.length = 0;
    const response = await get('/moved');
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/plain');
    await read(response.body);
    await read((await get('/plain')).body);
    expect(seen.map((request) => request.path)).toEqual(['/moved', '/plain']);
    expect(seen[1]?.headers.cookie).toBeUndefined();
  });

  test('AC-8: an abort ends a request with no answer', async () => {
    const controller = new AbortController();
    const pending = get('/silent', controller.signal);
    controller.abort();
    await expect(pending).rejects.toThrow();
  });

  test('AC-8: an abort ends a body that stalls', async () => {
    const controller = new AbortController();
    const response = await get('/stall', controller.signal);
    const pending = read(response.body);
    controller.abort();
    await expect(pending).rejects.toThrow();
  });

  test('AC-6: the body is decompressed', async () => {
    expect((await read((await get('/gzip')).body)).length).toBe(100_000);
  });

  test('AC-6: the limit counts decompressed bytes', async () => {
    const result = await fetchFrom(base, '10000')('https://pages.example/gzip');
    expect(result).toMatchObject({ ok: false, code: 'too_large' });
  });

  test('AC-7: a refused connection is unavailable', async () => {
    const closed = createServer();
    const port = await listen(closed);
    await new Promise((resolve) => closed.close(resolve));
    const result = await fetchFrom(`http://127.0.0.1:${port}`)('https://pages.example/a');
    expect(result).toMatchObject({ ok: false, code: 'unavailable' });
  });

  test('AC-7: a TLS error is unavailable', async () => {
    const tls = base.replace('http:', 'https:');
    const result = await fetchFrom(tls)('https://pages.example/a');
    expect(result).toMatchObject({ ok: false, code: 'unavailable' });
  });
});
