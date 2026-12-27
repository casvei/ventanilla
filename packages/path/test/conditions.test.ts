import { fileURLToPath } from 'node:url';
import {
  loadGraph,
  type Condition,
  type GraphModel,
  type ModelEdge,
  type ModelNode,
  type Variable,
} from '@ventanilla/graph-schema';
import { describe, expect, test } from 'vitest';
import {
  allOf,
  anyOf,
  applicability,
  evaluate,
  usableAnswers,
  type Answers,
  type Applicability,
} from '../src/conditions.ts';

type Truth = Applicability['applies'];

const YES: Applicability = { applies: 'yes', pending: [] };
const NO: Applicability = { applies: 'no', pending: [] };
const unknown = (...pending: string[]): Applicability => ({ applies: 'unknown', pending });

const equals = (name: string, value: boolean | string = true): Condition => ({
  op: 'equals',
  var: name,
  value,
});
const and = (...conditions: Condition[]): Condition => ({ op: 'and', conditions });
const or = (...conditions: Condition[]): Condition => ({ op: 'or', conditions });
const not = (condition: Condition): Condition => ({ op: 'not', condition });

// `a` and `b` give the two operands their value; an unknown one is left unanswered.
const answersFor = (values: Record<string, Truth>): Answers =>
  Object.fromEntries(
    Object.entries(values)
      .filter(([, truth]) => truth !== 'unknown')
      .map(([name, truth]) => [name, truth === 'yes']),
  );

// [a, b, and, pending of and, or, pending of or]
const BINARY: [Truth, Truth, Truth, string[], Truth, string[]][] = [
  ['yes', 'yes', 'yes', [], 'yes', []],
  ['yes', 'no', 'no', [], 'yes', []],
  ['yes', 'unknown', 'unknown', ['b'], 'yes', []],
  ['no', 'yes', 'no', [], 'yes', []],
  ['no', 'no', 'no', [], 'no', []],
  ['no', 'unknown', 'no', [], 'unknown', ['b']],
  ['unknown', 'yes', 'unknown', ['a'], 'yes', []],
  ['unknown', 'no', 'no', [], 'unknown', ['a']],
  ['unknown', 'unknown', 'unknown', ['a', 'b'], 'unknown', ['a', 'b']],
];

describe('evaluate', () => {
  test.each<[string, Condition, Answers, Applicability]>([
    ['equals true, same', equals('a'), { a: true }, YES],
    ['equals true, other', equals('a'), { a: false }, NO],
    ['equals false, same', equals('a', false), { a: false }, YES],
    ['equals text, same', equals('a', 'x'), { a: 'x' }, YES],
    ['equals text, other', equals('a', 'x'), { a: 'y' }, NO],
    ['equals is strict', equals('a'), { a: 'true' }, NO],
    ['equals unanswered', equals('a'), {}, unknown('a')],
    ['in, listed', { op: 'in', var: 'a', values: ['x', 'y'] }, { a: 'y' }, YES],
    ['in, not listed', { op: 'in', var: 'a', values: ['x', 'y'] }, { a: 'z' }, NO],
    ['in is strict', { op: 'in', var: 'a', values: [false] }, { a: 'false' }, NO],
    ['in unanswered', { op: 'in', var: 'a', values: ['x'] }, {}, unknown('a')],
  ])('AC-1: %s', (_name, condition, answers, expected) => {
    expect(evaluate(condition, answers)).toEqual(expected);
  });

  test.each(BINARY)('AC-1, AC-2: and(%s, %s)', (a, b, applies, pending) => {
    const result = evaluate(and(equals('a'), equals('b')), answersFor({ a, b }));
    expect(result).toEqual({ applies, pending });
  });

  test.each(BINARY)('AC-1, AC-2: or(%s, %s)', (a, b, _and, _pending, applies, pending) => {
    const result = evaluate(or(equals('a'), equals('b')), answersFor({ a, b }));
    expect(result).toEqual({ applies, pending });
  });

  test.each<[Truth, Applicability]>([
    ['yes', NO],
    ['no', YES],
    ['unknown', unknown('a')],
  ])('AC-1: not(%s)', (a, expected) => {
    expect(evaluate(not(equals('a')), answersFor({ a }))).toEqual(expected);
  });

  test.each<[string, Condition, Answers, Applicability]>([
    ['not(and) with one no', not(and(equals('a'), equals('b'))), { a: false }, YES],
    ['or(and, not)', or(and(equals('a'), equals('b')), not(equals('c'))), { a: true, c: true }, unknown('b')],
    ['and(or, not)', and(or(equals('a'), equals('b')), not(equals('c'))), { b: true }, unknown('c')],
    ['decided branch drops its variables', or(and(equals('a'), equals('b')), equals('c')), { a: false }, unknown('c')],
    ['no simplification', or(equals('a'), not(equals('a'))), {}, unknown('a')],
  ])('AC-1: nested, %s', (_name, condition, answers, expected) => {
    expect(evaluate(condition, answers)).toEqual(expected);
  });

  test('AC-2: pending is in code unit order and without repeats', () => {
    const condition = and(
      equals('é'),
      or(equals('a'), equals('Z')),
      not(equals('a')),
      equals('é'),
    );
    expect(evaluate(condition, {})).toEqual(unknown('Z', 'a', 'é'));
  });

  test('AC-4: an inherited property is not an answer', () => {
    expect(evaluate(equals('constructor'), {})).toEqual(unknown('constructor'));
    const inherited = Object.create({ a: true }) as Answers;
    expect(evaluate(equals('a'), inherited)).toEqual(unknown('a'));
  });
});

describe('allOf and anyOf', () => {
  test('AC-2: the empty lists', () => {
    expect([allOf([]), anyOf([])]).toEqual([YES, NO]);
  });

  test('AC-2: pending of the unknown parts only, merged and sorted', () => {
    const parts = [unknown('é', 'a'), unknown('a', 'Z')];
    expect(allOf([...parts, YES])).toEqual(unknown('Z', 'a', 'é'));
    expect(anyOf([...parts, NO])).toEqual(unknown('Z', 'a', 'é'));
    expect(allOf([...parts, NO])).toEqual(NO);
    expect(anyOf([...parts, YES])).toEqual(YES);
  });

  test('AC-2: the parts are not mutated', () => {
    const parts = [unknown('b', 'a'), unknown('c')];
    const before = structuredClone(parts);
    allOf(parts);
    anyOf(parts);
    expect(parts).toEqual(before);
  });
});

const requirement = (id: string, name: string, status = 'ok'): ModelNode => ({
  id,
  type: 'Requirement',
  status,
  condition: equals(name),
});

const edge = (to: string, group?: string, from = 's', type = 'applies_if'): ModelEdge =>
  (group === undefined ? { from, type, to } : { from, type, to, one_of: group }) as ModelEdge;

const graphOf = (edges: ModelEdge[], extra: ModelNode[] = []): GraphModel => ({
  nodes: [
    { id: 's', type: 'Step' },
    ...['a', 'b', 'c', 'd'].map((name) => requirement(`r-${name}`, name)),
    ...extra,
  ],
  edges,
  variables: [],
});

describe('applicability', () => {
  test('AC-3: a node without applies_if edges gives yes', () => {
    const graph = graphOf([edge('r-a', undefined, 'other'), edge('r-b', undefined, 's', 'requires')]);
    expect(applicability(graph, 's', {})).toEqual(YES);
  });

  test.each<[Answers, Applicability]>([
    [{ a: true, b: true }, YES],
    [{ a: false }, NO],
    [{ a: true }, unknown('b')],
    [{}, unknown('a', 'b')],
  ])('AC-3: every edge without one_of must hold, answers %o', (answers, expected) => {
    const graph = graphOf([edge('r-b'), edge('r-a')]);
    expect(applicability(graph, 's', answers)).toEqual(expected);
  });

  test.each<[Answers, Applicability]>([
    [{ a: true, c: true }, YES],
    [{ b: true, d: true }, YES],
    [{ a: false, b: false }, NO],
    [{ c: false, d: false }, NO],
    [{ a: true }, unknown('c', 'd')],
    [{}, unknown('a', 'b', 'c', 'd')],
  ])('AC-3: at least one edge of each one_of group, answers %o', (answers, expected) => {
    const graph = graphOf([
      edge('r-a', 'first'),
      edge('r-b', 'first'),
      edge('r-c', 'second'),
      edge('r-d', 'second'),
    ]);
    expect(applicability(graph, 's', answers)).toEqual(expected);
  });

  test('AC-3: plain edges and groups are combined', () => {
    const graph = graphOf([edge('r-a'), edge('r-b', 'g'), edge('r-c', 'g')]);
    expect(applicability(graph, 's', { b: true })).toEqual(unknown('a'));
    expect(applicability(graph, 's', { a: true, b: false })).toEqual(unknown('c'));
    expect(applicability(graph, 's', { b: false, c: false })).toEqual(NO);
  });

  const ignored: ModelNode[] = [
    requirement('r-gone', 'gone', 'withdrawn'),
    { id: 'not-a-requirement', type: 'Document', status: 'ok', condition: equals('doc') },
  ];

  test.each(['r-gone', 'not-a-requirement'])('AC-3: an edge to %s is ignored', (to) => {
    expect(applicability(graphOf([edge(to)], ignored), 's', {})).toEqual(YES);
    expect(applicability(graphOf([edge(to), edge('r-a')], ignored), 's', { a: true })).toEqual(YES);
  });

  test('AC-3: a group with only ignored edges adds no condition', () => {
    const graph = graphOf([edge('r-gone', 'g'), edge('not-a-requirement', 'g')], ignored);
    expect(applicability(graph, 's', {})).toEqual(YES);
  });

  test('AC-3: an ignored edge does not satisfy its group', () => {
    const graph = graphOf([edge('r-gone', 'g'), edge('r-a', 'g')], ignored);
    expect(applicability(graph, 's', { gone: true, a: false })).toEqual(NO);
    expect(applicability(graph, 's', { gone: true })).toEqual(unknown('a'));
  });
});

const VARIABLES: Variable[] = [
  { id: 'flag', question: 'q', type: 'boolean' },
  { id: 'kind', question: 'q', type: 'enum', values: ['x', 'y'] },
  { id: 'constructor', question: 'q', type: 'boolean' },
];

// Answers as they arrive from outside: values need not have the declared type.
const raw = (json: string): Answers => JSON.parse(json) as Answers;

describe('usableAnswers', () => {
  test('AC-4: valid answers are kept, with keys in code unit order', () => {
    const variables: Variable[] = ['é', 'a', 'Z'].map((id) => ({ id, question: 'q', type: 'boolean' }));
    const result = usableAnswers(variables, { é: true, a: false, Z: true });
    expect(result).toEqual({ answers: { Z: true, a: false, é: true }, ignored_answers: [] });
    expect(Object.keys(result.answers)).toEqual(['Z', 'a', 'é']);
  });

  test.each([
    ['an undeclared variable', '{"other": true}', 'other'],
    ['a text for a boolean', '{"flag": "true"}', 'flag'],
    ['a boolean for an enum', '{"kind": true}', 'kind'],
    ['a text outside the enum', '{"kind": "z"}', 'kind'],
    ['a number', '{"flag": 1}', 'flag'],
    ['null', '{"flag": null}', 'flag'],
    ['an own __proto__ key', '{"__proto__": true}', '__proto__'],
    ['an own __proto__ object', '{"__proto__": {"flag": true}}', '__proto__'],
  ])('AC-4: %s is ignored', (_name, json, id) => {
    const result = usableAnswers(VARIABLES, raw(json));
    expect(Object.keys(result.answers)).toEqual([]);
    expect(result.ignored_answers).toEqual([id]);
  });

  test('AC-4: an undeclared constructor key is ignored like any other', () => {
    const result = usableAnswers(VARIABLES.slice(0, 2), raw('{"constructor": true, "flag": true}'));
    expect(result).toEqual({ answers: { flag: true }, ignored_answers: ['constructor'] });
  });

  test('AC-4: ignored ids are sorted by code unit and the input is not mutated', () => {
    const answers = raw('{"é": true, "a": true, "kind": "y", "Z": true, "__proto__": false}');
    const before = JSON.stringify(answers);
    const variables = structuredClone(VARIABLES);
    const result = usableAnswers(variables, answers);
    expect(result.answers).toEqual({ kind: 'y' });
    expect(result.ignored_answers).toEqual(['Z', '__proto__', 'a', 'é']);
    expect(JSON.stringify(answers)).toBe(before);
    expect(variables).toEqual(VARIABLES);
  });

  test('AC-4: a declared constructor without an answer stays unknown', () => {
    const { answers, ignored_answers } = usableAnswers(VARIABLES, {});
    expect(Object.keys(answers)).toEqual([]);
    expect(ignored_answers).toEqual([]);
    expect(evaluate(equals('constructor'), answers)).toEqual(unknown('constructor'));
  });
});

describe('the real graph', () => {
  test.each<[Answers, Applicability]>([
    [{ 'has-social-security-number': false }, YES],
    [{ 'has-social-security-number': true }, NO],
    [{}, unknown('has-social-security-number')],
  ])('AC-7: request-social-security-number with %o', async (answers, expected) => {
    const loaded = await loadGraph(fileURLToPath(new URL('../../../graph', import.meta.url)));
    if (!loaded.ok) throw new Error('graph/ does not load');
    expect(applicability(loaded.model, 'request-social-security-number', answers)).toEqual(expected);
  });
});
