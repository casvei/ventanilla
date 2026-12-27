import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGraph, parseVocabulary } from '@ventanilla/graph-schema';
import { describe, expect, onTestFinished, test } from 'vitest';
import {
  decodeState,
  encodeState,
  procedurePath,
  subgraphFor,
  type Answers,
  type PathGraph,
} from '../src/index.ts';

const file = (path: string): string => fileURLToPath(new URL(`../../../${path}`, import.meta.url));
const ROOT = file('');
const ENTRY = file('packages/path/bin/path.ts');
const SEED = file('graph');
const FIXTURE = file('packages/path/test/fixtures/enum-graph.yaml');
const SLOW = { timeout: 180_000 };

const SEEDED = 'self-employed-registration';
const NO_NUMBER = 'has-social-security-number=false';
const QUESTION = '¿Tienes ya un número de la Seguridad Social?';
const STEPS = ['file-census-registration', 'request-social-security-number', 'register-in-reta'];
const TITLES = [
  'Presentar la declaración censal de alta',
  'Pedir el número de la Seguridad Social',
  'Solicitar el alta en el RETA',
];
const TECHNICIAN = 'Técnico, por cuenta propia';
const FORMS = [
  'pnpm path <procedure>',
  'pnpm path diff <old-graph> <new-graph> <procedure>',
  'pnpm path encode <procedure>',
  'pnpm path decode <state>',
];

function spawn(command: string, args: string[], cwd = ROOT) {
  const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: '1' };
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
const pnpm = (args: string[]) => spawn('pnpm', ['path', ...args]);

function ok(result: ReturnType<typeof cli>): string {
  expect(result.status, result.stderr).toBe(0);
  return result.stdout;
}

// A temporary directory, removed when the test ends.
function temporary(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'path-cli-')));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function seedCopy(): string {
  const dir = temporary();
  cpSync(SEED, dir, { recursive: true });
  return dir;
}

function fixtureCopy(edit: (text: string) => string = (text) => text): string {
  const dir = temporary();
  copyFileSync(join(SEED, 'vocabulary.yaml'), join(dir, 'vocabulary.yaml'));
  writeFileSync(join(dir, 'enum-graph.yaml'), edit(readFileSync(FIXTURE, 'utf8')));
  return dir;
}

function replaceIn(path: string, from: string, to: string): void {
  const before = readFileSync(path, 'utf8');
  if (!before.includes(from)) throw new Error(`not found: ${from}`);
  writeFileSync(path, before.replace(from, to));
}

async function load(dir: string): Promise<PathGraph> {
  const loaded = await loadGraph(dir);
  const vocabulary = parseVocabulary(readFileSync(join(dir, 'vocabulary.yaml'), 'utf8'));
  if (!loaded.ok || !vocabulary.ok) throw new Error(`does not load: ${JSON.stringify(loaded)}`);
  return { ...loaded.model, graph_version: vocabulary.registry.graph_version };
}

// The spacing is not part of the contract: non-empty lines without their indentation.
const linesOf = (output: string): string[] =>
  output
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

// Each expected line appears, after the one before it.
function inOrder(lines: string[], expected: string[]): void {
  let from = 0;
  for (const line of expected) {
    const at = lines.indexOf(line, from);
    expect(at, `missing or out of order: ${line}\n${lines.join('\n')}`).toBeGreaterThanOrEqual(0);
    from = at + 1;
  }
}

// The lines after `start` and before the first of `ends` (or the end).
function between(lines: string[], start: string, ...ends: string[]): string[] {
  const from = lines.indexOf(start);
  expect(from, `missing: ${start}\n${lines.join('\n')}`).toBeGreaterThanOrEqual(0);
  const rest = lines.slice(from + 1);
  const to = rest.findIndex((line) => ends.includes(line));
  return to < 0 ? rest : rest.slice(0, to);
}

const link = (id: string, title: string): string => `- ${title} — https://example.org/${id}`;

describe('pnpm path <procedure>', () => {
  test('AC-1: runs through the root script and starts with title, id and version', SLOW, () => {
    const vocabulary = parseVocabulary(readFileSync(join(SEED, 'vocabulary.yaml'), 'utf8'));
    if (!vocabulary.ok) throw new Error('vocabulary does not parse');
    const output = ok(pnpm([SEEDED, '--answers', NO_NUMBER]));
    expect(linesOf(output)[0]).toBe(
      `Alta como trabajador autónomo (${SEEDED}) — graph ${vocabulary.registry.graph_version}`,
    );
  });

  test('AC-1: finds graph/ from the script, not from the current directory', SLOW, () => {
    const output = ok(cli([SEEDED], temporary()));
    expect(output).toContain(`(${SEEDED})`);
  });

  test('AC-2: prints every section, label and text in order', SLOW, () => {
    const lines = linesOf(ok(cli(['sample-procedure', '--graph', fixtureCopy()])));
    expect(lines[0]).toBe('Sample procedure (sample-procedure) — graph 1.0.0');
    expect(lines[1]).toBe('Status: needs_review');
    inOrder(lines.slice(2), [
      'Pending questions:',
      '- Do you have a sample permit? (has-permit: true | false)',
      `- How do you work? (work-mode: ${TECHNICIAN} | Empleado | modo=mixto)`,
      'Prerequisites:',
      'Steps:',
      '1. Sample step one',
      'First line. Second line.',
      'Requirements:',
      'Deadline: Within ten days.',
      'Channels:',
      link('sample-channel', 'Sample channel'),
      'Official page: Sample page A — https://example.org/sample-page-a',
      'Fallback: https://example.org/sample-page-a/other',
      'Official page: Sample page B — https://example.org/sample-page-b',
      'Fallback: https://example.org/sample-page-b/other',
      '2. Sample step two',
      'Obligations:',
      link('sample-return', 'Sample return'),
    ]);
  });

  test('AC-2: a group prints as "One of:", in prerequisites and inside a step', SLOW, () => {
    const lines = linesOf(ok(cli(['sample-procedure', '--graph', fixtureCopy()])));
    const before = between(lines, 'Prerequisites:', 'Steps:');
    const group = before.indexOf('One of:');
    expect(group).toBeGreaterThanOrEqual(0);
    const at = (id: string, title: string): number => before.indexOf(link(id, title));
    expect(at('sample-account', 'Sample account')).toBeGreaterThanOrEqual(0);
    expect(at('sample-card', 'Sample card')).toBeGreaterThan(group);
    expect(at('sample-certificate', 'Sample certificate')).toBeGreaterThan(
      at('sample-card', 'Sample card'),
    );

    const requirements = between(lines, 'Requirements:', 'Deadline: Within ten days.');
    expect(requirements).toContain(link('sample-form', 'Sample form'));
    inOrder(requirements, ['One of:', link('sample-permit-copy', 'Sample permit copy')]);
    inOrder(requirements, ['One of:', link('sample-proof', 'Sample proof')]);
  });

  test('AC-2: a group with a single option left still prints as "One of:"', SLOW, () => {
    const args = ['sample-procedure', '--graph', fixtureCopy(), '--answers', 'has-permit=false'];
    const lines = linesOf(ok(cli(args)));
    const requirements = between(lines, 'Requirements:', 'Deadline: Within ten days.');
    inOrder(requirements, ['One of:', link('sample-proof', 'Sample proof')]);
    expect(requirements).not.toContain(link('sample-permit-copy', 'Sample permit copy'));
  });

  test('AC-2: unknown applicability and statuses are shown on their elements', SLOW, () => {
    const lines = linesOf(ok(cli(['sample-procedure', '--graph', fixtureCopy()])));
    expect(between(lines, link('sample-permit-copy', 'Sample permit copy'), 'One of:',
      link('sample-proof', 'Sample proof'), 'Deadline: Within ten days.')).toEqual(
      expect.arrayContaining(['Depends on: has-permit', 'Status: needs_review']),
    );
    expect(between(lines, '2. Sample step two', 'Obligations:')).toEqual(
      expect.arrayContaining(['Depends on: work-mode', 'Status: needs_review']),
    );
    expect(
      between(lines, 'Official page: Sample page B — https://example.org/sample-page-b', '2. Sample step two'),
    ).toContain('Status: link_degraded');
  });

  test('AC-2: empty sections are left out', SLOW, () => {
    const lines = linesOf(ok(cli(['sample-plain-procedure', '--graph', fixtureCopy()])));
    expect(lines).toEqual([
      'Sample plain procedure (sample-plain-procedure) — graph 1.0.0',
      'Status: needs_review',
    ]);
  });

  test('AC-2: a procedure that does not apply', SLOW, () => {
    const args = ['sample-gated-procedure', '--graph', fixtureCopy(), '--answers', 'has-permit=false'];
    expect(linesOf(ok(cli(args)))).toEqual([
      'Sample gated procedure (sample-gated-procedure) — graph 1.0.0',
      'Status: needs_review',
      'Does not apply with these answers.',
    ]);
  });

  test('AC-2: unknown applicability of the procedure comes before the rest', SLOW, () => {
    const lines = linesOf(ok(cli(['sample-gated-procedure', '--graph', fixtureCopy()])));
    expect(lines.slice(1, 3).sort()).toEqual(['Depends on: has-permit', 'Status: needs_review']);
    expect(lines.slice(3)).toEqual([
      'Pending questions:',
      '- Do you have a sample permit? (has-permit: true | false)',
    ]);
  });

  test('AC-2: a withdrawn procedure', SLOW, () => {
    const lines = linesOf(ok(cli(['sample-withdrawn-procedure', '--graph', fixtureCopy()])));
    expect(lines).toEqual([
      'Sample withdrawn procedure (sample-withdrawn-procedure) — graph 1.0.0',
      'Status: withdrawn',
    ]);
  });

  test('AC-3: three numbered steps and Cl@ve registration once', SLOW, () => {
    const output = ok(cli([SEEDED, '--answers', NO_NUMBER]));
    inOrder(linesOf(output), TITLES.map((title, i) => `${i + 1}. ${title}`));
    expect(output.split('Registro en Cl@ve').length - 1).toBe(1);
  });

  test('AC-4: with the number, the step to ask for it is absent', SLOW, () => {
    const output = ok(cli([SEEDED, '--answers', 'has-social-security-number=true']));
    expect(output).toContain(TITLES[0]);
    expect(output).not.toContain(TITLES[1]);
  });

  test('AC-4: with no answers, the question and what depends on it', SLOW, () => {
    const output = ok(cli([SEEDED]));
    expect(output).toContain(QUESTION);
    expect(output).toContain('Depends on: has-social-security-number');
  });

  test.each<[string, string[], Answers]>([
    ['no answers', [], {}],
    ['an answer', ['--answers', NO_NUMBER], { 'has-social-security-number': false }],
  ])('AC-5: --json is stable and is the notebook, %s', SLOW, async (_, options, answers) => {
    const first = ok(cli([SEEDED, '--json', ...options]));
    expect(ok(cli([SEEDED, '--json', ...options]))).toBe(first);
    expect(JSON.parse(first)).toEqual(procedurePath(await load(SEED), SEEDED, answers));
  });
});

describe('pnpm path diff', () => {
  const diff = (old: string, current: string, ...options: string[]) =>
    ok(cli(['diff', old, current, SEEDED, ...options]));

  test('AC-6: equal copies have no changes', SLOW, () => {
    const [old, current] = [seedCopy(), seedCopy()];
    expect(linesOf(diff(old, current))).toEqual(['No changes']);
    expect(JSON.parse(diff(old, current, '--json'))).toEqual({ steps: [] });
  });

  test('AC-6: an edited title is one modified step', SLOW, () => {
    const [old, current] = [seedCopy(), seedCopy()];
    const title = `${TITLES[2]} (edited)`;
    replaceIn(join(current, 'becoming-self-employed.yaml'), `"${TITLES[2]}"`, `"${title}"`);
    expect(linesOf(diff(old, current))).toEqual([`${title} (register-in-reta): modified`]);
    expect(JSON.parse(diff(old, current, '--json'))).toEqual({
      steps: [{ id: 'register-in-reta', changes: ['modified'] }],
    });
  });

  test('AC-6: a step missing in the new graph keeps its old title', SLOW, () => {
    const current = fixtureCopy((text) => text.replace('        - {to: sample-step-two}\n', ''));
    // Both `has_step` and `precedes` name the step; only the first occurrence, `has_step`, goes.
    const output = ok(cli(['diff', fixtureCopy(), current, 'sample-procedure']));
    expect(linesOf(output)).toContain('Sample step two (sample-step-two): removed');
  });
});

describe('pnpm path encode and decode', () => {
  test('AC-7: decode gives back what encode received', SLOW, async () => {
    const args = ['encode', SEEDED, '--answers', NO_NUMBER, '--checked', STEPS[0]!];
    const state = ok(cli(args));
    expect(state).toMatch(/^\S+\n$/);
    expect(ok(cli([...args, '--checked', STEPS[0]!]))).toBe(state);
    const decoded = JSON.parse(ok(cli(['decode', state.trimEnd()])));
    const notebook = procedurePath(await load(SEED), SEEDED, {
      'has-social-security-number': false,
    });
    expect(decoded).toEqual({
      procedure: SEEDED,
      answers: { 'has-social-security-number': false },
      steps: notebook.steps.map(({ id, content_hash, status_hash }) => ({
        id,
        checked: id === STEPS[0],
        content_hash,
        status_hash,
      })),
    });
    expect(notebook.steps.map((step) => step.id)).toEqual(STEPS);
  });
});

describe('errors', () => {
  function fails(args: string[], ...messages: string[]): void {
    const result = cli(args);
    expect({ status: result.status, stdout: result.stdout }).toEqual({ status: 1, stdout: '' });
    for (const message of messages) expect(result.stderr).toContain(message);
    expect(result.stderr).not.toMatch(/^ {4}at /m);
  }

  const usage = ['Usage:', ...FORMS];

  test.each<[string, string[]]>([
    ['no arguments', []],
    ['an unknown option', [SEEDED, '--colour']],
    ['an option of another form', [SEEDED, '--checked', STEPS[0]!]],
    ['--graph on decode', ['decode', '1.e30', '--graph', 'graph']],
    ['too many arguments', [SEEDED, 'extra']],
    ['too few arguments', ['diff', 'graph', SEEDED]],
    ['an option without its value', [SEEDED, '--answers']],
    ['--graph twice', [SEEDED, '--graph', 'graph', '--graph', 'graph']],
  ])('AC-8: usage for %s', SLOW, (_, args) => {
    fails(args, ...usage);
  });

  test('AC-8: --answers without "="', SLOW, () => {
    fails([SEEDED, '--answers', 'has-permit'], 'has-permit', '<variable>=<value>');
  });

  test('AC-8: unknown procedure lists the available ids, sorted', SLOW, async () => {
    const ids = (await load(SEED)).nodes
      .filter((node) => node.type === 'Procedure')
      .map((node) => node.id)
      .sort();
    const result = cli(['no-such-procedure']);
    fails(['no-such-procedure'], 'no-such-procedure', ...ids);
    const positions = ids.map((id) => result.stderr.indexOf(id));
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  test.each(['old', 'new'])('AC-8: diff, procedure unknown in the %s graph', SLOW, (side) => {
    const seed = seedCopy();
    const other = fixtureCopy();
    const [old, current] = side === 'old' ? [other, seed] : [seed, other];
    fails(['diff', old, current, SEEDED], SEEDED, other, 'sample-procedure');
  });

  test('AC-8: a variable the procedure does not use lists the ones it uses', SLOW, async () => {
    const used = subgraphFor(await load(SEED), SEEDED).variables.map((variable) => variable.id);
    fails([SEEDED, '--answers', 'no-such-variable=true'], 'no-such-variable', ...used);
  });

  test('AC-8: a variable for a procedure that uses none', SLOW, () => {
    const args = ['sample-plain-procedure', '--graph', fixtureCopy(), '--answers', 'has-permit=true'];
    fails(args, 'has-permit', 'none');
  });

  test('AC-8: a value that a boolean does not accept', SLOW, () => {
    fails([SEEDED, '--answers', 'has-social-security-number=yes'], 'yes', 'true', 'false');
  });

  test('AC-8: a value that an enum does not accept', SLOW, () => {
    const args = ['sample-procedure', '--graph', fixtureCopy(), '--answers', 'work-mode= Empleado'];
    fails(args, ' Empleado', TECHNICIAN, 'modo=mixto');
  });

  test('AC-8: the same variable twice', SLOW, () => {
    fails(
      [SEEDED, '--answers', NO_NUMBER, '--answers', NO_NUMBER],
      'has-social-security-number',
    );
  });

  test('AC-8: --checked with a step that is not in the notebook', SLOW, () => {
    const args = ['encode', SEEDED, '--answers', 'has-social-security-number=true'];
    fails([...args, '--checked', STEPS[1]!], STEPS[1]!, STEPS[0]!, STEPS[2]!);
  });

  test('AC-8: a graph directory that does not exist', SLOW, () => {
    const missing = join(temporary(), 'missing');
    fails([SEEDED, '--graph', missing], missing, 'no such directory');
  });

  test('AC-8: a graph directory that is a file', SLOW, () => {
    const path = join(SEED, 'vocabulary.yaml');
    fails([SEEDED, '--graph', path], path, 'no such directory');
  });

  test('AC-8: an invalid graph', SLOW, () => {
    const dir = fixtureCopy((text) => text.replace('status: needs_review', 'status: done'));
    fails(['sample-procedure', '--graph', dir], dir, `pnpm graph validate ${dir}`);
  });

  test('AC-8: a directory without vocabulary.yaml', SLOW, () => {
    const dir = temporary();
    fails([SEEDED, '--graph', dir], `pnpm graph validate ${dir}`);
  });

  test.each([
    ['a damaged text', '1.!!!'],
    ['an unknown version', '9.e30'],
  ])('AC-8: decode with %s', SLOW, (_, state) => {
    let message = '';
    try {
      decodeState(state);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).not.toBe('');
    fails(['decode', state], message);
  });
});

describe('README', () => {
  test('AC-9: "Commands" documents the four forms and their options', () => {
    const readme = readFileSync(file('README.md'), 'utf8');
    const commands = readme.split(/^## /m).find((section) => section.startsWith('Commands')) ?? '';
    const wanted = [...FORMS, '--answers', '--graph', '--json', '--checked'];
    expect(wanted.filter((text) => !commands.includes(text))).toEqual([]);
  });
});

describe('an enum value with accents, a space and a comma', () => {
  const answer = `work-mode=${TECHNICIAN}`;

  test.each([
    ['node', cli],
    ['pnpm path', pnpm],
  ])('AC-10: stays intact through %s', SLOW, (_, run) => {
    const graph = ['--graph', fixtureCopy()];
    const notebook = JSON.parse(
      ok(run(['sample-procedure', ...graph, '--answers', answer, '--json'])),
    );
    expect(notebook.answers).toEqual({ 'work-mode': TECHNICIAN });
    const state = ok(run(['encode', 'sample-procedure', ...graph, '--answers', answer])).trimEnd();
    expect(JSON.parse(ok(run(['decode', state]))).answers).toEqual({ 'work-mode': TECHNICIAN });
    expect(encodeState(decodeState(state))).toBe(state);
  });

  test('AC-10: everything after the first "=" is the value', SLOW, () => {
    const args = ['sample-procedure', '--graph', fixtureCopy(), '--answers', 'work-mode=modo=mixto'];
    expect(JSON.parse(ok(cli([...args, '--json']))).answers).toEqual({ 'work-mode': 'modo=mixto' });
  });

  test('AC-8: diff accepts a value that either graph accepts', SLOW, () => {
    const current = fixtureCopy((text) => text.replace(', "modo=mixto"]', ']'));
    const args = ['diff', fixtureCopy(), current, 'sample-procedure'];
    ok(cli([...args, '--answers', 'work-mode=modo=mixto']));
  });
});
