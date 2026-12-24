import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, onTestFinished, test } from 'vitest';
import type { GraphError } from '../src/index';
import { graph, node, readFixture, registry, repoUrl, run, vocabulary, type Files } from './helpers';

const ROOT = fileURLToPath(repoUrl(''));
const ENTRY = fileURLToPath(repoUrl('packages/graph-schema/bin/graph.ts'));
const INVALID = 'packages/graph-schema/test/fixtures/invalid';
const USAGE = 'Usage: pnpm graph validate [--json] <dir|file>...';
const SLOW = { timeout: 180_000 };

function spawn(command: string, args: string[], cwd = ROOT) {
  const env = { ...process.env };
  delete env.MAKEFLAGS;
  delete env.MAKELEVEL;
  const result = spawnSync(command, args, {
    cwd,
    env,
    encoding: 'utf8',
    timeout: 60_000,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

const cli = (args: string[], cwd?: string) => spawn(process.execPath, [ENTRY, ...args], cwd);
const pnpm = (args: string[]) => spawn('pnpm', ['graph', ...args]);

// A temporary directory holding these files, removed when the test ends.
function directory(files: Record<string, string> = {}): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'graph-cli-')));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
}

const fromRoot = (path: string): string => relative(ROOT, path);

const VERSION = registry().graph_version;
const ok = (lifeEvents: number, procedures: number, steps: number, version = VERSION): string =>
  `OK graph ${version} — ${lifeEvents} life events, ${procedures} procedures, ${steps} steps, 0 errors\n`;

// A vocabulary of its own: another version and one more node type.
const OWN_VERSION = '9.8.7';
const ownVocabulary = vocabulary
  .replace(`graph_version: ${VERSION}`, `graph_version: ${OWN_VERSION}`)
  .replace(
    'node_types:\n',
    'node_types:\n  - name: Widget\n    fallback_url_required: false\n    fields: []\n',
  );

const widget = graph(node('step-a'), node('widget-a', { type: 'Widget' }));

const lifeEvent = (id: string): string => node(id, { type: 'LifeEvent' });
const procedure = (id: string): string =>
  node(id, { type: 'Procedure', fallback_url: `https://example.org/${id}/other` });

// 2 life events, 1 procedure, 3 steps and one node that is not counted, over nested files.
const counted = {
  'events.yaml': graph(lifeEvent('event-a'), lifeEvent('event-b'), procedure('procedure-a')),
  'sub/deeper/steps.yml': graph(
    node('step-a'),
    node('step-b'),
    node('step-c'),
    node('document-a', { type: 'Document' }),
  ),
};

const oneError = graph(node('step-a', { url: undefined }));
const severalErrors = graph(
  node('Bad_Id', { url: undefined }),
  node('step-a', { colour: 'red', status: 'done' }),
);

// The errors the package reports for these files, with `file` named below `prefix`.
async function errorsBelow(prefix: string, files: Files, vocabularyText?: string) {
  const result = await run(files, vocabularyText);
  if (result.ok) throw new Error('expected the input to be invalid');
  return result.errors.map((error) => ({ ...error, file: `${prefix}${error.file}` }));
}

// The errors of one file argument: `file` is the argument itself.
const errorsAs = (arg: string, text: string) => errorsBelow('', [{ file: arg, text }]);

const lines = (errors: GraphError[]): string =>
  errors
    .map(({ file, line, path, message }) => {
      const where = path === '' ? `${file}:${line}` : `${file}:${line} ${path}`;
      return `${where}: ${message}\n`.replace(/\n(?!$)/g, ' ');
    })
    .join('');

const noStackTrace = (stderr: string): void => expect(stderr).not.toMatch(/^\s+at /m);

describe('graph validate: arguments', () => {
  test('T22 AC-1: a directory with its own vocabulary uses it', SLOW, () => {
    const dir = directory({ 'vocabulary.yaml': ownVocabulary, 'a.yaml': widget });
    expect(cli(['validate', dir])).toMatchObject({ status: 0, stdout: ok(0, 0, 1, OWN_VERSION) });
  });

  test('T22 AC-1: a directory without one and a file use graph/vocabulary.yaml', SLOW, async () => {
    const dir = directory({ 'a.yaml': widget });
    const file = join(directory({ 'vocabulary.yaml': ownVocabulary, 'a.yaml': widget }), 'a.yaml');
    const expected = [
      ...(await errorsBelow(`${dir}/`, [{ file: 'a.yaml', text: widget }])),
      ...(await errorsAs(file, widget)),
    ];
    expect(cli(['validate', dir, file])).toMatchObject({ status: 1, stdout: lines(expected) });
  });

  test('T22 AC-1: each argument is its own graph, in argument order', SLOW, () => {
    const own = directory({ 'vocabulary.yaml': ownVocabulary, 'a.yaml': widget });
    const plain = directory({ 'a.yaml': graph(node('step-a')) });
    const file = join(directory({ 'a.yaml': graph(node('step-a')) }), 'a.yaml');
    expect(cli(['validate', own, plain, file])).toMatchObject({
      status: 0,
      stdout: ok(0, 0, 1, OWN_VERSION) + ok(0, 0, 1) + ok(0, 0, 1),
    });
  });

  test('T22 AC-1: the default vocabulary does not depend on the working directory', SLOW, () => {
    const dir = directory({ 'a.yaml': graph(node('step-a')) });
    expect(cli(['validate', join(dir, 'a.yaml')], dir)).toMatchObject({
      status: 0,
      stdout: ok(0, 0, 1),
    });
  });
});

describe('graph validate: valid graphs', () => {
  test('T22 AC-2: prints one OK line with the three counts', SLOW, async () => {
    const files = Object.entries(counted).map(([file, text]) => ({ file, text }));
    expect((await run(files)).ok).toBe(true);
    const dir = directory(counted);
    expect(cli(['validate', dir])).toMatchObject({ status: 0, stdout: ok(2, 1, 3), stderr: '' });
  });

  test('T22 AC-2: a directory with no graph files has zero nodes', SLOW, () => {
    expect(cli(['validate', directory()])).toMatchObject({ status: 0, stdout: ok(0, 0, 0) });
  });

  test('T22 AC-2: the real graph/ is valid through pnpm', SLOW, () => {
    const result = pnpm(['validate', 'graph/']);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(
      /^OK graph \d+\.\d+\.\d+ — \d+ life events, \d+ procedures, \d+ steps, 0 errors\n$/,
    );
    const entries = readdirSync(repoUrl('graph'), { recursive: true, encoding: 'utf8' });
    const content = entries.filter((path) => /\.ya?ml$/.test(path) && path !== 'vocabulary.yaml');
    if (content.length === 0) expect(result.stdout).toBe(ok(0, 0, 0));
  });
});

describe('graph validate: errors', () => {
  test.each([
    ['one error', oneError],
    ['several errors', severalErrors],
    ['an error with an empty path', 'nodes: [\n'],
  ])('T22 AC-3: a file with %s prints one line per error', SLOW, async (_, text) => {
    const file = fromRoot(join(directory({ 'a.yaml': text }), 'a.yaml'));
    const expected = lines(await errorsAs(file, text));
    expect(cli(['validate', file])).toMatchObject({ status: 1, stdout: expected });
  });

  test.each([
    ['relative', (dir: string) => fromRoot(dir)],
    ['relative with a final /', (dir: string) => `${fromRoot(dir)}/`],
    ['relative starting with ./', (dir: string) => `./${fromRoot(dir)}`],
    ['absolute', (dir: string) => dir],
  ])('T22 AC-3: a %s directory names files below the argument', SLOW, async (_, argOf) => {
    const files = [
      { file: 'b.yaml', text: severalErrors },
      { file: 'sub/a.yaml', text: graph(node('step-z', { locator: undefined })) },
    ];
    const dir = directory(Object.fromEntries(files.map(({ file, text }) => [file, text])));
    const arg = argOf(dir);
    const expected = lines(await errorsBelow(`${arg.replace(/\/$/, '')}/`, files));
    expect(cli(['validate', arg])).toMatchObject({ status: 1, stdout: expected });
  });

  test('T22 AC-3: an error in the own vocabulary names <dir>/vocabulary.yaml', SLOW, async () => {
    const broken = 'graph_version: nope\n';
    const dir = directory({ 'vocabulary.yaml': broken, 'a.yaml': graph(node('step-a')) });
    const arg = fromRoot(dir);
    const files = [{ file: 'a.yaml', text: graph(node('step-a')) }];
    const expected = await errorsBelow(`${arg}/`, files, broken);
    expect(expected[0]?.file).toBe(`${arg}/vocabulary.yaml`);
    expect(cli(['validate', arg])).toMatchObject({ status: 1, stdout: lines(expected) });
  });

  test('T22 AC-3: a line break in a message or path prints as one space', SLOW, async () => {
    const text = graph(node('step-a', { '"one\\ntwo"': 'red' }));
    const file = join(directory({ 'a.yaml': text }), 'a.yaml');
    const errors = await errorsAs(file, text);
    expect(errors[0]?.message).toContain('\n');
    expect(cli(['validate', file])).toMatchObject({ status: 1, stdout: lines(errors) });
  });

  test('T22 AC-3: valid and invalid graphs mix in argument order', SLOW, async () => {
    const dir = directory({ 'good.yaml': graph(node('step-a')), 'bad.yaml': oneError });
    const good = join(dir, 'good.yaml');
    const bad = join(dir, 'bad.yaml');
    const errors = lines(await errorsAs(bad, oneError));
    expect(cli(['validate', good, bad, good])).toMatchObject({
      status: 1,
      stdout: ok(0, 0, 1) + errors + ok(0, 0, 1),
    });
  });
});

describe('graph validate --json', () => {
  const keys = ['code', 'file', 'line', 'message', 'path'];

  test('T22 AC-4: prints [] through pnpm when every graph is valid', SLOW, () => {
    const result = pnpm(['validate', '--json', 'graph/', directory(counted)]);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual([]);
  });

  test('T22 AC-4: prints one item per error through pnpm', SLOW, async () => {
    const bad = `${INVALID}/bad-id.yaml`;
    const several = join(directory({ 'a.yaml': severalErrors }), 'a.yaml');
    const expected = [
      ...(await errorsAs(bad, readFixture('invalid/bad-id.yaml'))),
      ...(await errorsAs(several, severalErrors)),
    ];
    const result = pnpm(['validate', bad, '--json', 'graph', several]);
    expect(result.status).toBe(1);
    const items = JSON.parse(result.stdout) as GraphError[];
    expect(items).toEqual(expected);
    for (const item of items) expect(Object.keys(item).sort()).toEqual(keys);
  });

  test.each([0, 1, 2])('T22 AC-4: accepts --json at position %i of the paths', SLOW, (position) => {
    const dir = directory({ 'a.yaml': graph(node('step-a')) });
    const args = [dir, dir];
    args.splice(position, 0, '--json');
    const result = cli(['validate', ...args]);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual([]);
  });

  test('T22 AC-4: keeps line breaks in the JSON text', SLOW, async () => {
    const text = graph(node('step-a', { '"one\\ntwo"': 'red' }));
    const file = join(directory({ 'a.yaml': text }), 'a.yaml');
    const result = cli(['validate', '--json', file]);
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout)).toEqual(await errorsAs(file, text));
  });

  test('T22 AC-4: long output through a pipe is not cut', SLOW, async () => {
    const nodes = Array.from({ length: 1500 }, (_, i) => node(`step-${i}`, { url: undefined }));
    const text = graph(...nodes);
    const file = join(directory({ 'a.yaml': text }), 'a.yaml');
    const result = cli(['validate', '--json', file]);
    expect(result.status).toBe(1);
    expect((JSON.parse(result.stdout) as unknown[]).length).toBe(1500);
  });
});

describe('graph validate: invalid fixtures', () => {
  test('T22 AC-5: every entry of fixtures/invalid/ gets at least one error', SLOW, () => {
    const args = readdirSync(repoUrl(INVALID)).map((name) => `${INVALID}/${name}`);
    expect(args.length).toBeGreaterThan(0);
    const result = cli(['validate', ...args]);
    expect(result.status).toBe(1);
    const output = result.stdout.split('\n');
    const unreported = args.filter(
      (arg) => !output.some((line) => line.startsWith(`${arg}:`) || line.startsWith(`${arg}/`)),
    );
    expect(unreported).toEqual([]);
  });
});

describe('make harness', () => {
  test('T22 AC-6: also validates graph/', SLOW, () => {
    const result = spawn('make', ['-n', 'harness']);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('pnpm graph validate graph/');
  });
});

describe('graph validate: failures that are not validation errors', () => {
  const missing = 'no-such-dir/missing.yaml';
  const valid = 'graph';
  const invalid = `${INVALID}/bad-id.yaml`;

  test.each([
    ['alone', [missing], [missing]],
    ['next to a valid one', [valid, missing], [missing]],
    ['next to an invalid one', [invalid, missing], [missing]],
    ['twice', [missing, valid, './also-missing/'], [missing, './also-missing/']],
  ])('T22 AC-7: a missing path %s is reported and nothing runs', SLOW, (_, paths, absent) => {
    for (const json of [[], ['--json']]) {
      const result = cli(['validate', ...json, ...paths]);
      expect(result).toMatchObject({ status: 1, stdout: '' });
      for (const path of absent) {
        expect(result.stderr).toContain(`${path}: no such file or directory`);
      }
      noStackTrace(result.stderr);
    }
  });

  test.each([
    ['no subcommand', []],
    ['only --json', ['--json']],
    ['another subcommand', ['check', valid]],
    ['another subcommand with --json', ['check', '--json', valid]],
    ['no path', ['validate']],
    ['no path with --json', ['validate', '--json']],
    ['an unknown long option', ['validate', '--strict', valid]],
    ['an unknown short option', ['validate', valid, '-x']],
    ['an unknown option with --json', ['validate', '--json', '--help', valid]],
    ['--json before validate', ['--json', 'validate', valid]],
  ])('T22 AC-7: %s is wrong usage', SLOW, (_, args) => {
    const result = cli(args);
    expect(result).toMatchObject({ status: 1, stdout: '' });
    expect(result.stderr).toContain(USAGE);
    noStackTrace(result.stderr);
  });
});
