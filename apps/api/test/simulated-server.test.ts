// The simulated server: its function of answers, read with no socket, and the server itself.
//
// Contract these tests expect, besides what the Specification of #85 names:
// - `test/simulated-server.ts` exports `answer(host, path, scenarios): Reply` (synchronous), with
//   `path` including the query and `scenarios` a record of scenario name by node id. No answer is
//   `{ hang: true }`. Importing the module starts no server.
// - Started with `node`, it prints a line with its base URL, `http://127.0.0.1:<port>`.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { loadGraph } from '@ventanilla/graph-schema';
import { beforeAll, describe, expect, test } from 'vitest';
import { createLinkChecker } from '../src/adapters/sources/link-checker.ts';
import { loadConfig } from '../src/config.ts';
import type { CheckLinkResult, CheckResult } from '../src/ports/link-checker.ts';
import { setup, type Route } from './fetcher-fakes.ts';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const SERVER = 'apps/api/test/simulated-server.ts';

type Node = { id: string; url?: string; locator?: string; fallback_url?: string };
let nodes: Node[];

beforeAll(async () => {
  const loaded = await loadGraph(`${ROOT}graph`);
  if (!loaded.ok) throw new Error('the seed is not valid');
  nodes = loaded.model.nodes as unknown as Node[];
});

const nodeOf = (id: string): Node & { url: string; locator: string } => {
  const found = nodes.find((node) => node.id === id);
  if (!found?.url || !found.locator) throw new Error(`no pointer: ${id}`);
  return found as Node & { url: string; locator: string };
};

// One run of a link checker over the function of answers: no socket, fake time.
async function reading<T>(
  scenarios: Record<string, string>,
  work: (checker: ReturnType<typeof createLinkChecker>) => Promise<T>,
): Promise<T> {
  const { answer } = await import('./simulated-server.ts');
  const routes = new Proxy({} as Record<string, Route>, {
    get: (_, url: string) => () => {
      const { hostname, pathname, search } = new URL(url);
      return answer(hostname, `${pathname}${search}`, scenarios);
    },
  });
  const fakes = setup(routes);
  const hosts = new Set(
    nodes.flatMap(({ url, fallback_url }) =>
      [url, fallback_url].flatMap((value) => (value ? [new URL(value).hostname] : [])),
    ),
  );
  const checker = createLinkChecker({
    transport: fakes.transport,
    clock: fakes.clock,
    hosts: fakes.hosts,
    allowedHosts: async () => hosts,
    config: loadConfig({}),
  });
  return fakes.run(work(checker));
}

// The readings of the pointers of some nodes, by node id.
const read = (ids: string[], scenarios: Record<string, string> = {}) =>
  reading(scenarios, async (checker) => {
    const results: Record<string, CheckResult> = {};
    for (const id of ids) results[id] = await checker.check(nodeOf(id));
    return results;
  });

const hashOf = (result: CheckResult | CheckLinkResult): string =>
  'content_hash' in result ? result.content_hash : `no hash: ${result.outcome}`;

describe('the simulated server', () => {
  test('#85 AC-4: every pointer and fallback_url of the seed is ok, with its zone', async () => {
    const wrong = await reading({}, async (checker) => {
      const found: string[] = [];
      for (const { id, url, locator, fallback_url } of nodes) {
        if (url && locator) {
          const { outcome } = await checker.check({ url, locator });
          if (outcome !== 'ok') found.push(`${id} ${outcome}`);
        }
        if (fallback_url) {
          const { outcome } = await checker.checkLink(fallback_url);
          if (outcome !== 'ok') found.push(`${id} fallback ${outcome}`);
        }
      }
      return found;
    });
    expect(wrong).toEqual([]);
  });

  test.each([
    ['404', 'vat-quarterly-return', 'gone'],
    ['home', 'income-tax-instalment', 'redirected_to_home'],
    ['disallow', 'modelo-036', 'blocked'],
    ['503', 'vat-quarterly-return', 'unavailable'],
    ['no-answer', 'vat-quarterly-return', 'unavailable'],
    ['outage', 'vat-quarterly-return', 'zone_missing'],
  ])('#85 AC-4: the scenario %s on %s reads as %s', async (name, id, outcome) => {
    const results = await read([id, 'obtain-digital-certificate'], { [id]: name });
    expect(results[id]?.outcome).toBe(outcome);
    expect(results['obtain-digital-certificate']?.outcome).toBe('ok');
  });

  test('#85 AC-4: the scenario changed gives ok with another hash, for that zone only', async () => {
    // A heading, an id, a `tag.class` and a block of the BOE API.
    for (const id of [
      'obtain-digital-certificate',
      'check-vehicle',
      'rd-2822-1998',
      'rdleg-1-1993-art-7',
    ]) {
      // Another zone of the same page or law.
      const other =
        id === 'check-vehicle'
          ? 'buying-a-used-car'
          : id === 'rdleg-1-1993-art-7'
            ? 'rdleg-1-1993-art-8'
            : 'vat-quarterly-return';
      const before = await read([id, other]);
      const after = await read([id, other], { [id]: 'changed' });
      expect(after[id]?.outcome, id).toBe('ok');
      expect(hashOf(after[id]!), id).not.toBe(hashOf(before[id]!));
      expect(hashOf(after[other]!), other).toBe(hashOf(before[other]!));
    }
  });

  test.each([
    ['an unknown node', 'no-such-node=404'],
    ['an unknown name', 'vat-quarterly-return=no-such-name'],
  ])('#85 AC-4: started with node and %s, it ends with exit code 1', async (_, scenario) => {
    const server = spawn(process.execPath, [SERVER, '--scenario', scenario], { cwd: ROOT });
    let errors = '';
    server.stderr.setEncoding('utf8').on('data', (text: string) => (errors += text));
    server.stdout.resume();
    try {
      const [code] = await once(server, 'close');
      expect(code).toBe(1);
      expect(errors).toContain(scenario.includes('no-such-node') ? 'no-such-node' : 'no-such-name');
    } finally {
      server.kill('SIGKILL');
    }
  });

  test('#85 AC-4: started with node, it listens on loopback and says where', async () => {
    const server = spawn(
      process.execPath,
      [SERVER, '--scenario', 'vat-quarterly-return=404'],
      { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'] },
    );
    const closed = once(server, 'close');
    try {
      let base: string | undefined;
      for await (const line of createInterface({ input: server.stdout! })) {
        base = /http:\/\/127\.0\.0\.1:\d+/.exec(line)?.[0];
        if (base) break;
      }
      expect(base).toBeDefined();
      const at = (url: string) => {
        const { host, pathname, search } = new URL(url);
        return `${base}/${host}${pathname}${search}`;
      };
      const good = await fetch(at(nodeOf('obtain-digital-certificate').url));
      expect(good.status).toBe(200);
      await good.text();
      const missing = await fetch(at(nodeOf('vat-quarterly-return').url));
      expect(missing.status).toBe(404);
      await missing.text();
      server.kill('SIGTERM');
      await closed;
    } finally {
      server.kill('SIGKILL');
    }
  });
});
