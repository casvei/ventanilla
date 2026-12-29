import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Summary } from './summary-world.ts';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const A = 'https://pages.example/a';
const FALLBACK = 'https://other.example/fallback';
// Does not exist, and no test may create it.
const MISSING = 'no-such-report-dir';

const fixed = (
  started = '2026-03-02T10:00:00.000Z',
  ended = '2026-03-02T10:05:00.000Z',
): Summary => ({
  run: { job: 'link', started_at: new Date(started), ended_at: new Date(ended) },
  changes: [
    {
      node: 'register',
      title: 'Registrarse en el sistema',
      pointer: { url: A, locator: 'css:#one' },
      status_before: 'ok',
      status_after: 'link_degraded',
      cause: 'gone',
      fallback: FALLBACK,
      affected: [{ node: 'self', title: 'Darse de alta' }],
    },
  ],
  lifted: [],
  pending: [],
  outages: [],
  manual: { unverifiable: [], blocked_fallbacks: [], listed: [] },
  broken_fallbacks: [],
  no_working_link: [],
  varying: [],
  counts: { changes: 1, lifted: 0, untouched: 7 },
});

const textOf = async (summary: Summary): Promise<string> => {
  const { summaryText } = await import('../src/app/summary-text.ts');
  return summaryText(summary);
};

const build = async (reportDir?: string) => {
  const { createNotifier } = await import('../src/adapters/notifier/notifier.ts');
  const printed: string[] = [];
  const notifier = await createNotifier({
    reportDir,
    write: (text: string) => void printed.push(text),
  });
  return { notifier, printed };
};

let tmp: string;
beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'ventanilla-notifier-'));
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(tmp, { recursive: true, force: true });
});

describe('the readable text', () => {
  test('#84 AC-7: says the node, what changed, the working link and the affected procedures', async () => {
    expect((await textOf(fixed())).trimEnd()).toBe(
      [
        'Watch run "link", 2026-03-02T10:00:00.000Z to 2026-03-02T10:05:00.000Z',
        'Changes: 1. Lifted: 0. Untouched nodes: 7.',
        '',
        'Changed: register (Registrarse en el sistema)',
        `  Pointer: ${A} css:#one`,
        '  Status: ok -> link_degraded (gone)',
        `  Working link: ${FALLBACK}`,
        '  Affected procedures:',
        '  - self (Darse de alta)',
      ].join('\n'),
    );
  });
});

describe('delivery', () => {
  test('#84 AC-3: writes the JSON and the text outside the clone and prints the text', async () => {
    const { reportDay } = await import('../src/ports/notifier.ts');
    const summary = fixed('2026-03-02T10:00:00.007Z');
    const { notifier, printed } = await build(tmp);

    await notifier.notify(summary);

    const name = `${reportDay(summary.run.started_at)}-link-20260302100000007`;
    expect(readdirSync(tmp).sort()).toEqual([`${name}.json`, `${name}.md`]);
    const json = JSON.parse(readFileSync(join(tmp, `${name}.json`), 'utf8'));
    expect(json).toEqual(JSON.parse(JSON.stringify(summary)));
    const text = (await textOf(summary)).trimEnd();
    expect(readFileSync(join(tmp, `${name}.md`), 'utf8').trimEnd()).toBe(text);
    expect(printed.join('').trimEnd()).toBe(text);
  });

  test('#84 AC-3: two runs of one job on one day write different files', async () => {
    const { notifier } = await build(tmp);

    await notifier.notify(fixed('2026-03-02T10:00:00.000Z'));
    await notifier.notify(fixed('2026-03-02T10:00:00.001Z'));

    expect(readdirSync(tmp)).toHaveLength(4);
  });

  test.each<[string, Record<string, string>]>([
    ['unset', {}],
    ['empty', { WATCH_REPORT_DIR: '' }],
  ])('#84 AC-3: with the variable %s only standard output is used', async (_, env) => {
    const { loadWatchConfig } = await import('../src/config.ts');
    const { reportDir } = loadWatchConfig(env);
    const before = readdirSync(process.cwd());
    const { notifier, printed } = await build(reportDir);

    await notifier.notify(fixed());

    expect(reportDir).toBeUndefined();
    expect(printed.join('').trimEnd()).toBe((await textOf(fixed())).trimEnd());
    expect(readdirSync(process.cwd())).toEqual(before);
  });

  test('#84 AC-3: the variable names the directory', async () => {
    const { loadWatchConfig } = await import('../src/config.ts');

    expect(loadWatchConfig({ WATCH_REPORT_DIR: tmp }).reportDir).toBe(tmp);
  });

  test.each<[string, () => string]>([
    ['the clone itself', () => ROOT],
    ['a directory of the clone', () => join(ROOT, 'docs')],
    ['a relative path into the clone', () => relative(process.cwd(), join(ROOT, 'docs'))],
    ['a directory that does not exist yet', () => join(ROOT, MISSING, 'deeper')],
    [
      'a symbolic link into the clone',
      () => {
        symlinkSync(join(ROOT, 'docs'), join(tmp, 'link'));
        return join(tmp, 'link');
      },
    ],
    [
      'a missing directory behind a symbolic link into the clone',
      () => {
        symlinkSync(join(ROOT, 'docs'), join(tmp, 'link'));
        return join(tmp, 'link', MISSING);
      },
    ],
  ])('#84 AC-3: refuses %s and writes nothing', async (_, dir) => {
    const { createNotifier } = await import('../src/adapters/notifier/notifier.ts');
    const reportDir = dir();
    const listed = () => [readdirSync(ROOT), readdirSync(join(ROOT, 'docs'))];
    const before = listed();

    await expect(async () => createNotifier({ reportDir, write: () => {} })).rejects.toThrow(
      'WATCH_REPORT_DIR',
    );

    expect(listed()).toEqual(before);
    expect(existsSync(join(ROOT, MISSING))).toBe(false);
  });

  test('#84 AC-3: the clone is that of the code, not of the current directory', async () => {
    const { createNotifier } = await import('../src/adapters/notifier/notifier.ts');
    vi.spyOn(process, 'cwd').mockReturnValue(tmp);

    await expect(async () =>
      createNotifier({ reportDir: join(ROOT, 'docs'), write: () => {} }),
    ).rejects.toThrow('WATCH_REPORT_DIR');
  });

  test('#84 AC-3: the day is the GMT day of the start, also when the run ends after midnight', async () => {
    const { reportDay } = await import('../src/ports/notifier.ts');
    const summary = fixed('2026-03-02T23:59:59.999Z', '2026-03-03T00:04:00.000Z');
    const { notifier } = await build(tmp);

    await notifier.notify(summary);

    const day = reportDay(summary.run.started_at);
    expect(day.replaceAll('-', '')).toBe('20260302');
    expect(readdirSync(tmp).sort()).toEqual([
      `${day}-link-20260302235959999.json`,
      `${day}-link-20260302235959999.md`,
    ]);
  });

  test('#84 AC-3: a file that cannot be written fails the notice and prints nothing', async () => {
    const { notifier, printed } = await build(tmp);
    // A file where the directory was.
    rmSync(tmp, { recursive: true });
    writeFileSync(tmp, '');

    await expect(async () => notifier.notify(fixed())).rejects.toThrow();
    expect(printed).toEqual([]);
  });

  test('#84 AC-3: a standard output that fails fails the notice', async () => {
    const { createNotifier } = await import('../src/adapters/notifier/notifier.ts');
    const notifier = await createNotifier({
      reportDir: tmp,
      write: () => {
        throw new Error('closed');
      },
    });

    await expect(async () => notifier.notify(fixed())).rejects.toThrow('closed');
  });

  test('#84 AC-3: no adapter makes a network request', async () => {
    const connect = vi.spyOn(Socket.prototype, 'connect');
    const fetch = vi.spyOn(globalThis, 'fetch');
    const { notifier } = await build(tmp);

    await notifier.notify(fixed());

    expect([connect.mock.calls.length, fetch.mock.calls.length]).toEqual([0, 0]);
    const adapters = new URL('../src/adapters/notifier/', import.meta.url);
    const sources = readdirSync(adapters).map((f) => readFileSync(new URL(f, adapters), 'utf8'));
    const network = /node:(https?|http2|net|tls|dns|dgram)\b|\bfetch\s*\(/;
    expect(sources.filter((source) => network.test(source))).toHaveLength(0);
  });
});
