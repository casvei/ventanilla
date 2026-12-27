import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { loadGraph } from '@ventanilla/graph-schema';
import { ID_PATTERN } from '../../graph-schema/src/schema.ts';
import { describe, expect, expectTypeOf, test } from 'vitest';
import * as entry from '../src/index.ts';
import { decodeState, encodeState, PathError, type NotebookState } from '../src/index.ts';

const sample: NotebookState = {
  procedure: 'sample-procedure',
  answers: { 'a-c': true, ab: 'north' },
  steps: [
    { id: 'first-step', checked: true, content_hash: '0a1b', status_hash: '2c3d' },
    { id: 'second-step', checked: false, content_hash: '4e5f', status_hash: '6789' },
  ],
};

// The format of version 1, written by hand: it does not depend on the code under test.
const first = { i: 'first-step', c: true, h: '0a1b', t: '2c3d' };
const second = { i: 'second-step', c: false, h: '4e5f', t: '6789' };
const wire = { p: 'sample-procedure', a: { 'a-c': true, ab: 'north' }, s: [first, second] };
const json = JSON.stringify(wire);
const textOf = (payload: string | Uint8Array): string =>
  `1.${Buffer.from(payload).toString('base64url')}`;
const valid = textOf(json);
const of = (value: unknown): string => textOf(JSON.stringify(value));
const withStep = (patch: Record<string, unknown>): string =>
  of({ ...wire, s: [{ ...first, ...patch }, second] });
const without = (object: object, key: string): object =>
  Object.fromEntries(Object.entries(object).filter(([name]) => name !== key));

const payloadOf = (text: string): string => Buffer.from(text.slice(2), 'base64url').toString('utf8');

const roundTrip = (state: NotebookState): NotebookState => decodeState(encodeState(state));

// A string, so that a failure never serializes an error object.
function outcome(text: string): string {
  try {
    decodeState(text);
  } catch (error) {
    return error instanceof PathError ? error.code : `another error: ${String(error)}`;
  }
  return 'no error';
}

const hex = (seed: number): string => seed.toString(16).padStart(16, '0');
const manySteps = (count: number, id: (n: number) => string): NotebookState['steps'] =>
  Array.from({ length: count }, (_, n) => ({
    id: id(n),
    checked: n % 2 === 0,
    content_hash: hex(n),
    status_hash: hex(n + count),
  }));

describe('entry point', () => {
  // The types are checked by `typecheck`, not by Vitest.
  test('AC-1: it exports encodeState, decodeState, NotebookState and PathError', () => {
    expectTypeOf<NotebookState>().toEqualTypeOf<{
      procedure: string;
      answers: Record<string, boolean | string>;
      steps: { id: string; checked: boolean; content_hash: string; status_hash: string }[];
    }>();
    expectTypeOf(encodeState).toEqualTypeOf<(state: NotebookState) => string>();
    expectTypeOf(decodeState).toEqualTypeOf<(text: string) => NotebookState>();
    expect([typeof entry.encodeState, typeof entry.decodeState, typeof entry.PathError]).toEqual([
      'function',
      'function',
      'function',
    ]);
    expect('ID_PATTERN' in entry).toBe(false);
  });
});

describe('encodeState', () => {
  test('AC-2: it writes the version 1 format, with answer keys in code unit order', () => {
    const text = encodeState(sample);
    expect(text).toMatch(/^1\.[A-Za-z0-9_-]+$/);
    expect(payloadOf(text)).toBe(json);
    expect(text).toBe(valid);
  });

  test('AC-2: the order of the answers does not change the text, nor is the input mutated', () => {
    const reordered: NotebookState = { ...sample, answers: { ab: 'north', 'a-c': true } };
    expect(encodeState(reordered)).toBe(encodeState(sample));
    expect(Object.keys(reordered.answers)).toEqual(['ab', 'a-c']);
  });

  test('AC-7: 10 steps with 30-character ids take fewer than 2000 characters', () => {
    const id = (n: number): string => `step-${String(n).padStart(25, '0')}`;
    const state: NotebookState = {
      procedure: id(10),
      answers: {},
      steps: manySteps(10, id),
    };
    expect(state.steps.map((step) => step.id.length)).toEqual(Array(10).fill(30));
    expect(encodeState(state).length).toBeLessThan(2000);
  });

  test('AC-8: the payload holds only the listed keys', () => {
    const payload = JSON.parse(payloadOf(encodeState(sample))) as { s: object[] };
    expect(Object.keys(payload)).toEqual(['p', 'a', 's']);
    expect(payload.s.map((step) => Object.keys(step))).toEqual([
      ['i', 'c', 'h', 't'],
      ['i', 'c', 'h', 't'],
    ]);
  });

  test('AC-8: extra properties of the input are left out', () => {
    const extended = {
      ...sample,
      note: 'left out',
      steps: sample.steps.map((step) => ({ ...step, title: 'left out' })),
    };
    expect(encodeState(extended)).toBe(valid);
  });
});

describe('round trip', () => {
  test.each<[string, NotebookState]>([
    ['no answers', { ...sample, answers: {} }],
    [
      'boolean and text answers with accents, commas and an emoji',
      { ...sample, answers: { yes: true, no: false, place: 'Ávila, León, señal 🚗', empty: '' } },
    ],
    ['no steps', { ...sample, steps: [] }],
    ['200 steps', { ...sample, steps: manySteps(200, (n) => `step-${n}`) }],
    ['a variable named constructor', { ...sample, answers: { constructor: 'x' } }],
  ])('AC-3: %s', (_name, state) => {
    expect(roundTrip(state)).toStrictEqual(state);
  });

  test('AC-9: every procedure of the real graph survives', async () => {
    const loaded = await loadGraph(fileURLToPath(new URL('../../../graph/', import.meta.url)));
    if (!loaded.ok) throw new Error(`rejected: ${JSON.stringify(loaded.errors)}`);
    const { nodes, edges, variables } = loaded.model;
    const answers = Object.fromEntries(
      variables.map((v) => [v.id, v.type === 'enum' ? (v.values?.at(-1) ?? '') : true]),
    );
    const states = nodes
      .filter((node) => node.type === 'Procedure')
      .map((procedure): NotebookState => {
        const ids = edges
          .filter((edge) => edge.from === procedure.id && edge.type === 'has_step')
          .map((edge) => edge.to);
        return { procedure: procedure.id, answers, steps: manySteps(ids.length, (n) => ids[n]!) };
      });
    expect(states.length).toBeGreaterThan(0);
    expect(states.flatMap((state) => state.steps).length).toBeGreaterThan(0);
    for (const state of states) expect(roundTrip(state), state.procedure).toStrictEqual(state);
  });
});

describe('decodeState', () => {
  test.each([
    '2.abc',
    '2.',
    '0.abc',
    '10.abc',
    '2.+/= !',
    `2.${valid.slice(2)}`,
  ])('AC-4: %j is an unsupported version', (text) => {
    expect(outcome(text)).toBe('unsupported_state_version');
  });

  test('AC-5: the hand-written text that the cases below damage is valid', () => {
    expect(decodeState(valid)).toStrictEqual(sample);
  });

  // Its base64url holds both `-` and `_`, so `+` and `/` can stand in for them.
  const symbols = of({ ...wire, a: { ab: '??????>>>>>>' } });

  test('AC-5: the text with both URL-safe symbols is valid', () => {
    expect(symbols.includes('-') && symbols.includes('_')).toBe(true);
    expect(outcome(symbols)).toBe('no error');
  });

  const badUtf8 = Buffer.from(json);
  badUtf8[badUtf8.indexOf('north')] = 0xff;

  test.each<[string, string]>([
    ['empty text', ''],
    ['no prefix', valid.slice(2)],
    ['a prefix without its dot', `1${valid.slice(2)}`],
    ['nothing after the prefix', '1.'],
    ['a plus sign', symbols.replace('-', '+')],
    ['a slash', symbols.replace('_', '/')],
    ['padding', `${valid}=`],
    ['a space', `${valid.slice(0, 10)} ${valid.slice(10)}`],
    ['a trailing newline', `${valid}\n`],
    ['a leading space', ` ${valid}`],
    ['truncated text', valid.slice(0, -5)],
    ['an impossible base64 length', '1.a'],
    ['invalid UTF-8', textOf(badUtf8)],
    ['a byte order mark', textOf(`\uFEFF${json}`)],
    ['invalid JSON', textOf('{"p":')],
    ['JSON null', of(null)],
    ['a JSON number', of(1)],
    ['a JSON string', of('x')],
    ['a JSON array', of([])],

    ['a missing p', of(without(wire, 'p'))],
    ['a missing a', of(without(wire, 'a'))],
    ['a missing s', of(without(wire, 's'))],
    ['a missing i', of({ ...wire, s: [without(first, 'i')] })],
    ['a missing c', of({ ...wire, s: [without(first, 'c')] })],
    ['a missing h', of({ ...wire, s: [without(first, 'h')] })],
    ['a missing t', of({ ...wire, s: [without(first, 't')] })],

    ['a number as p', of({ ...wire, p: 1 })],
    ['null as a', of({ ...wire, a: null })],
    ['an array as a', of({ ...wire, a: [] })],
    ['a string as a', of({ ...wire, a: 'x' })],
    ['a number as an answer', of({ ...wire, a: { ab: 1 } })],
    ['null as an answer', of({ ...wire, a: { ab: null } })],
    ['an object as an answer', of({ ...wire, a: { ab: {} } })],
    ['an object as s', of({ ...wire, s: {} })],
    ['null as s', of({ ...wire, s: null })],
    ['null as a step', of({ ...wire, s: [null] })],
    ['a string as a step', of({ ...wire, s: ['first-step'] })],
    ['a number as i', withStep({ i: 1 })],
    ['a string as c', withStep({ c: 'true' })],
    ['a number as c', withStep({ c: 1 })],
    ['a number as h', withStep({ h: 1 })],
    ['a number as t', withStep({ t: 1 })],

    ['an extra top-level key', of({ ...wire, x: 1 })],
    ['an extra step key', withStep({ title: 'x' })],

    ['a procedure id that is not kebab-case', of({ ...wire, p: 'Sample_Procedure' })],
    ['an empty procedure id', of({ ...wire, p: '' })],
    ['a step id that is not kebab-case', withStep({ i: 'first--step' })],
    ['a variable id that is not kebab-case', of({ ...wire, a: { has_car: true } })],
    ['__proto__ as a variable id', textOf(json.replace('"a-c"', '"__proto__"'))],
    ['a repeated step id', of({ ...wire, s: [first, { ...second, i: first.i }] })],

    ['an uppercase content hash', withStep({ h: '0A1B' })],
    ['a content hash that is not hex', withStep({ h: '0g' })],
    ['an empty content hash', withStep({ h: '' })],
    ['an uppercase status hash', withStep({ t: '2C3D' })],
    ['a status hash that is not hex', withStep({ t: 'xy' })],
    ['an empty status hash', withStep({ t: '' })],

    ['JSON with spaces', textOf(JSON.stringify(wire, null, 1))],
    ['top-level keys in another order', of({ a: wire.a, p: wire.p, s: wire.s })],
    ['step keys in another order', of({ ...wire, s: [{ c: true, i: first.i, h: '0a', t: '1b' }] })],
    ['answer keys in another order', of({ ...wire, a: { ab: 'north', 'a-c': true } })],
    ['a repeated JSON key', textOf(json.replace('"p":', '"p":"other","p":'))],
  ])('AC-5: %s is malformed', (_name, text) => {
    expect(outcome(text)).toBe('malformed_state');
  });

  test('AC-5: stray bits at the end of the base64 are malformed', () => {
    // One byte over a group of three leaves four unused bits in the last character.
    const state = [1, 2, 3]
      .map((n) => of({ ...wire, a: { ab: 'x'.repeat(n) } }))
      .find((text) => (text.length - 2) % 4 === 2)!;
    const last = state.at(-1)!;
    const next = String.fromCharCode(last.charCodeAt(0) + 1);
    const stray = `${state.slice(0, -1)}${next}`;
    expect(Buffer.from(stray.slice(2), 'base64url').equals(Buffer.from(state.slice(2), 'base64url')))
      .toBe(true);
    expect(outcome(stray)).toBe('malformed_state');
  });
});

describe('sources', () => {
  test('AC-6: the id pattern equals that of graph-schema and is not imported', async () => {
    const state = await import('../src/state.ts');
    expect(state.ID_PATTERN).toBe(ID_PATTERN);
    const source = readFileSync(new URL('../src/state.ts', import.meta.url), 'utf8');
    expect(/import[^;]*\bID_PATTERN\b[^;]*from/.test(source)).toBe(false);
  });

  test('AC-10: the bundled codec runs without Node globals', async () => {
    const { build } = await import('vite');
    const result = await build({
      configFile: false,
      root: fileURLToPath(new URL('..', import.meta.url)),
      logLevel: 'silent',
      build: {
        write: false,
        lib: { entry: 'src/index.ts', formats: ['iife'], name: 'VentanillaPath' },
      },
    });
    const code = [result]
      .flat()
      .flatMap((r) => ('output' in r ? r.output : []))
      .map((output) => (output.type === 'chunk' ? output.code : ''))
      .join('');
    const context = vm.createContext({ TextEncoder, TextDecoder, btoa, atob });
    vm.runInContext(code, context);
    const seen = vm.runInContext(
      `VentanillaPath.encodeState(VentanillaPath.decodeState(${JSON.stringify(valid)}))`,
      context,
    ) as string;
    expect(seen).toBe(valid);
  });
});
