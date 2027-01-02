// Acceptance tests of #112: health, search and graph over HTTP.
//
// The server these tests expect, in `src/http/server.ts`:
//
//   startServer({ host, port, graph, search, checkDatabase, clock, signal }):
//     Promise<{ port: number; done: Promise<void> }>
//
// - It resolves once connections are accepted, with the port it got (port 0 takes a free one),
//   and rejects when it cannot listen.
// - `checkDatabase(): Promise<unknown>` resolves when the database answers and rejects when not.
// - Aborting `signal` stops the server; `done` resolves once it has ended.
import { readFileSync } from 'node:fs';
import { Agent, request, type IncomingHttpHeaders } from 'node:http';
import { connect, type Socket } from 'node:net';
import { fileURLToPath } from 'node:url';
import { loadGraph, parseVocabulary, type ModelEdge, type ModelNode } from '@ventanilla/graph-schema';
import type { PathGraph } from '@ventanilla/path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  createMemoryGraph,
  createMemoryObservations,
  createMemorySearch,
  type ClockPort,
  type GraphPort,
  type SearchOptions,
  type SearchPort,
} from '../src/index.ts';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const MARKER = 'zq7marker';
const LIMIT = 16384;

// A JSON value that the tests read freely.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

// --- graph ---

const vocabulary = parseVocabulary(readFileSync(`${ROOT}graph/vocabulary.yaml`, 'utf8'));
if (!vocabulary.ok) throw new Error('the vocabulary does not parse');
const DIRECTIONS = Object.fromEntries(
  vocabulary.registry.relation_types.map((type) => [type.name, type.propagation]),
);

async function repositoryGraph(): Promise<PathGraph> {
  const loaded = await loadGraph(`${ROOT}graph`);
  if (!loaded.ok || !vocabulary.ok) throw new Error('the repository graph does not load');
  return { ...loaded.model, graph_version: vocabulary.registry.graph_version };
}

async function world(graphData?: PathGraph) {
  const data = graphData ?? (await repositoryGraph());
  const graph = createMemoryGraph();
  await graph.loadGraph(data, DIRECTIONS);
  return { data, graph, search: createMemorySearch(graph) };
}

const node = (id: string, type: string, extra: Record<string, unknown> = {}): ModelNode => ({
  id,
  type,
  title: `Title of ${id}`,
  description: `Description of ${id}`,
  url: `https://pages.example/${id}`,
  locator: 'page',
  scope: 'state',
  status: 'ok',
  ...extra,
});

const summary = (found: ModelNode) => ({
  id: found.id,
  type: found.type,
  title: found.title,
  url: found.url,
  status: found.status,
  last_verified: found.last_verified ?? null,
});

// --- server ---

function manualClock() {
  let now = Date.parse('2027-01-02T12:00:00.000Z');
  const timers = new Set<{ at: number; fire: () => void }>();
  const clock: ClockPort = {
    now: () => new Date(now),
    sleep: (ms, signal) =>
      new Promise<void>((resolve, reject) => {
        if (signal?.aborted) return reject(signal.reason);
        const timer = { at: now + ms, fire: resolve };
        timers.add(timer);
        signal?.addEventListener(
          'abort',
          () => {
            timers.delete(timer);
            reject(signal.reason);
          },
          { once: true },
        );
      }),
  };
  return {
    clock,
    pending: () => timers.size,
    advance(ms: number) {
      now += ms;
      for (const timer of [...timers]) {
        if (timer.at > now) continue;
        timers.delete(timer);
        timer.fire();
      }
    },
  };
}

interface Options {
  graph: GraphPort;
  search: SearchPort;
  checkDatabase?: () => Promise<unknown>;
  clock?: ClockPort;
}

const running: { stop: AbortController; done: Promise<void> }[] = [];
const releases: (() => void)[] = [];
const sockets: Socket[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  for (const release of releases.splice(0)) release();
  for (const socket of sockets.splice(0)) socket.destroy();
  for (const { stop, done } of running.splice(0)) {
    stop.abort();
    await done;
  }
});

async function start({ graph, search, checkDatabase = async () => {}, clock }: Options) {
  const { startServer } = await import('../src/http/server.ts');
  const stop = new AbortController();
  const { port, done } = await startServer({
    host: '127.0.0.1',
    port: 0,
    graph,
    search,
    checkDatabase,
    clock: clock ?? manualClock().clock,
    signal: stop.signal,
  });
  running.push({ stop, done });
  return { port, stop, done };
}

interface Reply {
  status: number;
  headers: IncomingHttpHeaders;
  text: string;
  body: Json;
}

interface Request {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

// Sends the path exactly as written, on a connection that asks to be kept alive.
function send(port: number, path: string, { method = 'GET', headers = {}, body }: Request = {}) {
  const agent = new Agent({ keepAlive: true });
  return new Promise<Reply>((resolve, reject) => {
    let answered = false;
    const outgoing = request({ host: '127.0.0.1', port, path, method, headers, agent }, (res) => {
      answered = true;
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => (text += chunk));
      res.on('error', reject);
      res.on('end', () => {
        agent.destroy();
        resolve({
          status: res.statusCode!,
          headers: res.headers,
          text,
          body: text === '' ? undefined : JSON.parse(text),
        });
      });
    });
    // A server that refuses a body may close before all of it is written.
    outgoing.on('error', (error) => {
      if (!answered) reject(error);
    });
    outgoing.end(body);
  });
}

const withLength = (size: number, method = 'GET'): Request => ({
  method,
  headers: { 'content-length': String(size) },
  body: 'x'.repeat(size),
});

const chunked = (size: number, method = 'GET'): Request => ({
  method,
  headers: { 'transfer-encoding': 'chunked' },
  body: 'x'.repeat(size),
});

function assertError(reply: Reply, status: number, code: string, context = '') {
  expect(reply.status, context).toBe(status);
  expect(reply.headers['content-type'], context).toMatch(/application\/json/);
  expect(reply.body, context).toEqual({ error: { code, message: expect.any(String) } });
  expect(reply.body.error.message, context).not.toBe('');
}

const subgraphPath = (id: string) => `/graph/procedures/${id}/subgraph`;
const PROCEDURE = 'used-car-transfer';
const ROUTES = ['/health', '/search?q=coche', '/graph/life-events', subgraphPath(PROCEDURE)];

// Ports that throw an error with the marker.
function failing(graph: GraphPort) {
  const fail = async (): Promise<never> => {
    throw new Error(`${MARKER} connection refused`);
  };
  return {
    graph: { ...graph, getNode: fail, neighbors: fail, subgraph: fail, statusOf: fail, nodesOfType: fail },
    search: { search: fail },
  };
}

const gate = () => {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => (open = resolve));
  releases.push(open);
  return { open, opened };
};

const turn = () => new Promise<void>((resolve) => setImmediate(resolve));

// --- AC-2 ---

describe('the routes', () => {
  test('#112 AC-2: /health is 200 when the database check succeeds, with its timer cancelled', async () => {
    const time = manualClock();
    const { port } = await start({ ...(await world()), clock: time.clock });
    const reply = await send(port, '/health');
    expect(reply.status).toBe(200);
    expect(reply.headers['content-type']).toMatch(/application\/json/);
    expect(reply.body).toEqual({ status: 'ok' });
    expect(time.pending()).toBe(0);
  });

  test('#112 AC-2: /health is 503 when the database check fails, without the reason', async () => {
    const { port } = await start({
      ...(await world()),
      checkDatabase: async () => {
        throw new Error(MARKER);
      },
    });
    const reply = await send(port, '/health');
    expect(reply.status).toBe(503);
    expect(reply.body).toEqual({ status: 'unavailable' });
  });

  test('#112 AC-2: /health is 503 when the database check has not ended after 2 seconds', async () => {
    const time = manualClock();
    const entered = gate();
    const { port } = await start({
      ...(await world()),
      clock: time.clock,
      checkDatabase: () => {
        entered.open();
        return new Promise(() => {});
      },
    });
    const reply = send(port, '/health');
    await entered.opened;
    await turn();
    time.advance(1999);
    expect(time.pending()).toBe(1);
    time.advance(1);
    expect(await reply).toMatchObject({ status: 503, body: { status: 'unavailable' } });
  });

  test('#112 AC-2: /search gives at most n nodes of any type, in the order of the port', async () => {
    const { graph, search } = await world();
    const before = await search.search('coche', { limit: 20 });
    const observed = before.find((hit) => hit.node.status === 'ok')!.node;
    await createMemoryObservations(graph).record({
      node: observed.id,
      pointer: { url: observed.url as string, locator: observed.locator as string },
      status: 'needs_review',
      cause: 'zone_missing',
      reason: 'zone_missing',
      observed_at: new Date('2027-01-02T00:00:00.000Z'),
    });
    const calls: { query: string; options: SearchOptions }[] = [];
    const { port } = await start({
      graph,
      search: {
        search: (query, options) => {
          calls.push({ query, options });
          return search.search(query, options);
        },
      },
    });

    const reply = await send(port, '/search?q=coche&limit=20');
    const hits = await search.search('coche', { limit: 20 });
    expect(reply.status).toBe(200);
    expect(reply.body).toEqual({ nodes: hits.map((hit) => summary(hit.node)) });
    expect(new Set(hits.map((hit) => hit.node.type)).size).toBeGreaterThan(1);
    expect(reply.body.nodes.find((n: Json) => n.id === observed.id).status).toBe('needs_review');
    expect(calls).toEqual([{ query: 'coche', options: { limit: 20 } }]);

    const two = await send(port, '/search?q=coche&limit=2');
    expect(two.body).toEqual({ nodes: hits.slice(0, 2).map((hit) => summary(hit.node)) });
  });

  test('#112 AC-2: /search decodes the words of q', async () => {
    const queries: string[] = [];
    const { graph } = await world();
    const { port } = await start({
      graph,
      search: { search: async (query) => (queries.push(query), []) },
    });
    await send(port, `/search?q=${encodeURIComponent('cambio de titular: año & más?')}`);
    expect(queries).toEqual(['cambio de titular: año & más?']);
  });

  test('#112 AC-2: /graph/life-events gives every life event with its procedures', async () => {
    const { data, graph, search } = await world();
    const { port } = await start({ graph, search });
    const expected = [];
    for (const event of data.nodes.filter((n) => n.type === 'LifeEvent')) {
      const found = await graph.neighbors(event.id, 'involves');
      expected.push({
        ...summary((await graph.getNode(event.id))!),
        procedures: found.map((neighbor) => summary(neighbor.node)),
      });
    }
    expect(expected.length).toBeGreaterThan(1);
    const reply = await send(port, '/graph/life-events');
    expect(reply.status).toBe(200);
    expect(reply.body).toEqual({ life_events: expected });
  });

  test('#112 AC-2: life events keep the load order and procedures the order of the relations', async () => {
    const edge = (from: string, type: string, to: string): ModelEdge => ({ from, type, to });
    const nodes = [
      node('z-event', 'LifeEvent', { last_verified: '2027-01-01' }),
      node('a-proc', 'Procedure'),
      node('b-proc', 'Procedure', { status: 'withdrawn' }),
      node('a-event', 'LifeEvent'),
    ];
    const { graph, search } = await world({
      graph_version: '1.0.0',
      nodes,
      edges: [edge('z-event', 'involves', 'b-proc'), edge('z-event', 'involves', 'a-proc')],
      variables: [],
    });
    const { port } = await start({ graph, search });
    const [z, a, b, empty] = nodes.map(summary);
    const reply = await send(port, '/graph/life-events');
    expect(reply.body).toEqual({
      life_events: [
        { ...z, procedures: [b, a] },
        { ...empty, procedures: [] },
      ],
    });
  });

  test('#112 AC-2: the subgraph of every procedure is the one of the graph port', async () => {
    const { data, graph, search } = await world();
    const { port } = await start({ graph, search });
    const procedures = data.nodes.filter((n) => n.type === 'Procedure');
    expect(procedures.length).toBeGreaterThan(1);
    for (const { id } of procedures) {
      const reply = await send(port, subgraphPath(id));
      expect(reply.status, id).toBe(200);
      expect(reply.body, id).toEqual(await graph.subgraph(id));
    }
  });
});

// --- AC-3 ---

describe('the errors', () => {
  test('#112 AC-3: an unknown path is not_found with any method', async () => {
    const { port } = await start(await world());
    for (const method of ['GET', 'POST', 'DELETE', 'OPTIONS']) {
      for (const path of [`/${MARKER}?q=${MARKER}`, '//', '/', '/graph', '/graph/procedures/x']) {
        const reply = await send(port, path, { method });
        assertError(reply, 404, 'not_found', `${method} ${path}`);
        expect(reply.text).not.toContain(MARKER);
      }
    }
  });

  test('#112 AC-3: a known path with another method is method_not_allowed and names GET', async () => {
    const { port } = await start(await world());
    for (const path of ROUTES) {
      for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
        const reply = await send(port, path, { method });
        assertError(reply, 405, 'method_not_allowed', `${method} ${path}`);
        expect(reply.headers.allow).toBe('GET');
      }
      const head = await send(port, path, { method: 'HEAD' });
      expect(head).toMatchObject({ status: 405, text: '' });
    }
    const marked = await send(port, `/search?q=${MARKER}`, { method: 'POST', body: MARKER });
    expect(marked.text).not.toContain(MARKER);
  });

  test.each([
    ['with Content-Length', withLength],
    ['chunked', chunked],
  ])('#112 AC-3: a body over 16 KiB %s is too_large and closes', async (_, shape) => {
    const { port } = await start(await world());
    for (const path of ROUTES) {
      const over = await send(port, path, shape(LIMIT + 1));
      assertError(over, 413, 'too_large', path);
      expect(over.headers.connection, path).toBe('close');
      const within = await send(port, path, shape(LIMIT));
      expect(within.status, path).toBe(200);
      expect(within.headers.connection, path).not.toBe('close');
    }
  });

  test('#112 AC-3: the checks go path encoding, path, method, body size, parameters', async () => {
    const { port } = await start(await world());
    assertError(await send(port, '/nowhere%zz', { method: 'POST' }), 400, 'invalid_request');
    assertError(await send(port, '/nowhere', withLength(LIMIT + 1, 'POST')), 404, 'not_found');
    assertError(await send(port, '/search', withLength(LIMIT + 1, 'POST')), 405, 'method_not_allowed');
    assertError(await send(port, '/search', withLength(LIMIT + 1)), 413, 'too_large');
  });

  test('#112 AC-3: a port that throws is internal, with nothing from the error', async () => {
    const { graph } = await world();
    const { port } = await start(failing(graph));
    for (const path of [`/search?q=${MARKER}`, '/graph/life-events', subgraphPath(MARKER)]) {
      const reply = await send(port, path);
      assertError(reply, 500, 'internal', path);
      expect(reply.text).not.toContain(MARKER);
      expect(reply.text).not.toContain('refused');
    }
  });

  test('#112 AC-3: no error repeats the input', async () => {
    const { port } = await start(await world());
    const replies = [
      await send(port, `/${MARKER}`),
      await send(port, `/search?q=${MARKER}&limit=${MARKER}`),
      await send(port, `/search?q=${MARKER}&q=${MARKER}`),
      await send(port, subgraphPath(MARKER)),
      await send(port, subgraphPath(`${MARKER}%zz`)),
      await send(port, subgraphPath(`${MARKER}%00`)),
      await send(port, '/health', { method: 'POST', body: MARKER }),
      await send(port, '/health', { body: MARKER.repeat(2000), headers: { 'content-length': String(MARKER.length * 2000) } }),
    ];
    expect(replies.map((reply) => reply.status)).toEqual([404, 400, 400, 404, 400, 400, 405, 413]);
    for (const reply of replies) expect(reply.text).not.toContain(MARKER);
  });
});

// --- AC-4 ---

describe('cookies', () => {
  test('#112 AC-4: no response sets a cookie', async () => {
    const { graph, search } = await world();
    let healthy = true;
    const { port } = await start({
      graph,
      search,
      checkDatabase: async () => {
        if (!healthy) throw new Error('down');
      },
    });
    const broken = await start(failing(graph));
    const headers = { cookie: `session=${MARKER}` };
    const seen: number[] = [];
    const check = async (to: number, path: string, options: Request = {}) => {
      const reply = await send(to, path, { ...options, headers: { ...options.headers, ...headers } });
      expect(reply.headers['set-cookie'], path).toBeUndefined();
      seen.push(reply.status);
    };

    for (const path of ROUTES) await check(port, path);
    for (const path of ROUTES) await check(port, path, { method: 'POST' });
    await check(port, '/nowhere');
    await check(port, '/search');
    await check(port, '/search?q=a', withLength(LIMIT + 1));
    await check(broken.port, '/search?q=coche');
    healthy = false;
    await check(port, '/health');
    expect([...new Set(seen)].sort()).toEqual([200, 400, 404, 405, 413, 500, 503]);
  });
});

// --- AC-5 ---

describe('output', () => {
  test('#112 AC-5: requests and their errors are printed nowhere', async () => {
    const { graph, search } = await world();
    const { port } = await start({ graph, search });
    const broken = await start(failing(graph));

    let output = '';
    const record = (...parts: unknown[]) => {
      output += parts.map(String).join(' ');
    };
    for (const stream of [process.stdout, process.stderr]) {
      vi.spyOn(stream, 'write').mockImplementation((chunk: unknown) => (record(chunk), true));
    }
    for (const method of ['log', 'info', 'warn', 'error', 'debug', 'trace', 'dir'] as const) {
      vi.spyOn(console, method).mockImplementation(record);
    }

    const statuses = [
      (await send(port, `/search?q=${MARKER}`)).status,
      (await send(port, `/${MARKER}`)).status,
      (await send(port, '/search?q=a', { method: 'POST', body: MARKER })).status,
      (await send(port, '/health', { headers: { 'content-length': String(MARKER.length) }, body: MARKER })).status,
      (await send(broken.port, `/search?q=${MARKER}`)).status,
      (await send(broken.port, subgraphPath(MARKER))).status,
    ];
    vi.restoreAllMocks();

    expect(statuses).toEqual([200, 404, 405, 200, 500, 500]);
    expect(output).toBe('');
  });
});

// --- AC-6 ---

describe('the documentation', () => {
  const read = (path: string) => readFileSync(`${ROOT}${path}`, 'utf8');

  test('#112 AC-6: docs/api/README.md has the routes, the errors and the settings', () => {
    const text = read('docs/api/README.md');
    for (const term of ['/health', '/search', '/graph/life-events', '/graph/procedures/:id/subgraph']) {
      expect(text, term).toContain(term);
    }
    for (const term of ['q', 'limit', 'nodes', 'life_events', 'procedures', 'id', 'type', 'title', 'url', 'status', 'last_verified', 'ok', 'unavailable']) {
      expect(text, term).toMatch(new RegExp(`[\`"]${term}\\b`));
    }
    expect(text).toMatch(/PathGraph|graph_version/);
    expect(text).toMatch(/\b200\b/);
    expect(text).toMatch(/\b503\b/);
    const lines = text.split('\n');
    const together = (a: string, b: string) =>
      lines.some((line) => new RegExp(`\\b${a}\\b`).test(line) && line.includes(b));
    for (const [code, status] of [
      ['invalid_request', '400'],
      ['not_found', '404'],
      ['method_not_allowed', '405'],
      ['too_large', '413'],
      ['internal', '500'],
    ]) {
      expect(together(code, status), `${code} ${status}`).toBe(true);
    }
    expect(together('API_HOST', '127.0.0.1')).toBe(true);
    expect(together('API_PORT', '8080')).toBe(true);
  });

  test('#112 AC-6: the other documents have both settings with their defaults', () => {
    const example = read('.env.example').split('\n');
    expect(example).toContain('API_HOST=127.0.0.1');
    expect(example).toContain('API_PORT=8080');
    for (const path of ['README.md', 'docs/sources/README.md']) {
      const lines = read(path).split('\n');
      for (const [name, value] of [['API_HOST', '127.0.0.1'], ['API_PORT', '8080']]) {
        expect(
          lines.some((line) => line.includes(name) && line.includes(value)),
          `${path}: ${name}`,
        ).toBe(true);
      }
    }
  });
});

// --- AC-8 ---

describe('the parameters', () => {
  async function counted() {
    const { graph, search } = await world();
    const calls: { query: string; options: SearchOptions }[] = [];
    const subgraphs: string[] = [];
    const { port } = await start({
      graph: { ...graph, subgraph: (id) => (subgraphs.push(id), graph.subgraph(id)) },
      search: {
        search: (query, options) => {
          calls.push({ query, options });
          return search.search(query, options);
        },
      },
    });
    return { port, calls, subgraphs };
  }

  test.each([
    '/search',
    '/search?limit=3',
    '/search?q=',
    '/search?q=%20%20%09',
    '/search?q=a&q=b',
    '/search?q=a&limit=1&limit=1',
    '/search?q=a&limit=0',
    '/search?q=a&limit=21',
    '/search?q=a&limit=-1',
    '/search?q=a&limit=1.5',
    '/search?q=a&limit=abc',
    '/search?q=a&limit=',
    '/search?q=%00',
    '/search?q=coche%00',
  ])('#112 AC-8: %s is invalid_request and no search runs', async (path) => {
    const { port, calls } = await counted();
    assertError(await send(port, path), 400, 'invalid_request');
    expect(calls).toEqual([]);
  });

  test('#112 AC-8: a limit of 1 and of 20 are accepted, and a missing one is 20', async () => {
    const { port, calls } = await counted();
    for (const path of ['/search?q=coche&limit=1', '/search?q=coche&limit=20', '/search?q=coche']) {
      expect((await send(port, path)).status, path).toBe(200);
    }
    expect(calls.map((call) => call.options.limit)).toEqual([1, 20, 20]);
  });

  test('#112 AC-8: unknown parameters are ignored and only stop words give an empty list', async () => {
    const { port } = await counted();
    const extra = await send(port, `/search?q=coche&limit=1&${MARKER}=${MARKER}`);
    expect(extra.status).toBe(200);
    expect(extra.body.nodes).toHaveLength(1);
    expect(extra.text).not.toContain(MARKER);
    expect(await send(port, '/search?q=de%20la')).toMatchObject({ status: 200, body: { nodes: [] } });
  });

  test.each([
    subgraphPath('%zz'),
    subgraphPath('%'),
    subgraphPath('%E0%A4%A'),
    subgraphPath('%00'),
    subgraphPath(`${PROCEDURE}%00`),
    '/%zz',
  ])('#112 AC-8: the path %s is invalid_request', async (path) => {
    const { port, subgraphs } = await counted();
    assertError(await send(port, path), 400, 'invalid_request');
    expect(subgraphs).toEqual([]);
  });

  test('#112 AC-8: an unknown id or one that is not a procedure is not_found', async () => {
    const { port } = await counted();
    for (const id of ['nowhere', 'buying-a-used-car', `${PROCEDURE}%2Fx`]) {
      assertError(await send(port, subgraphPath(id)), 404, 'not_found', id);
    }
  });

  test('#112 AC-8: an encoded id is decoded', async () => {
    const { port, subgraphs } = await counted();
    expect((await send(port, subgraphPath(PROCEDURE.replaceAll('-', '%2D')))).status).toBe(200);
    expect(subgraphs).toEqual([PROCEDURE]);
  });
});

// --- AC-9 ---

// Opens a connection of its own and tells when the server closes it.
async function openSocket(port: number) {
  const socket = connect(port, '127.0.0.1');
  sockets.push(socket);
  socket.on('error', () => {});
  const closed = new Promise<void>((resolve) => socket.once('close', () => resolve()));
  await new Promise<void>((resolve) => socket.once('connect', resolve));
  return { socket, closed };
}

const refused = (port: number) =>
  new Promise<string>((resolve) => {
    const socket = connect(port, '127.0.0.1');
    socket.once('connect', () => {
      socket.destroy();
      resolve('accepted');
    });
    socket.once('error', (error: NodeJS.ErrnoException) => resolve(error.code!));
  });

describe('the stop', () => {
  // Shorter than the keep-alive and header timeouts that would close the idle connections.
  test('#112 AC-9: the request in progress is answered whole and the server ends without the idle connections', { timeout: 4000 }, async () => {
    const { graph, search } = await world();
    const entered = gate();
    const release = gate();
    const { port, stop, done } = await start({
      graph: {
        ...graph,
        subgraph: async (id) => {
          entered.open();
          await release.opened;
          return graph.subgraph(id);
        },
      },
      search,
    });

    const idle = await openSocket(port);
    const answered = new Promise((resolve) => idle.socket.once('data', resolve));
    idle.socket.write('GET /health HTTP/1.1\r\nHost: localhost\r\n\r\n');
    await answered;
    const silent = await openSocket(port);

    let ended = false;
    void done.then(() => (ended = true));
    const slow = send(port, subgraphPath(PROCEDURE));
    await entered.opened;
    stop.abort();
    await turn();

    expect(await refused(port)).toBe('ECONNREFUSED');
    expect(ended).toBe(false);

    release.open();
    const reply = await slow;
    expect(reply.status).toBe(200);
    expect(reply.headers.connection).toBe('close');
    expect(reply.body).toEqual(await graph.subgraph(PROCEDURE));
    await done;
    await Promise.all([idle.closed, silent.closed]);
  });

  test('#112 AC-9: with no request in progress the server ends at once', { timeout: 4000 }, async () => {
    const { port, stop, done } = await start(await world());
    const silent = await openSocket(port);
    // A whole exchange after it, so that the server has accepted the silent connection.
    await send(port, '/health');
    stop.abort();
    await done;
    await silent.closed;
    expect(await refused(port)).toBe('ECONNREFUSED');
  });
});
