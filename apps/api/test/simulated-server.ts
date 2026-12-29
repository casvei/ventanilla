// A stand-in for every official site of the seed, for `watch links --against`. The pages come from
// the graph: each pointer finds its zone, and a scenario breaks the page of one node.
//
//   node apps/api/test/simulated-server.ts [--port <n>] [--scenario <node_id>=<name>]...
import { realpathSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { loadGraph } from '@ventanilla/graph-schema';
import type { Reply } from './fetcher-fakes.ts';

const SCENARIOS = ['404', 'home', 'changed', 'disallow', '503', 'no-answer', 'outage'];

interface Page {
  host: string;
  // With the query.
  path: string;
  // The locators that point into this page.
  zones: Set<string>;
}

const loaded = await loadGraph(fileURLToPath(new URL('../../../graph', import.meta.url)));
if (!loaded.ok) throw new Error('the seed graph is not valid');

const pages = new Map<string, Page>();
// The page and the locator of each node that has a pointer.
const pointers = new Map<string, { page: Page; locator: string }>();

function pageAt(url: string): Page {
  const { hostname, pathname, search } = new URL(url);
  const path = `${pathname}${search}`;
  const key = `${hostname}${path}`;
  let page = pages.get(key);
  if (!page) pages.set(key, (page = { host: hostname, path, zones: new Set() }));
  return page;
}

// For a `boe:` locator, the block of the API that adapters/sources/boe.ts asks for.
function pageOf(url: string, locator: string): Page {
  if (!locator.startsWith('boe:')) return pageAt(url);
  const law = new URL(url).searchParams.get('id');
  return pageAt(
    `https://www.boe.es/datosabiertos/api/legislacion-consolidada/id/${law}/texto/bloque/${locator.slice(4)}`,
  );
}

const ID_SELECTOR = /^css:#([\w-]+)$/;
const CLASS_SELECTOR = /^css:([a-z][a-z0-9]*)\.([\w-]+)$/;
const KNOWN = [/^boe:/, /^heading:/, /^page$/, ID_SELECTOR, CLASS_SELECTOR];

for (const node of loaded.model.nodes as unknown as Record<string, unknown>[]) {
  const { id, url, locator, fallback_url } = node;
  if (typeof fallback_url === 'string') pageAt(fallback_url);
  if (typeof url !== 'string' || typeof locator !== 'string') continue;
  if (!KNOWN.some((shape) => shape.test(locator))) {
    throw new Error(`${String(id)}: no page can be built for ${locator}`);
  }
  const page = pageOf(url, locator);
  page.zones.add(locator);
  pointers.set(String(id), { page, locator });
}

const escape = (text: string): string =>
  text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

// The zone of one locator, and whether it is a heading: a heading zone ends at the next heading,
// so the others come first.
function zone(locator: string, changed: boolean): { heading: boolean; html: string } {
  const text = `Simulated text of ${escape(locator)}.${changed ? ' Changed.' : ''}`;
  if (locator.startsWith('heading:')) {
    const title = escape(locator.slice('heading:'.length));
    return { heading: true, html: `<h2>${title}</h2><p>${text}</p>` };
  }
  const id = ID_SELECTOR.exec(locator)?.[1];
  if (id) return { heading: false, html: `<div id="${id}"><p>${text}</p></div>` };
  const [, tag, name] = CLASS_SELECTOR.exec(locator) ?? [];
  return {
    heading: false,
    html: tag ? `<${tag} class="${name}">${text}</${tag}>` : `<p>${text}</p>`,
  };
}

const html = (main: string): Reply => ({
  headers: { 'content-type': 'text/html; charset=utf-8' },
  body: `<!doctype html><html><body><main>${main}</main></body></html>`,
});

// A block of a law. A version that is not yet in force reads as a block without its zone.
function block(anchor: string, day: string, text: string): Reply {
  return {
    headers: { 'content-type': 'application/xml' },
    body: `<response><data><bloque id="${anchor}"><version fecha_vigencia="${day}"><p>${text}</p></version></bloque></data></response>`,
  };
}

// The answer to one request. `scenarios` has a scenario name by node id.
export function answer(host: string, path: string, scenarios: Record<string, string>): Reply {
  const broken = Object.entries(scenarios).flatMap(([id, name]) => {
    const pointer = pointers.get(id);
    return pointer ? [{ ...pointer, name }] : [];
  });
  if (path === '/robots.txt') {
    const rules = broken
      .filter(({ name, page }) => name === 'disallow' && page.host === host)
      .map(({ page }) => `Disallow: ${page.path}$`);
    return {
      headers: { 'content-type': 'text/plain' },
      body: `User-agent: *\n${rules.join('\n') || 'Disallow:'}\n`,
    };
  }

  const page = pages.get(`${host}${path}`);
  // The home page, where the `home` scenario leads.
  if (!page) return path === '/' ? html('<p>Home.</p>') : { status: 404 };
  const here = broken.filter((other) => other.page === page);
  const anchor = [...page.zones].find((locator) => locator.startsWith('boe:'))?.slice(4);
  switch (here.find(({ name }) => name !== 'changed')?.name) {
    case '404':
      return { status: 404 };
    case '503':
      return { status: 503 };
    case 'home':
      return { status: 302, headers: { location: '/' } };
    case 'no-answer':
      return { hang: true };
    case 'outage':
      return anchor
        ? block(anchor, '99991231', 'The service is temporarily unavailable.')
        : html('<p>The service is temporarily unavailable.</p>');
  }

  const changed = new Set(
    here.filter(({ name }) => name === 'changed').map(({ locator }) => locator),
  );
  if (anchor) {
    const note = changed.size > 0 ? ' Changed.' : '';
    return block(anchor, '19000101', `Simulated text of block ${anchor}.${note}`);
  }
  const zones = [...page.zones].map((locator) => zone(locator, changed.has(locator)));
  zones.sort((a, b) => Number(a.heading) - Number(b.heading));
  return html(zones.map((built) => built.html).join('') || '<p>Simulated page.</p>');
}

function serve(args: string[]): void {
  const { values } = parseArgs({
    args,
    options: { port: { type: 'string' }, scenario: { type: 'string', multiple: true } },
  });
  const scenarios: Record<string, string> = {};
  for (const given of values.scenario ?? []) {
    const [id = '', name = ''] = given.split('=');
    if (!pointers.has(id)) throw new Error(`no node with a pointer: ${id}`);
    if (!SCENARIOS.includes(name)) {
      throw new Error(`unknown scenario: ${name}; one of ${SCENARIOS.join(', ')}`);
    }
    scenarios[id] = name;
  }

  const server = createServer((request, response) => {
    const [, host, path] = /^\/([^/]+)(\/.*)$/.exec(request.url ?? '') ?? [];
    const reply: Reply = host && path ? answer(host, path, scenarios) : { status: 404 };
    if (reply.hang) return;
    response.writeHead(reply.status ?? 200, reply.headers).end(reply.body as string | undefined);
  });
  server.listen(Number(values.port ?? 0), '127.0.0.1', () => {
    console.log(`Simulated server: http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      server.close();
      server.closeAllConnections();
    });
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    serve(process.argv.slice(2));
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
