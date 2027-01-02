// The stateless JSON API: health, search and graph. Nothing is kept between requests and nothing is
// logged. The routes and errors are described in docs/api/README.md.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import type { ModelNode } from '@ventanilla/graph-schema';
import { PathError } from '@ventanilla/path';
import type { ClockPort } from '../ports/clock.ts';
import type { GraphPort } from '../ports/graph.ts';
import type { SearchPort } from '../ports/search.ts';

const BODY_LIMIT = 16 * 1024;
const HEALTH_TIMEOUT_MS = 2000;
const DEFAULT_SEARCH_LIMIT = 20;
const MAX_SEARCH_LIMIT = 20;
const LIFE_EVENT_TYPE = 'LifeEvent';
const LIFE_EVENT_PROCEDURES = 'involves';

// The messages are fixed: none repeats the input or what a port threw.
const ERRORS = {
  invalid_request: [400, 'The request is not valid.'],
  not_found: [404, 'Not found.'],
  method_not_allowed: [405, 'The method is not allowed.'],
  too_large: [413, 'The request body is too large.'],
  internal: [500, 'Internal error.'],
} as const;

export interface ServerOptions {
  host: string;
  port: number;
  graph: GraphPort;
  search: SearchPort;
  // Resolves when the database answers and rejects when it does not.
  checkDatabase(): Promise<unknown>;
  clock: ClockPort;
  // Aborting it stops the server.
  signal: AbortSignal;
}

interface Reply {
  status: number;
  body: unknown;
}

type Route = (query: URLSearchParams) => Promise<Reply>;

const ok = (body: unknown): Reply => ({ status: 200, body });

const failure = (code: keyof typeof ERRORS): Reply => {
  const [status, message] = ERRORS[code];
  return { status, body: { error: { code, message } } };
};

const summary = ({ id, type, title, url, status, last_verified }: ModelNode) => ({
  id,
  type,
  title,
  url,
  status,
  last_verified: last_verified ?? null,
});

async function health({ checkDatabase, clock }: ServerOptions): Promise<Reply> {
  const timer = new AbortController();
  const healthy = await Promise.race([
    (async () => checkDatabase())().then(
      () => true,
      () => false,
    ),
    // Cancelling the timer rejects it, after the race is decided.
    clock.sleep(HEALTH_TIMEOUT_MS, timer.signal).then(
      () => false,
      () => false,
    ),
  ]);
  timer.abort();
  return healthy ? ok({ status: 'ok' }) : { status: 503, body: { status: 'unavailable' } };
}

async function searchNodes({ search }: ServerOptions, query: URLSearchParams): Promise<Reply> {
  const [q, ...moreQ] = query.getAll('q');
  const [given, ...moreLimits] = query.getAll('limit');
  const limit =
    given === undefined ? DEFAULT_SEARCH_LIMIT : /^[0-9]+$/.test(given) ? Number(given) : 0;
  if (!q?.trim() || q.includes('\0') || moreQ.length > 0 || moreLimits.length > 0) {
    return failure('invalid_request');
  }
  if (limit < 1 || limit > MAX_SEARCH_LIMIT) return failure('invalid_request');
  const hits = await search.search(q, { limit });
  return ok({ nodes: hits.map((hit) => summary(hit.node)) });
}

async function lifeEvents({ graph }: ServerOptions): Promise<Reply> {
  const events = await graph.nodesOfType(LIFE_EVENT_TYPE);
  const life_events = await Promise.all(
    events.map(async (event) => {
      const procedures = await graph.neighbors(event.id, LIFE_EVENT_PROCEDURES);
      return { ...summary(event), procedures: procedures.map(({ node }) => summary(node)) };
    }),
  );
  return ok({ life_events });
}

async function subgraph({ graph }: ServerOptions, id: string): Promise<Reply> {
  try {
    return ok(await graph.subgraph(id));
  } catch (error) {
    if (error instanceof PathError && error.code === 'unknown_procedure') {
      return failure('not_found');
    }
    throw error;
  }
}

// The route of a path given as decoded segments; undefined for an unknown path.
function routeOf(options: ServerOptions, segments: string[]): Route | 'invalid_request' | undefined {
  const [root, first, second, third, fourth, ...rest] = segments;
  if (root !== '' || rest.length > 0) return undefined;
  if (first === 'health' && second === undefined) return () => health(options);
  if (first === 'search' && second === undefined) return (query) => searchNodes(options, query);
  if (first !== 'graph') return undefined;
  if (second === 'life-events' && third === undefined) return () => lifeEvents(options);
  if (second !== 'procedures' || !third || fourth !== 'subgraph') return undefined;
  return third.includes('\0') ? 'invalid_request' : () => subgraph(options, third);
}

// Whether the body is over the limit; what is within it is read and dropped.
function overLimit(request: IncomingMessage): Promise<boolean> {
  return new Promise((resolve, reject) => {
    if (Number(request.headers['content-length']) > BODY_LIMIT) {
      request.resume();
      resolve(true);
      return;
    }
    let size = 0;
    request.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > BODY_LIMIT) resolve(true);
    });
    request.on('end', () => resolve(false));
    request.on('error', reject);
  });
}

// The checks go: path encoding, unknown path, method, body size, parameters.
async function answer(
  options: ServerOptions,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<Reply> {
  const url = request.url!;
  const mark = url.indexOf('?');
  const path = mark < 0 ? url : url.slice(0, mark);
  let segments: string[];
  try {
    segments = path.split('/').map(decodeURIComponent);
  } catch {
    return failure('invalid_request');
  }
  const route = routeOf(options, segments);
  if (route === undefined) return failure('not_found');
  if (route === 'invalid_request') return failure(route);
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return failure('method_not_allowed');
  }
  if (await overLimit(request)) {
    response.setHeader('Connection', 'close');
    return failure('too_large');
  }
  return route(new URLSearchParams(mark < 0 ? '' : url.slice(mark + 1)));
}

// Resolves once connections are accepted, with the port it got, and rejects when it cannot listen.
// `done` resolves once the server has ended after `signal` was aborted.
export async function startServer(
  options: ServerOptions,
): Promise<{ port: number; done: Promise<void> }> {
  const { host, port, signal } = options;
  // The requests in progress of each connection.
  const busy = new Map<Socket, number>();
  let stopping = false;
  const closeWhenDrained = () => {
    if (stopping && busy.size === 0) server.closeAllConnections();
  };

  const server = createServer(async (request, response) => {
    const { socket } = request;
    busy.set(socket, (busy.get(socket) ?? 0) + 1);
    response.on('close', () => {
      const count = busy.get(socket);
      if (count === undefined) return;
      if (count === 1) busy.delete(socket);
      else busy.set(socket, count - 1);
      closeWhenDrained();
    });

    const { status, body } = await answer(options, request, response).catch(() =>
      failure('internal'),
    );
    const text = JSON.stringify(body);
    // Only the last one of a connection closes it, so that pipelined requests are all answered.
    if (stopping && busy.get(socket) === 1) response.setHeader('Connection', 'close');
    response.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(text),
    });
    response.end(text);
  });
  // A connection that drops may leave queued responses that never close.
  server.on('connection', (socket) =>
    socket.on('close', () => {
      busy.delete(socket);
      closeWhenDrained();
    }),
  );
  // `close()` would call this and cut a finished response that is still being sent. The
  // connections are closed here instead, when no request is in progress.
  server.closeIdleConnections = () => {};

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve();
    });
  });
  const done = new Promise<void>((resolve) => server.once('close', () => resolve()));

  const stop = () => {
    stopping = true;
    server.close();
    closeWhenDrained();
  };
  if (signal.aborted) stop();
  else signal.addEventListener('abort', stop, { once: true });

  return { port: (server.address() as AddressInfo).port, done };
}
