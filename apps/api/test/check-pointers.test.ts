import { execFile } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { loadGraph } from '@ventanilla/graph-schema';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { runCli } from '../src/cli.ts';
import type { ClockPort } from '../src/index.ts';
import { OK, redirect, robotsTxt, setup, type Reply, type Route } from './fetcher-fakes.ts';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

const HOST = 'https://pages.example';
const OTHER = 'https://other.example';
const ROBOTS = `${HOST}/robots.txt`;
const RETRY_MS = 30_000;

const HTML: Reply = {
  headers: { 'content-type': 'text/html' },
  body: '<html><body><main><h2>First</h2><p id="one">Text of the zone.</p></main></body></html>',
};
const DOWN: Reply = { status: 500 };

// The first answer, then the second one for every later request.
const then = (first: Reply, later: Reply): Route => {
  let calls = 0;
  return () => (calls++ === 0 ? first : later);
};

interface Node {
  id: string;
  url: string;
  locator?: string;
  fallback_url?: string;
  description?: string;
}

const node = (id: string, path: string, extra: Partial<Node> = {}): Node => ({
  id,
  url: `${HOST}/${path}`,
  ...extra,
});

let tmp: string;

beforeAll(() => {
  const parent = join(homedir(), 'tmp');
  mkdirSync(parent, { recursive: true });
  tmp = mkdtempSync(join(parent, 'check-pointers-'));
});

afterAll(() => {
  rmSync(tmp, { recursive: true, force: true });
});

// Writes a valid graph directory: file path inside it to the nodes of that file.
async function graph(files: Record<string, Node[]>): Promise<string> {
  const dir = mkdtempSync(join(tmp, 'graph-'));
  copyFileSync(join(ROOT, 'graph/vocabulary.yaml'), join(dir, 'vocabulary.yaml'));
  for (const [file, nodes] of Object.entries(files)) {
    const lines = nodes.map(({ description = 'Does a thing.', locator = 'page', ...rest }) => {
      const full = { type: 'Document', title: 'A title', description, locator, ...rest };
      return `  - ${JSON.stringify({ ...full, scope: 'state', status: 'needs_review' })}`;
    });
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), `nodes:\n${lines.join('\n')}\n`);
  }
  const loaded = await loadGraph(dir);
  if (!loaded.ok) throw new Error(`bad fixture: ${JSON.stringify(loaded.errors)}`);
  return dir;
}

// Runs the command with a fake transport and clock, and a `connect` that only counts its calls.
async function run(argv: string[], routes: Record<string, Route> = {}) {
  const fake = setup(routes);
  const sleeps: number[] = [];
  const clock: ClockPort = {
    now: fake.clock.now,
    sleep: (ms, signal) => {
      sleeps.push(ms);
      return fake.clock.sleep(ms, signal);
    },
  };
  let connections = 0;
  const result = await fake.run(
    runCli(argv, {
      env: {},
      clock,
      transport: fake.transport,
      connect: async () => {
        connections += 1;
        throw new Error('no connection expected');
      },
    }),
  );
  const lines = result.stdout.split('\n').filter((line) => line !== '');
  return {
    ...result,
    lines,
    connections,
    sent: fake.sent,
    pages: fake.pages(),
    pageUrls: fake.pages().map((request) => request.url),
    retryWaits: sleeps.filter((ms) => ms === RETRY_MS).length,
  };
}

const check = (base: string, head: string, routes: Record<string, Route> = {}) =>
  run(['check-pointers', '--base', base, '--head', head], routes);

// A head graph whose nodes are all new, against an empty base.
async function checkNew(nodes: Node[], routes: Record<string, Route>) {
  return check(await graph({}), await graph({ 'sub/new.yaml': nodes }), routes);
}

describe('check-pointers: what is checked', () => {
  test('AC-1: only the new or changed pointers are requested, with no database', async () => {
    const same = node('same', 'same', { fallback_url: `${HOST}/same-fallback` });
    const moved = node('moved-file', 'moved-file');
    const base = await graph({
      'a.yaml': [
        same,
        moved,
        node('new-url', 'old-url'),
        node('new-locator', 'locator', { fallback_url: `${HOST}/locator-fallback` }),
        node('new-fallback', 'keeps-url', { fallback_url: `${HOST}/old-fallback` }),
        node('old-name', 'renamed'),
        node('removed', 'removed'),
        node('described', 'described'),
        node('twin', 'twin'),
      ],
    });
    const head = await graph({
      'a.yaml': [
        same,
        node('new-url', 'fresh-url'),
        node('new-locator', 'locator', {
          locator: 'css:#one',
          fallback_url: `${HOST}/locator-fallback`,
        }),
        node('new-fallback', 'keeps-url', { fallback_url: `${HOST}/fresh-fallback` }),
        node('new-name', 'renamed'),
        node('described', 'described', { description: 'Another text.' }),
        node('twin', 'twin'),
      ],
      'b.yaml': [
        moved,
        node('added', 'added', { fallback_url: `${HOST}/added-fallback` }),
        node('copy-of-twin', 'twin'),
      ],
    });
    const expected = [
      'fresh-url',
      'locator',
      'fresh-fallback',
      'renamed',
      'added',
      'added-fallback',
      'twin',
    ].map((path) => `${HOST}/${path}`);

    const result = await check(base, head, Object.fromEntries(expected.map((url) => [url, HTML])));

    expect([...result.pageUrls].sort()).toEqual([...expected].sort());
    expect(result).toMatchObject({ exitCode: 0, stderr: '', connections: 0 });
  });

  test('AC-1: a url is checked with its locator, a fallback_url with no zone', async () => {
    const result = await checkNew(
      [node('zoned', 'zoned', { locator: 'css:#absent', fallback_url: `${HOST}/plain` })],
      { [`${HOST}/zoned`]: HTML, [`${HOST}/plain`]: HTML },
    );

    expect(result.exitCode).toBe(1);
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0]).toContain(`${HOST}/zoned`);
    expect(result.lines[0]).toContain('zone_missing');
  });

  test('AC-1: a temporary redirect may lead to a host that the head graph declares', async () => {
    const result = await checkNew(
      [node('jumps', 'jumps'), { id: 'declares', url: `${OTHER}/declares` }],
      {
        [`${HOST}/jumps`]: redirect(`${OTHER}/landing/page`),
        [`${OTHER}/landing/page`]: OK,
        [`${OTHER}/declares`]: OK,
      },
    );

    expect(result).toMatchObject({ exitCode: 0, stderr: '' });
    expect(result.pageUrls).toContain(`${OTHER}/landing/page`);
  });

  test('AC-1: the usage text lists the command', async () => {
    const result = await run([]);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('check-pointers');
  });

  test.each([
    ['without --base', (dir: string) => ['--head', dir]],
    ['without --head', (dir: string) => ['--base', dir]],
  ])('AC-1: %s it prints the usage and makes no request', async (_, args) => {
    const dir = await graph({ 'a.yaml': [node('one', 'one')] });

    const result = await run(['check-pointers', ...args(dir)]);

    expect(result).toMatchObject({ exitCode: 1, stdout: '', connections: 0 });
    expect(result.stderr).toContain('Usage:');
    expect(result.stderr).toContain('check-pointers');
    expect(result.sent).toHaveLength(0);
  });

  test.each(['--base', '--head'])(
    'AC-1: a missing directory in %s is an error with no request',
    async (option) => {
      const dir = await graph({ 'a.yaml': [node('one', 'one')] });
      const missing = join(tmp, 'missing');
      const other = option === '--base' ? '--head' : '--base';

      const result = await run(['check-pointers', option, missing, other, dir]);

      expect(result).toMatchObject({ exitCode: 1, stdout: '', connections: 0 });
      expect(result.stderr).toContain(missing);
      expect(result.sent).toHaveLength(0);
    },
  );

  test('AC-1: an invalid graph is an error with no request', async () => {
    const base = await graph({});
    const head = await graph({ 'a.yaml': [node('one', 'one')] });
    writeFileSync(join(head, 'broken.yaml'), 'nodes: 3\n');

    const result = await check(base, head);

    expect(result).toMatchObject({ exitCode: 1, stdout: '', connections: 0 });
    expect(result.stderr).toContain(`pnpm graph validate ${head}`);
    expect(result.sent).toHaveLength(0);
  });
});

describe('check-pointers: outcomes', () => {
  const PAGE = `${HOST}/deep/page`;

  test.each<[string, Record<string, Route>, Partial<Node>, string | undefined]>([
    ['gone', { [PAGE]: { status: 404 } }, {}, undefined],
    ['moved', { [PAGE]: redirect('/new/place', 301) }, {}, `${HOST}/new/place`],
    ['redirected_to_home', { [PAGE]: redirect('/') }, {}, `${HOST}/`],
    ['zone_missing', { [PAGE]: HTML }, { locator: 'css:#absent' }, undefined],
    ['unavailable', { [PAGE]: DOWN }, {}, undefined],
  ])('AC-2: %s fails with one line', async (outcome, routes, extra, target) => {
    const result = await checkNew([node('dead-node', 'deep/page', extra)], routes);

    expect(result).toMatchObject({ exitCode: 1, stderr: '' });
    expect(result.lines).toHaveLength(1);
    const [line] = result.lines;
    expect(line).toMatch(/^FAIL\b/);
    for (const part of ['sub/new.yaml', 'dead-node', PAGE, outcome]) expect(line).toContain(part);
    expect(line).not.toContain(tmp);
    if (target) expect(line!.replace(PAGE, '')).toContain(target);
  });

  test.each<[string, Record<string, Route>]>([
    ['blocked', { [PAGE]: { status: 403 } }],
    ['not_checked', { [ROBOTS]: robotsTxt('User-agent: *', 'Visit-time: 0200-0600') }],
  ])('AC-2: %s only warns', async (outcome, routes) => {
    const result = await checkNew([node('manual-node', 'deep/page')], routes);

    expect(result).toMatchObject({ exitCode: 0, stderr: '', retryWaits: 0 });
    expect(result.lines).toHaveLength(1);
    const [line] = result.lines;
    expect(line).toMatch(/^WARN\b/);
    for (const part of ['sub/new.yaml', 'manual-node', PAGE, outcome]) {
      expect(line).toContain(part);
    }
  });

  test('AC-2: every pointer is checked and reported, failures and warnings together', async () => {
    const result = await checkNew(
      [
        node('first', 'gone', { fallback_url: `${HOST}/also-gone` }),
        node('second', 'forbidden'),
        node('third', 'fine'),
        node('fourth', 'last-gone'),
      ],
      { [`${HOST}/forbidden`]: { status: 403 }, [`${HOST}/fine`]: OK },
    );

    expect(result).toMatchObject({ exitCode: 1, stderr: '' });
    const summary = result.lines.map((line) => {
      const url = line.match(/https:\/\/pages\.example\/[a-z-]+/)?.[0];
      return `${line.slice(0, 4)} ${url}`;
    });
    expect(summary.sort()).toEqual([
      `FAIL ${HOST}/also-gone`,
      `FAIL ${HOST}/gone`,
      `FAIL ${HOST}/last-gone`,
      `WARN ${HOST}/forbidden`,
    ]);
  });

  test('AC-2: unavailable is tried once more after 30 s, and ok then passes', async () => {
    const result = await checkNew([node('flaky', 'deep/page')], { [PAGE]: then(DOWN, OK) });

    expect(result).toMatchObject({ exitCode: 0, stderr: '', retryWaits: 1 });
    expect(result.lines.filter((line) => /^(FAIL|WARN)\b/.test(line))).toEqual([]);
    expect(result.pageUrls).toEqual([PAGE, PAGE]);
    expect(result.pages[1]!.at - result.pages[0]!.at).toBeGreaterThanOrEqual(RETRY_MS);
  });

  test.each<[string, Reply, number, RegExp]>([
    ['gone', { status: 404 }, 1, /^FAIL\b.*\bgone\b/],
    ['blocked', { status: 403 }, 0, /^WARN\b.*\bblocked\b/],
    ['unavailable', DOWN, 1, /^FAIL\b.*\bunavailable\b/],
  ])('AC-2: the second try counts: %s', async (_, second, exitCode, line) => {
    const result = await checkNew([node('flaky', 'deep/page')], { [PAGE]: then(DOWN, second) });

    expect(result.exitCode).toBe(exitCode);
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0]).toMatch(line);
    expect(result.pageUrls).toEqual([PAGE, PAGE]);
  });

  test('AC-2: one 30 s wait for the run, after all the first readings', async () => {
    const [a, b, c] = [`${HOST}/a`, `${HOST}/b`, `${HOST}/c`];
    const result = await checkNew([node('a', 'a'), node('b', 'b'), node('c', 'c')], {
      [a]: then(DOWN, OK),
      [b]: then(DOWN, OK),
      [c]: OK,
    });

    expect(result).toMatchObject({ exitCode: 0, retryWaits: 1 });
    expect(result.pageUrls.slice(0, 3).sort()).toEqual([a, b, c]);
    expect(result.pageUrls.slice(3).sort()).toEqual([a, b]);
    expect(result.pages[2]!.at).toBeLessThan(RETRY_MS);
    expect(result.pages[3]!.at).toBeGreaterThanOrEqual(RETRY_MS);
  });
});

describe('check-pointers: nothing new', () => {
  const nodes = [node('one', 'one', { fallback_url: `${HOST}/two` }), node('gone', 'gone')];

  test.each<[string, Record<string, Node[]>]>([
    ['the same graph', { 'a.yaml': nodes }],
    [
      'only a description edited',
      { 'a.yaml': [{ ...nodes[0]!, description: 'Another text.' }, nodes[1]!] },
    ],
    ['a node moved to another file', { 'a.yaml': [nodes[0]!], 'b.yaml': [nodes[1]!] }],
    ['a node removed', { 'a.yaml': [nodes[0]!] }],
  ])('AC-3: %s makes no request', async (_, head) => {
    const result = await check(await graph({ 'a.yaml': nodes }), await graph(head));

    expect(result).toMatchObject({
      exitCode: 0,
      stdout: 'No new pointers\n',
      stderr: '',
      connections: 0,
    });
    expect(result.sent).toHaveLength(0);
  });
});

describe('check-pointers: the workflow', () => {
  const path = join(ROOT, '.github/workflows/graph-pointers.yml');
  // Without comments. A missing file reads as empty, and every test refuses that.
  const workflow = (): string => {
    const text = existsSync(path) ? readFileSync(path, 'utf8').replace(/(^|\s)#.*$/gm, '') : '';
    expect(text, 'graph-pointers.yml').not.toBe('');
    return text;
  };
  // The lines nested under each `key:` line.
  const blocks = (text: string, key: string): string[][] => {
    const lines = text.split('\n').filter((line) => line.trim() !== '');
    const indent = (line: string) => line.length - line.trimStart().length;
    return lines.flatMap((line, i) => {
      if (!new RegExp(`^\\s*${key}:\\s*$`).test(line)) return [];
      const rest = lines.slice(i + 1);
      const end = rest.findIndex((next) => indent(next) <= indent(line));
      return [end === -1 ? rest : rest.slice(0, end)];
    });
  };
  const keys = (block: string[]): string[] => {
    const depth = Math.min(...block.map((line) => line.length - line.trimStart().length));
    return block
      .filter((line) => line.length - line.trimStart().length === depth)
      .map((line) => line.trim().replace(/:.*$/, ''));
  };

  test('AC-4: it runs on pull_request limited to graph/**', () => {
    const text = workflow();
    const [on] = blocks(text, 'on');
    expect(keys(on ?? [])).toEqual(['pull_request']);
    expect(on?.join('\n')).toMatch(
      /paths:\s*(\[\s*(['"])graph\/\*\*\2\s*\]|\n\s*-\s*(['"]?)graph\/\*\*\3\s*(\n(?!\s*-)|$))/,
    );
    expect(text).not.toContain('pull_request_target');
  });

  test('AC-4: contents: read is its only permission, and it uses no secret', () => {
    const text = workflow();
    const permissions = blocks(text, 'permissions');
    expect(permissions.length).toBeGreaterThan(0);
    for (const block of permissions) {
      expect(block.map((line) => line.trim())).toEqual(['contents: read']);
    }
    expect(text).not.toMatch(/permissions:[ \t]*\S/);
    expect(text).not.toMatch(/\bsecrets\b|github\.token|GITHUB_TOKEN/);
  });

  test('AC-4: one job of its own checks the pointers against HEAD^1', () => {
    const text = workflow();
    const [jobs] = blocks(text, 'jobs');
    expect(keys(jobs ?? [])).toHaveLength(1);
    expect(text).toMatch(/fetch-depth:\s*2\b/);
    expect(text).toMatch(/persist-credentials:\s*false\b/);
    expect(text).toMatch(/timeout-minutes:\s*30\b/);
    expect(text).toContain('HEAD^1');
    // The base graph goes to a directory outside the checkout.
    expect(text).toMatch(/RUNNER_TEMP|runner\.temp|mktemp -d/);
    expect(text).toMatch(/pnpm (run )?ventanilla check-pointers\b/);
    expect(text).toMatch(/--base[ =]/);
    expect(text).toMatch(/--head[ =]+["']?(\.\/)?graph\b/);
  });

  test('AC-4: it sets up Node and pnpm as the postgres job of ci.yml does', () => {
    const text = workflow();
    expect(text).toMatch(/runs-on:\s*ubuntu-24\.04\b/);
    expect(text).toContain('actions/checkout@v7');
    expect(text).toContain('actions/setup-node@v7');
    expect(text).toMatch(/node-version:\s*24\b/);
    expect(text).toMatch(/COREPACK_ENABLE_DOWNLOAD_PROMPT:\s*["']0["']/);
    expect(text).toContain('corepack enable');
    expect(text).toContain('pnpm install --frozen-lockfile');
  });
});

describe('check-pointers: the reader rules', () => {
  test('AC-5: User-Agent, robots.txt and pace hold across first and second tries', async () => {
    const [a, b, c] = [`${HOST}/a`, `${HOST}/b`, `${HOST}/c`];
    const result = await checkNew(
      [node('a', 'a'), node('b', 'b'), node('c', 'c'), node('private', 'private')],
      {
        [ROBOTS]: robotsTxt('User-agent: *', 'Crawl-delay: 5', 'Disallow: /private'),
        [a]: then(DOWN, OK),
        [b]: then(DOWN, OK),
        [c]: OK,
      },
    );

    expect(result.exitCode).toBe(0);
    expect(result.lines.filter((line) => line.startsWith('WARN'))).toHaveLength(1);
    for (const request of result.sent) {
      expect(request.headers['user-agent']).toMatch(/^ventanilla\/\S+ \(\+https:\/\/\S+\)$/);
    }
    // Once, before the first page, and saved for the second tries.
    expect(result.sent.map((request) => request.url).indexOf(ROBOTS)).toBe(0);
    expect(result.sent.filter((request) => request.url === ROBOTS)).toHaveLength(1);
    expect([...result.pageUrls].sort()).toEqual([a, a, b, b, c]);
    const gaps = result.pages.slice(1).map((request, i) => request.at - result.pages[i]!.at);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(5000);
  });
});

describe('check-pointers: a host that does not exist', () => {
  test('AC-6: ENOTFOUND on both tries fails and names the node', async () => {
    const url = 'https://nowhere.example/page';
    const error = Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });
    const result = await checkNew([{ id: 'lost-node', url }], {
      'https://nowhere.example/robots.txt': { error },
      [url]: { error },
    });

    expect(result).toMatchObject({ exitCode: 1, stderr: '', retryWaits: 1 });
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0]).toMatch(/^FAIL\b/);
    for (const part of ['sub/new.yaml', 'lost-node', url, 'unavailable']) {
      expect(result.lines[0]).toContain(part);
    }
    expect(result.sent).toHaveLength(2);
  });
});

describe('check-pointers: the real graph', () => {
  test('AC-7: the repository graph against itself has no new pointers', async () => {
    const result = await promisify(execFile)(
      process.execPath,
      ['apps/api/bin/ventanilla.ts', 'check-pointers', '--base', 'graph', '--head', 'graph'],
      // Nothing listens there: a connection attempt would fail the command.
      { cwd: ROOT, env: { ...process.env, DATABASE_URL: 'postgres://none@127.0.0.1:1/none' } },
    ).then(
      ({ stdout }) => ({ exitCode: 0, stdout }),
      (error: { code: number; stdout: string }) => ({ exitCode: error.code, stdout: error.stdout }),
    );

    expect(result).toEqual({ exitCode: 0, stdout: 'No new pointers\n' });
  });
});
