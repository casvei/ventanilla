// The notifier that opens an issue, over a fake GitHub that keeps its issues: no socket and no real
// time.
//
// The names and the text pinned here:
// - `createGithubIssueNotifier({ repo, token, clock, http, reportDir? })` returns a `NotifierPort`;
// - `http(url, { method, headers, body?, signal })` resolves to a `Response`;
// - `githubHttp` of `adapters/github-http.ts` is the real one;
// - the title and the body of `#90 AC-6`.
import { inspect } from 'node:util';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { runCli } from '../src/cli.ts';
import type { Summary, SummaryChange } from '../src/ports/notifier.ts';
import { fakeClock } from './fetcher-fakes.ts';

const API = 'https://api.github.com';
const REPO = 'example-owner/example-repo';
const ISSUES = `/repos/${REPO}/issues`;
const TOKEN = 'invented-token-for-tests';
const LOGIN = 'curator-bot';
const STARTED = '2026-07-30T10:00:00.000Z';
const LIMIT = 60_000;

interface Init {
  method?: string;
  headers: Record<string, string>;
  body?: string;
  signal: AbortSignal;
}

interface Request {
  method: string;
  url: URL;
  headers: Headers;
  body?: string;
  signal: AbortSignal;
}

interface Issue {
  title: string;
  body: string | null;
  created_at: string;
  updated_at: string;
  user: { login: string };
  pull_request?: object;
}

type Step = 'user' | 'list' | 'create';

interface Fault {
  status?: number;
  body?: string;
  headers?: Record<string, string>;
  error?: Error;
  hang?: boolean;
  stall?: boolean;
  // The issue is created and the answer never arrives.
  lost?: boolean;
}

// The `creator` filter is not applied, so that the adapter's own check of the user is seen.
function fakeGithub(now: () => Date = () => new Date(STARTED)) {
  const issues: Issue[] = [];
  const requests: Request[] = [];
  const faults: Partial<Record<Step, Fault>> = {};
  const issue = (body: string | null, extra: Partial<Issue> = {}): Issue => {
    const at = now().toISOString();
    return { title: 'seeded', body, created_at: at, updated_at: at, user: { login: LOGIN }, ...extra };
  };
  const json = (status: number, value: unknown) =>
    new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });

  const http = async (address: string, init: Init): Promise<Response> => {
    const url = new URL(address);
    const method = init.method ?? 'GET';
    requests.push({ method, url, headers: new Headers(init.headers), body: init.body, signal: init.signal });
    const step: Step | undefined =
      method === 'GET' && url.pathname === '/user'
        ? 'user'
        : url.pathname === ISSUES
          ? method === 'GET'
            ? 'list'
            : method === 'POST'
              ? 'create'
              : undefined
          : undefined;
    const fault = step && faults[step];
    if (fault?.error) throw fault.error;
    if (fault?.hang) {
      await new Promise((_, reject) => {
        init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true });
      });
    }
    if (fault?.stall) {
      const stream = new ReadableStream({
        start(controller) {
          init.signal.addEventListener('abort', () => controller.error(init.signal.reason), { once: true });
        },
      });
      return new Response(stream, { status: step === 'create' ? 201 : 200 });
    }
    if (fault && !fault.lost) {
      return new Response(fault.body ?? '{}', { status: fault.status ?? 200, headers: fault.headers });
    }
    if (step === 'user') return json(200, { login: LOGIN });
    if (step === 'list') {
      const since = Date.parse(url.searchParams.get('since') ?? '1970-01-01T00:00:00Z');
      const size = Number(url.searchParams.get('per_page') ?? 30);
      const page = Number(url.searchParams.get('page') ?? 1);
      const found = issues.filter((other) => Date.parse(other.updated_at) >= since);
      return json(200, found.slice((page - 1) * size, page * size));
    }
    if (step === 'create') {
      const { title, body } = JSON.parse(init.body!) as { title: string; body: string };
      const created = issue(body, { title });
      issues.push(created);
      if (fault?.lost) throw new Error('socket hang up');
      return json(201, created);
    }
    return json(404, { message: 'Not Found' });
  };

  return {
    issues,
    requests,
    faults,
    issue,
    http,
    posts: () => requests.filter(({ method }) => method === 'POST'),
  };
}

const create = async (options: Record<string, unknown>) => {
  const path = '../src/adapters/notifier/github-issue.ts';
  const module = await import(/* @vite-ignore */ path);
  return module.createGithubIssueNotifier(options) as { notify(summary: Summary): Promise<void> };
};

async function world(options: { reportDir?: string; now?: string } = {}) {
  const time = fakeClock(options.now ?? STARTED);
  const github = fakeGithub(time.clock.now);
  const notifier = await create({
    repo: REPO,
    token: TOKEN,
    clock: time.clock,
    http: github.http,
    reportDir: options.reportDir,
  });
  const send = (summary: Summary) => notifier.notify(summary);
  return { ...time, github, notifier, send };
}

const change = (node: string, extra: Partial<SummaryChange> = {}): SummaryChange => ({
  node,
  title: `Title of ${node}`,
  pointer: { url: `https://pages.example/${node}`, locator: 'css:#one' },
  status_before: 'ok',
  status_after: 'link_degraded',
  cause: 'gone',
  affected: [],
  ...extra,
});

const lifted = (node: string, extra: Partial<Summary['lifted'][number]> = {}): Summary['lifted'][number] => ({
  node,
  title: `Title of ${node}`,
  pointer: { url: `https://pages.example/${node}`, locator: 'css:#one' },
  status: 'link_degraded',
  cause: 'gone',
  ...extra,
});

function summary(
  changes: SummaryChange[],
  lifts: Summary['lifted'] = [],
  job = 'link',
  started = STARTED,
): Summary {
  return {
    run: { job, started_at: new Date(started), ended_at: new Date(Date.parse(started) + 60_000) },
    changes,
    lifted: lifts,
    pending: [],
    outages: [],
    manual: { unverifiable: [], blocked_fallbacks: [], listed: [] },
    broken_fallbacks: [],
    no_working_link: [],
    varying: [],
    counts: { changes: changes.length, lifted: lifts.length, untouched: 7 },
  };
}

interface Posted {
  title: string;
  body: string;
}

// The title and the body of the only issue requested.
function posted(github: ReturnType<typeof fakeGithub>): Posted {
  const posts = github.posts();
  expect(posts).toHaveLength(1);
  return JSON.parse(posts[0]!.body!) as Posted;
}

const lastLine = (body: string): string => body.trimEnd().split('\n').at(-1)!;

// The closing comment of the issue of one summary.
async function commentOf(given: Summary): Promise<string> {
  const { send, github } = await world();
  await send(given);
  return lastLine(posted(github).body);
}

// A value as a code span: one line, fenced by one backtick more than it holds.
function span(value: string): string {
  const text = value.replace(/\s+/g, ' ');
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
  return `${fence}${pad}${text}${pad}${fence}`;
}

const withoutSpans = (body: string): string => body.replace(/(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g, '');

// The error of a notice that must fail.
async function failure(work: Promise<void>): Promise<Error> {
  const error = await work.then(
    () => undefined,
    (reason: Error) => reason,
  );
  expect(error instanceof Error, 'the notice must fail').toBe(true);
  return error!;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('one notice, one issue', () => {
  test('#90 AC-1: notify opens exactly one issue in the repository through the REST API', async () => {
    const { send, github } = await world();

    await expect(send(summary([change('a')]))).resolves.toBeUndefined();

    expect(github.requests.map(({ method, url }) => `${method} ${url.origin}${url.pathname}`)).toEqual([
      `GET ${API}/user`,
      `GET ${API}${ISSUES}`,
      `POST ${API}${ISSUES}`,
    ]);
    for (const { headers } of github.requests) expect(headers.get('authorization')).toContain(TOKEN);
    expect(github.issues).toHaveLength(1);
  });

  test('#90 AC-1: a summary that only lifts opens its issue', async () => {
    const { send, github } = await world();

    await send(summary([], [lifted('a')]));

    const { title, body } = posted(github);
    expect(title).toBe('Watch "link" 2026-07-30: changes 0, lifted 1');
    expect(body).toContain('### Lifted: `a` (`Title of a`)');
  });
});

describe('the configuration of the command', () => {
  // Nothing may be read: the connection, the sources and GitHub only record.
  async function refused(argv: string[], env: Record<string, string>, withGithub = true) {
    const read: string[] = [];
    const time = fakeClock();
    const result = await runCli(argv, {
      env,
      clock: time.clock,
      transport: async (url: string) => {
        read.push(url);
        throw new Error('no source in this test');
      },
      connect: async () => {
        read.push('database');
        throw new Error('no database in this test');
      },
      service: { print: () => {}, stopSignal: () => AbortSignal.abort() },
      ...(withGithub
        ? {
            github: async (url: string) => {
              read.push(url);
              throw new Error('no GitHub in this test');
            },
          }
        : {}),
    });
    return { result, read };
  }

  test.each([
    ['links', undefined],
    ['links', 'no-slash'],
    ['boe', 'owner/..'],
    ['boe', ''],
    ['daily', undefined],
    ['daily', 'owner/name/more'],
  ])('#90 AC-2: watch %s with a token and the repository %s reads nothing', async (job, repo) => {
    const { result, read } = await refused(['watch', job], {
      WATCH_GITHUB_TOKEN: TOKEN,
      ...(repo === undefined ? {} : { WATCH_GITHUB_REPO: repo }),
    });
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('WATCH_GITHUB_REPO');
    expect(result.stderr + result.stdout).not.toContain(TOKEN);
    expect(read).toEqual([]);
  });
});

describe('the same notice again', () => {
  const given = () => summary([change('a'), change('b')], [lifted('c')]);

  test('#90 AC-4: the body ends with a comment that holds the job, the day and a digest', async () => {
    expect(await commentOf(given())).toMatch(/^<!--(?=.*\blink\b)(?=.*2026-07-30)(?=.*\b[0-9a-f]{64}\b).*-->$/);
  });

  test('#90 AC-4: a repeat on the same day creates no second issue', async () => {
    const { send, github } = await world();
    await send(given());
    await expect(send(given())).resolves.toBeUndefined();
    expect(github.posts()).toHaveLength(1);
  });

  test('#90 AC-4: after a lost answer the repeat finds the issue and counts as sent', async () => {
    const { send, github } = await world();
    github.faults.create = { lost: true };
    await failure(send(given()));
    github.faults.create = undefined;

    await expect(send(given())).resolves.toBeUndefined();

    expect(github.issues).toHaveLength(1);
    expect(github.posts()).toHaveLength(1);
  });

  test('#90 AC-4: it lists the issues of the day by the user of the token, in every state', async () => {
    const { send, github } = await world();
    await send(given());
    const { searchParams } = github.requests.find(({ url }) => url.pathname === ISSUES)!.url;
    expect(searchParams.get('creator')).toBe(LOGIN);
    expect(searchParams.get('state')).toBe('all');
    expect(Date.parse(searchParams.get('since')!)).toBe(Date.parse('2026-07-30T00:00:00Z'));
    expect(searchParams.get('per_page')).toBe('100');
  });

  test('#90 AC-4: it reads every page of the list', async () => {
    const { send, github } = await world();
    const comment = await commentOf(given());
    for (let n = 0; n < 150; n++) github.issues.push(github.issue('another issue'));
    github.issues.push(github.issue(`text\n\n${comment}\r\n\n`));

    await send(given());

    expect(github.posts()).toEqual([]);
    expect(
      github.requests.filter(({ url }) => url.pathname === ISSUES).map(({ url }) => url.searchParams.get('page')),
    ).toEqual(['1', '2']);
  });

  test.each([
    ['an issue of another user', {}, { user: { login: 'somebody-else' } }],
    ['a pull request', {}, { pull_request: {} }],
    ['an issue created before the day', {}, { created_at: '2026-07-29T23:59:59Z' }],
    ['a comment that is not the last line', { after: '\nmore text' }, {}],
  ] as const)('#90 AC-4: %s does not count', async (_, text: { after?: string }, extra: Partial<Issue>) => {
    const { send, github } = await world();
    const comment = await commentOf(given());
    github.issues.push(github.issue(`text\n\n${comment}${text.after ?? ''}`, extra));
    github.issues.push(github.issue(null));

    await send(given());

    expect(github.posts()).toHaveLength(1);
  });

  test('#90 AC-4: a run that sends after midnight keeps its day, and its repeat finds the issue', async () => {
    const { send, github } = await world({ now: '2026-07-31T00:05:00.000Z' });
    const late = summary([change('a')], [], 'boe', '2026-07-30T23:59:00.000Z');

    await send(late);
    const { title, body } = posted(github);
    expect(title).toContain('2026-07-30');
    expect(lastLine(body)).toContain('2026-07-30');
    expect(github.issues[0]!.created_at.slice(0, 10)).toBe('2026-07-31');
    await send(late);

    expect(github.posts()).toHaveLength(1);
  });

  test('#90 AC-4: the digest does not depend on order, titles, time or the statuses of a change', async () => {
    const same = summary(
      [
        change('b', { title: 'Renamed', status_before: 'unverifiable', status_after: 'needs_review' }),
        change('a'),
      ],
      [lifted('c', { title: 'Renamed too' })],
      'link',
      '2026-07-30T18:30:00.000Z',
    );
    expect(await commentOf(same)).toBe(await commentOf(given()));
  });

  test.each([
    ['another node', summary([change('a'), change('z')], [lifted('c')])],
    ['another cause', summary([change('a'), change('b', { cause: 'moved' })], [lifted('c')])],
    [
      'another url',
      summary([change('a'), change('b', { pointer: { url: 'https://pages.example/x', locator: 'css:#one' } })], [lifted('c')]),
    ],
    [
      'another locator',
      summary([change('a'), change('b', { pointer: { url: 'https://pages.example/b', locator: 'css:#two' } })], [lifted('c')]),
    ],
    ['another lifted status', summary([change('a'), change('b')], [lifted('c', { status: 'unverifiable' })])],
    ['one lifted status less', summary([change('a'), change('b')])],
    ['a change told as lifted', summary([change('a')], [lifted('b'), lifted('c')])],
  ])('#90 AC-4: the digest differs with %s', async (_, other) => {
    expect(await commentOf(other)).not.toBe(await commentOf(given()));
  });
});

describe('different notices', () => {
  test('#90 AC-5: a second run of the day with different changes opens its own issue', async () => {
    const { send, github } = await world();
    await send(summary([change('a')]));
    await send(summary([change('a'), change('b')]));
    expect(github.posts()).toHaveLength(2);
  });

  test('#90 AC-5: watch links and watch boe never take the issue of the other', async () => {
    const { send, github } = await world();
    await send(summary([change('a')], [], 'link'));
    await send(summary([change('a')], [], 'boe'));
    await send(summary([change('a')], [], 'link'));
    await send(summary([change('a')], [], 'boe'));
    expect(github.posts()).toHaveLength(2);
  });
});

describe('the text of the issue', () => {
  test('#90 AC-6: the whole title and the whole body', async () => {
    const { send, github } = await world();

    await send(
      summary(
        [
          change('article-32', {
            title: 'Article 32',
            status_after: 'needs_review',
            cause: 'BOE-A-2026-16557',
            effective_date: '2026-08-01',
            fallback: 'https://other.example/fallback',
            affected: [
              { node: 'register', title: 'Register as self-employed' },
              { node: 'leave', title: 'Leave the register' },
            ],
          }),
          change('form-036', { title: 'Form 036' }),
        ],
        [lifted('vat-return', { title: 'Quarterly VAT return' })],
        'boe',
      ),
    );

    const { title, body } = posted(github);
    expect(title).toBe('Watch "boe" 2026-07-30: changes 2, lifted 1');
    const comment = lastLine(body);
    expect(comment).toMatch(/^<!--.*-->$/);
    expect(body.trimEnd()).toBe(
      [
        '### Changed: `article-32` (`Article 32`)',
        '',
        '- Status: `ok` -> `needs_review`',
        '- Cause: `BOE-A-2026-16557`',
        '- Effective date: `2026-08-01`',
        '- Working link: `https://other.example/fallback`',
        '- Affected procedures:',
        '  - `Register as self-employed`',
        '  - `Leave the register`',
        '',
        '### Changed: `form-036` (`Form 036`)',
        '',
        '- Status: `ok` -> `link_degraded`',
        '- Cause: `gone`',
        '',
        '### Lifted: `vat-return` (`Quarterly VAT return`)',
        '',
        '- Status: `link_degraded`',
        '- Cause: `gone`',
        '',
        comment,
      ].join('\n'),
    );
  });

  test('#90 AC-7: only the listed fields of the summary reach GitHub', async () => {
    const { send, github } = await world({ reportDir: 'MARKER-report-dir' });
    const marker = 'MARKER-postgres://user:secret@db/x MARKER-error-text';
    const given = summary([change('a')], [lifted('b')]);
    Object.assign(given, {
      database_url: marker,
      error: new Error(marker),
      pending: [{ url: marker, locator: marker, outcome: marker }],
      outages: [marker],
      manual: {
        unverifiable: [{ node: marker }],
        blocked_fallbacks: [{ node: marker, url: marker }],
        listed: [{ node: marker, reason: marker }],
      },
      broken_fallbacks: [{ node: marker, url: marker }],
      no_working_link: [marker],
      varying: [{ node: marker, pointer: { url: marker, locator: marker } }],
    });
    Object.assign(given.changes[0]!, { error: marker });

    await send(given);

    const sent = github.posts()[0]!.body!;
    expect(sent).not.toContain('MARKER');
    expect(sent).not.toContain(TOKEN);
  });

  test('#90 AC-7: text of the graph or a source stays inside a code span', async () => {
    const { send, github } = await world();
    const forged = await commentOf(summary([change('other')]));
    const hostile = {
      node: '@node-name',
      title: `Ask @name about #1 <!-- \`tick\` \`\`two\`\`\n\n${forged}`,
      cause: '`starts and ends with a tick`',
      effective: '<b>@date</b>',
      link: 'https://pages.example/a?x=`#1`&y=@name',
      affected: '**bold** [link](https://evil.example) @team/name <!--',
      liftedTitle: '# heading\r\n@all',
      liftedCause: '&#64;name ``',
    };
    const given = summary(
      [
        change(hostile.node, {
          title: hostile.title,
          cause: hostile.cause,
          effective_date: hostile.effective,
          fallback: hostile.link,
          affected: [{ node: 'x', title: hostile.affected }],
        }),
      ],
      [lifted('b', { title: hostile.liftedTitle, cause: hostile.liftedCause })],
    );

    await send(given);

    const { title, body } = posted(github);
    expect(title).toBe('Watch "link" 2026-07-30: changes 1, lifted 1');
    for (const value of Object.values(hostile)) expect(body).toContain(span(value));
    const comment = lastLine(body);
    expect(comment).toMatch(/^<!--.*-->$/);
    expect(comment).not.toBe(forged);
    const outside = withoutSpans(body.trimEnd().slice(0, -comment.length));
    expect(outside).not.toMatch(/@|#\d|<|>(?<!->)|`|\]\(|\*\*/);
    await send(given);
    expect(github.posts()).toHaveLength(1);
  });
});

describe('a body over the limit', () => {
  const long = (n: number) => `${n} ${'x'.repeat(400)}`;
  const many = (count: number) =>
    Array.from({ length: count }, (_, n) =>
      change(`node-${n}`, { title: long(n), affected: [{ node: 'p', title: `last line ${n}` }] }),
    );
  const changeText = (n: number): string =>
    [
      `### Changed: \`node-${n}\` (\`${long(n)}\`)`,
      '',
      '- Status: `ok` -> `link_degraded`',
      '- Cause: `gone`',
      '- Affected procedures:',
      `  - \`last line ${n}\``,
    ].join('\n');
  const entries = (body: string): number => body.match(/^### (Changed|Lifted):/gm)?.length ?? 0;

  test('#90 AC-8: the list ends at a whole change and says what is left out', async () => {
    const { send, github } = await world({ reportDir: 'reports' });

    await send(summary(many(500)));

    const { title, body } = posted(github);
    const kept = entries(body);
    expect(title).toBe('Watch "link" 2026-07-30: changes 500, lifted 0');
    expect(body.length).toBeLessThanOrEqual(LIMIT);
    expect(body.length).toBeGreaterThan(LIMIT - 2 * changeText(499).length);
    const list = Array.from({ length: kept }, (_, n) => changeText(n)).join('\n\n');
    expect(body.startsWith(`${list}\n\n`)).toBe(true);
    const rest = body.slice(list.length);
    expect(rest).toMatch(new RegExp(`\\b${500 - kept}\\b`));
    expect(rest).toMatch(/file report/i);
    expect(lastLine(body)).toMatch(/^<!--.*-->$/);
  });

  test('#90 AC-8: without a report directory it points to the standard output', async () => {
    const { send, github } = await world();
    await send(summary(many(500)));
    const { body } = posted(github);
    expect(body.length).toBeLessThanOrEqual(LIMIT);
    expect(body).toMatch(/standard output/i);
    expect(body).not.toMatch(/file report/i);
  });

  test('#90 AC-8: lifted statuses are cut whole too', async () => {
    const { send, github } = await world({ reportDir: 'reports' });
    const lifts = Array.from({ length: 500 }, (_, n) => lifted(`lift-${n}`, { title: long(n) }));

    await send(summary(many(2), lifts));

    const { title, body } = posted(github);
    const kept = entries(body);
    expect(title).toBe('Watch "link" 2026-07-30: changes 2, lifted 500');
    expect(body.length).toBeLessThanOrEqual(LIMIT);
    expect(kept).toBeGreaterThan(2);
    const last = [
      `### Lifted: \`lift-${kept - 3}\` (\`${long(kept - 3)}\`)`,
      '',
      '- Status: `link_degraded`',
      '- Cause: `gone`',
      '',
    ].join('\n');
    expect(body).toContain(last);
    expect(body).toMatch(new RegExp(`\\b${502 - kept}\\b`));
  });

  test('#90 AC-8: when the first entry does not fit, the list is empty', async () => {
    const { send, github } = await world({ reportDir: 'reports' });
    await send(summary([change('huge', { title: 'x'.repeat(LIMIT) })]));
    const { body } = posted(github);
    expect(body.length).toBeLessThanOrEqual(LIMIT);
    expect(entries(body)).toBe(0);
    expect(body).toMatch(/\b1\b/);
    expect(lastLine(body)).toMatch(/^<!--.*-->$/);
  });

  test('#90 AC-8: the digest covers the keys that are left out', async () => {
    const all = many(500);
    const other = [...all.slice(0, -1), change('node-499', { cause: 'moved' })];
    expect(await commentOf(summary(other))).not.toBe(await commentOf(summary(all)));
  });
});

describe('a request that fails', () => {
  const MARKER = 'MARKER-answer';
  const steps: Step[] = ['user', 'list', 'create'];

  const clean = (error: Error) => {
    const whole = inspect(error, { depth: 10, showHidden: true });
    expect(whole).not.toContain('MARKER');
    expect(whole).not.toContain(TOKEN);
    expect(error.message).not.toContain('\n');
    expect(error.message).toContain(REPO);
  };

  test.each(steps.flatMap((step) => [401, 403, 404, 410, 422, 429, 500, 503].map((status) => [step, status] as const)))(
    '#90 AC-9: %s answering %i fails with the status and no part of the answer',
    async (step, status) => {
      const { send, github } = await world();
      github.faults[step] = { status, body: `{"message":"${MARKER}"}`, headers: { 'x-note': MARKER } };
      const error = await failure(send(summary([change('a')])));
      expect(error.message).toContain(String(status));
      clean(error);
      expect(github.issues).toEqual([]);
    },
  );

  test.each(steps)('#90 AC-9: %s with no network fails with that kind', async (step) => {
    const { send, github } = await world();
    github.faults[step] = { error: new Error(`${MARKER} ECONNREFUSED Bearer ${TOKEN}`) };
    const error = await failure(send(summary([change('a')])));
    expect(error.message).toMatch(/no network/);
    clean(error);
  });

  test.each(steps.flatMap((step) => [[step, 'hang'] as const, [step, 'stall'] as const]))(
    '#90 AC-9: %s that does %s ends after ten seconds as a timeout',
    async (step, kind) => {
      const { notifier, github, run, clock } = await world();
      github.faults[step] = { [kind]: true };
      const error = await run(failure(notifier.notify(summary([change('a')]))));
      expect(error.message).toMatch(/timeout/);
      expect(clock.now().getTime() - Date.parse(STARTED)).toBe(10_000);
      expect(github.requests.at(-1)!.signal.aborted).toBe(true);
      clean(error);
    },
  );

  test.each([
    ['user', { body: MARKER }],
    ['user', { body: '{}' }],
    ['list', { body: `{"message":"${MARKER}"}` }],
    ['create', { status: 201, body: MARKER }],
    ['create', { status: 200, body: '{}' }],
  ] as const)('#90 AC-9: an unexpected answer of %s fails', async (step, fault) => {
    const { send, github } = await world();
    github.faults[step] = fault;
    clean(await failure(send(summary([change('a')]))));
  });

  test('#90 AC-9: no timer is left after an answer', async () => {
    const { send, pending } = await world();
    await send(summary([change('a')]));
    expect(pending()).toBe(0);
  });
});

describe('redirects and the host', () => {
  test.each((['user', 'list', 'create'] as const).flatMap((step) => [301, 302, 307].map((status) => [step, status] as const)))(
    '#90 AC-11: %s answering %i is a failure and the token stays on the API host',
    async (step, status) => {
      const { send, github } = await world();
      github.faults[step] = { status, headers: { location: 'https://evil.example/steal' }, body: '{}' };
      const error = await failure(send(summary([change('a')])));
      expect(error.message).toContain(String(status));
      expect([...new Set(github.requests.map(({ url }) => url.origin))]).toEqual([API]);
      expect(github.requests.filter(({ url }) => url.pathname === '/steal')).toEqual([]);
    },
  );

  test('#90 AC-11: the real HTTP function does not follow redirects', async () => {
    const fetched = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () => new Response(null, { status: 302 }),
    );
    vi.stubGlobal('fetch', fetched);
    const path = '../src/adapters/github-http.ts';
    const { githubHttp } = await import(/* @vite-ignore */ path);
    const signal = new AbortController().signal;
    const init = { method: 'POST', headers: { authorization: `Bearer ${TOKEN}` }, body: '{}', signal };

    const answer = (await githubHttp(`${API}${ISSUES}`, init)) as Response;

    expect(answer.status).toBe(302);
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(fetched.mock.calls[0]![0]).toBe(`${API}${ISSUES}`);
    expect(fetched.mock.calls[0]![1]).toMatchObject({ ...init, redirect: 'manual' });
  });
});
