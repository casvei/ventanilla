// Acceptance tests of #21: cycles, situation variables and conditions.
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { expect, test } from 'vitest';
import { parse } from 'yaml';
import { buildSchema, type GraphError } from '../src/index';
import {
  checkInvalidFixture,
  errorsOf,
  graph,
  lineOf,
  modelOf,
  node,
  readFixture,
  readRepoFile,
  registry,
  run,
  vocabulary,
  type Files,
} from './helpers';

const FLAG = `  - id: has-number
    question: ¿Tienes número?
    type: boolean
`;
const REGIME = `  - id: tax-regime
    question: ¿En qué régimen tributas?
    type: enum
    values: [estimación directa, estimación objetiva]
`;
const DECLARED = `nodes: []\nvariables:\n${FLAG}${REGIME}`;
const OPERATORS = 'equals, in, and, or, not';
const REGIMES = 'estimación directa, estimación objetiva';
const BAD_CONDITION = 'invalid condition; expected {var, equals}, {var, in}, {and}, {or} or {not}';

const error = (
  file: string,
  line: number,
  path: string,
  code: string,
  message: string,
): GraphError => ({ file, line, path, code, message });

const single = (text: string, file = 'g.yaml'): Files => [{ file, text }];

// A node with the given relations in block style, one edge per line.
const linked = (
  id: string,
  relations: Record<string, string[]>,
  fields: Record<string, string> = {},
): string =>
  node(id, fields) +
  '    relations:\n' +
  Object.entries(relations)
    .map(([name, targets]) => `      ${name}:\n${targets.map((to) => `        - to: ${to}\n`).join('')}`)
    .join('');

const procedure = (id: string, relations: Record<string, string[]>): string =>
  linked(id, relations, { type: 'Procedure', fallback_url: `https://example.org/${id}-alt` });

const requirement = (id: string, condition: string | undefined): string =>
  node(id, { type: 'Requirement', condition });

const edge = (target: string): string => `        - to: ${target}`;
const cycle = (file: string, line: number, path: string, chain: string): GraphError =>
  error(file, line, path, 'cycle', `cycle ${chain}`);

test('T21 AC-1: a cycle in precedes gives one error with the chain from the smallest id', async () => {
  const text = graph(
    linked('step-c', { precedes: ['step-a'] }),
    linked('step-b', { precedes: ['step-c'] }),
    linked('step-a', { precedes: ['step-b'] }),
  );
  expect(await errorsOf(single(text))).toEqual([
    cycle('g.yaml', lineOf(text, edge('step-b')), 'nodes[2].relations.precedes[0]', 'step-a → step-b → step-c → step-a'),
  ]);
});

test('T21 AC-1: a cycle in requires is rejected; cycles of relations that allow them are not', async () => {
  const text = graph(
    procedure('procedure-a', { requires: ['procedure-b'], triggers_obligation: ['procedure-c'] }),
    procedure('procedure-b', { requires: ['procedure-a'] }),
    procedure('procedure-c', { triggers_obligation: ['procedure-a'] }),
  );
  expect(await errorsOf(single(text))).toEqual([
    cycle('g.yaml', lineOf(text, edge('procedure-b')), 'nodes[0].relations.requires[0]', 'procedure-a → procedure-b → procedure-a'),
  ]);
});

test('T21 AC-1: a self-loop is its own error, next to the error of the group', async () => {
  const text = graph(
    linked('step-a', { precedes: ['step-a', 'step-b'] }),
    linked('step-b', { precedes: ['step-a', 'step-b'] }),
  );
  expect(await errorsOf(single(text))).toEqual([
    cycle('g.yaml', lineOf(text, edge('step-a')), 'nodes[0].relations.precedes[0]', 'step-a → step-a'),
    cycle('g.yaml', lineOf(text, edge('step-b')), 'nodes[0].relations.precedes[1]', 'step-a → step-b → step-a'),
    cycle('g.yaml', lineOf(text, edge('step-b'), 2), 'nodes[1].relations.precedes[1]', 'step-b → step-b'),
  ]);
});

test('T21 AC-1: a cycle across files is placed at the first edge of the chain', async () => {
  const a = graph(linked('step-b', { precedes: ['step-a'] }));
  const b = graph(linked('step-a', { precedes: ['step-b'] }));
  const files = [
    { file: 'b.yaml', text: b },
    { file: 'a.yaml', text: a },
  ];
  expect(await errorsOf(files)).toEqual([
    cycle('b.yaml', lineOf(b, edge('step-b')), 'nodes[0].relations.precedes[0]', 'step-a → step-b → step-a'),
  ]);
});

test('T21 AC-1: an edge written twice is reported at the first one', async () => {
  const back = graph(linked('step-b', { precedes: ['step-a'] }));
  const twice = graph(linked('step-a', { precedes: ['step-b', 'step-b'] }));
  const files = [
    { file: 'z.yaml', text: twice },
    { file: 'a.yaml', text: back },
  ];
  expect(await errorsOf(files)).toEqual([
    cycle('z.yaml', lineOf(twice, edge('step-b')), 'nodes[0].relations.precedes[0]', 'step-a → step-b → step-a'),
  ]);
});

test('T21 AC-1: two separate cycles give two errors', async () => {
  const text = graph(
    linked('step-a', { precedes: ['step-b'] }),
    linked('step-b', { precedes: ['step-a', 'step-c'] }),
    linked('step-c', { precedes: ['step-d'] }),
    linked('step-d', { precedes: ['step-c'] }),
  );
  expect(await errorsOf(single(text))).toEqual([
    cycle('g.yaml', lineOf(text, edge('step-b')), 'nodes[0].relations.precedes[0]', 'step-a → step-b → step-a'),
    cycle('g.yaml', lineOf(text, edge('step-d')), 'nodes[2].relations.precedes[0]', 'step-c → step-d → step-c'),
  ]);
});

test.for([
  {
    name: 'the shortest cycle',
    edges: { 'step-a': ['step-b', 'step-d'], 'step-b': ['step-c'], 'step-c': ['step-a'], 'step-d': ['step-a'] },
    index: 1,
    chain: 'step-a → step-d → step-a',
  },
  {
    name: 'the first of two equally short cycles',
    edges: { 'step-a': ['step-c', 'step-b'], 'step-b': ['step-a'], 'step-c': ['step-a'] },
    index: 1,
    chain: 'step-a → step-b → step-a',
  },
  {
    name: 'ids compared one after another',
    edges: {
      'step-a': ['step-c', 'step-b'],
      'step-b': ['step-z'],
      'step-c': ['step-d'],
      'step-d': ['step-a'],
      'step-z': ['step-a'],
    },
    index: 1,
    chain: 'step-a → step-b → step-z → step-a',
  },
  {
    name: 'code unit order',
    edges: { 'step-10': ['step-9'], 'step-9': ['step-10'] },
    index: 0,
    chain: 'step-10 → step-9 → step-10',
  },
])('T21 AC-1: one error per group, with $name', async ({ edges, index, chain }) => {
  const text = graph(...Object.entries(edges).map(([id, to]) => linked(id, { precedes: to })));
  const target = chain.split(' → ')[1]!;
  expect(await errorsOf(single(text))).toEqual([
    cycle('g.yaml', lineOf(text, edge(target)), `nodes[0].relations.precedes[${index}]`, chain),
  ]);
});

test('T21 AC-1: edges with one_of count, edges with disallowed endpoints do not', async () => {
  const oneOf = (id: string, to: string[]): string =>
    node(id) +
    '    relations:\n      precedes:\n' +
    to.map((target) => `        - to: ${target}\n          one_of: any\n`).join('');
  const text = graph(
    oneOf('step-a', ['step-b', 'step-c']),
    linked('step-b', { precedes: ['step-a'] }),
    // Step requires Step is not an allowed pair, so this circle is no cycle.
    linked('step-c', { requires: ['step-d'] }),
    linked('step-d', { requires: ['step-c'] }),
  );
  const errors = await errorsOf(single(text));
  expect(errors.map((e) => [e.path, e.code])).toEqual([
    ['nodes[0].relations.precedes[0]', 'cycle'],
    ['nodes[2].relations.requires[0]', 'disallowed_endpoints'],
    ['nodes[3].relations.requires[0]', 'disallowed_endpoints'],
  ]);
  expect(errors[0]!.message).toBe('cycle step-a → step-b → step-a');
});

test('T21 AC-2: variables declared in one file are used by conditions in another', async () => {
  const files = [
    { file: 'variables.yaml', text: `${DECLARED}  - id: unused-one\n    question: ¿Sí?\n    type: boolean\n` },
    {
      file: 'nodes.yaml',
      text: graph(
        requirement('has-number', '{var: has-number, equals: true}'),
        requirement('requirement-b', '{var: tax-regime, in: [estimación objetiva]}'),
      ),
    },
    { file: 'blank.yaml', text: 'nodes: []\nvariables:\n' },
  ];
  expect((await modelOf(files)) as unknown).toMatchObject({
    variables: [{ id: 'has-number' }, { id: 'tax-regime' }, { id: 'unused-one' }],
  });
});

const variables = (...items: string[]): string => `nodes: []\nvariables:\n${items.join('')}`;
const notText = (name: string): string => `field "${name}" must be text`;
const absent = (name: string): string => `missing required field "${name}"`;
const BAD_VALUES = 'field "values" must be a non-empty list of text';
const enumWith = (values: string): string =>
  variables(`  - id: a\n    question: Q\n    type: enum\n    values: ${values}\n`);

test.for<[string, string, number, string, string, string]>([
  ['variables is not a list', 'nodes: []\nvariables: text\n', 2, 'variables', 'wrong_shape', 'expected a list of variables'],
  ['an item is not a mapping', variables('  - text\n'), 3, 'variables[0]', 'wrong_shape', 'expected a variable mapping'],
  ['id is missing', variables('  - question: Q\n    type: boolean\n'), 3, 'variables[0].id', 'missing_field', absent('id')],
  ['question is missing', variables('  - id: a\n    type: boolean\n'), 3, 'variables[0].question', 'missing_field', absent('question')],
  ['question is blank', variables('  - id: a\n    question:\n    type: boolean\n'), 4, 'variables[0].question', 'missing_field', absent('question')],
  ['type is missing, so values is not checked', variables('  - id: a\n    question: Q\n    values: 3\n'), 3, 'variables[0].type', 'missing_field', absent('type')],
  ['values is missing on an enum', variables('  - id: a\n    question: Q\n    type: enum\n'), 3, 'variables[0].values', 'missing_field', absent('values')],
  ['id is not text', variables('  - id: 12\n    question: Q\n    type: boolean\n'), 3, 'variables[0].id', 'wrong_type', notText('id')],
  ['question is not text', variables('  - id: a\n    question: 12\n    type: boolean\n'), 4, 'variables[0].question', 'wrong_type', notText('question')],
  ['type is not text, so values is not checked', variables('  - id: a\n    question: Q\n    type: 12\n    values: 3\n'), 5, 'variables[0].type', 'wrong_type', notText('type')],
  ['id is not kebab-case', variables('  - id: Bad_Id\n    question: Q\n    type: boolean\n'), 3, 'variables[0].id', 'bad_id', 'id "Bad_Id" is not kebab-case'],
  ['another field', variables(`${FLAG}    colour: red\n    size:\n`), 6, 'variables[0].colour', 'unknown_field', 'unknown field "colour"'],
  ['values on a boolean', variables(`${FLAG}    values: [a]\n`), 6, 'variables[0].values', 'unknown_field', 'unknown field "values"'],
  ['another type, so values is not checked', variables('  - id: a\n    question: Q\n    type: number\n    values: 3\n'), 5, 'variables[0].type', 'unknown_variable_type', 'unknown variable type "number"; valid types: boolean, enum'],
  ['values is empty', enumWith('[]'), 6, 'variables[0].values', 'wrong_type', BAD_VALUES],
  ['values is blank text', enumWith("''"), 6, 'variables[0].values', 'missing_field', absent('values')],
  ['values is not a list', enumWith('text'), 6, 'variables[0].values', 'wrong_type', BAD_VALUES],
  ['values has a blank item', enumWith("[a, '']"), 6, 'variables[0].values', 'wrong_type', BAD_VALUES],
  ['values has other than text', enumWith('[1, 2]'), 6, 'variables[0].values', 'wrong_type', BAD_VALUES],
  ['another top-level key', `${DECLARED}extra: 1\n`, 10, 'extra', 'unknown_key', 'unknown key extra'],
])('T21 AC-2: declaration where %s', async ([, text, line, path, code, message]) => {
  expect(await errorsOf(single(text))).toEqual([error('g.yaml', line, path, code, message)]);
});

test.for([
  '{var: has-number, equals: true}',
  '{var: has-number, equals: false}',
  '{var: tax-regime, equals: estimación directa}',
  '{var: has-number, in: [true, false]}',
  '{var: tax-regime, in: [estimación objetiva]}',
  '{and: [{var: has-number, equals: true}]}',
  '{or: [{var: has-number, equals: true}, {var: tax-regime, in: [estimación directa]}]}',
  '{not: {var: has-number, equals: true}}',
  '{not: {or: [{and: [{not: {not: {var: has-number, equals: true}}}]}]}}',
])('T21 AC-3: %s is accepted', async (condition) => {
  const files = [
    { file: 'v.yaml', text: DECLARED },
    { file: 'g.yaml', text: graph(requirement('requirement-a', condition)) },
  ];
  expect((await modelOf(files)).nodes).toHaveLength(1);
});

// Errors of one condition written on one line, as [path, code, message].
async function conditionErrors(condition: string): Promise<[string, string, string][]> {
  const text = `variables:\n${FLAG}${REGIME}${graph(requirement('requirement-a', condition))}`;
  const errors = await errorsOf(single(text));
  const line = lineOf(text, `    condition: ${condition}`);
  expect(errors.map((e) => e.line)).toEqual(errors.map(() => line));
  return errors.map((e) => [e.path.replace('nodes[0].condition', 'P'), e.code, e.message]);
}

const bad = (path = 'P'): [string, string, string] => [path, 'bad_condition', BAD_CONDITION];
const unknownOperator = (path: string, key: string): [string, string, string] => [
  path,
  'unknown_operator',
  `unknown operator "${key}"; valid operators: ${OPERATORS}`,
];

test.for<[string, [string, string, string][]]>([
  ['The person has no number', [bad()]],
  ['12', [bad()]],
  ['[{var: has-number, equals: true}]', [bad()]],
  ['{}', [bad()]],
  ['{var: has-number}', [bad()]],
  ['{equals: true}', [bad()]],
  ['{var: has-number, equals: true, in: [true]}', [bad()]],
  ['{and: [{var: nope, equals: 1}], or: []}', [bad()]],
  ['{not: {var: has-number, equals: true}, var: has-number}', [bad()]],
  ['{xor: [], var: nope}', [unknownOperator('P.xor', 'xor')]],
  ['{not: {gt: 3, and: []}}', [unknownOperator('P.not.gt', 'gt')]],
  ['{not: }', [bad('P.not')]],
  ['{and: [~]}', [bad('P.and[0]')]],
  ["{or: ['']}", [bad('P.or[0]')]],
  ['{and: text}', [['P.and', 'bad_condition', '"and" must be a list of conditions']]],
  ['{or: {var: has-number, equals: true}}', [['P.or', 'bad_condition', '"or" must be a list of conditions']]],
  ['{var: has-number, in: true}', [['P.in', 'bad_condition', '"in" must be a list of values']]],
  ['{var: has-number, in: []}', [['P.in', 'empty_condition', '"in" needs at least one value']]],
  ['{var: has-number, in: }', [['P.in', 'empty_condition', '"in" needs at least one value']]],
  ['{and: }', [['P.and', 'empty_condition', '"and" needs at least one condition']]],
  ['{or: }', [['P.or', 'empty_condition', '"or" needs at least one condition']]],
  ['{var: , equals: true}', [['P.var', 'wrong_type', 'field "var" must be text']]],
  ['{var: 12, equals: true}', [['P.var', 'wrong_type', 'field "var" must be text']]],
])('T21 AC-3: %s is rejected', async ([condition, expected]) => {
  expect(await conditionErrors(condition)).toEqual(expected);
});

test.for(['&c {not: *c}', '&c {and: [*c]}', '{or: &l [{not: {or: *l}}]}'])(
  'T21 AC-3: the self-containing condition %s is rejected without throwing',
  async (condition) => {
    const errors = await conditionErrors(condition);
    expect(errors.map(([, code]) => code)).toContain('bad_condition');
  },
);

test('T21 AC-3: a blank required condition is still a missing field', async () => {
  const text = graph(requirement('requirement-a', ''), requirement('requirement-b', 'text'));
  expect((await errorsOf(single(text))).map((e) => [e.path, e.code])).toEqual([
    ['nodes[0].condition', 'missing_field'],
    ['nodes[1].condition', 'bad_condition'],
  ]);
});

// A block-style condition below one Requirement node, with both variables declared in the same file.
const block = (condition: string): string =>
  `variables:\n${FLAG}${REGIME}${graph(requirement('requirement-a', `\n${condition}`))}`;

async function expectAt(text: string, line: string, path: string, code: string, message: string) {
  expect(await errorsOf(single(text))).toEqual([
    error('g.yaml', lineOf(text, line), `nodes[0].condition${path}`, code, message),
  ]);
}

test('T21 AC-4: an undeclared variable lists the declared ones in code unit order', async () => {
  const message = 'undeclared variable "nope"; declared variables: b-10, b-9, has-number';
  const declared = ['has-number', 'b-9', 'b-10']
    .map((id) => `  - id: ${id}\n    question: Q\n    type: boolean\n`)
    .join('');
  const nodes = graph(requirement('requirement-a', '\n      var: nope\n      equals: 12'));
  await expectAt(`variables:\n${declared}${nodes}`, '      var: nope', '.var', 'undeclared_variable', message);
  await expectAt(
    nodes,
    '      var: nope',
    '.var',
    'undeclared_variable',
    'undeclared variable "nope"; declared variables: none',
  );
});

test('T21 AC-4: an undeclared variable nested in a condition has its own line and path', async () => {
  await expectAt(
    block('      and:\n        - {var: has-number, equals: true}\n        - not:\n            var: nope\n            equals: true'),
    '            var: nope',
    '.and[1].not.var',
    'undeclared_variable',
    'undeclared variable "nope"; declared variables: has-number, tax-regime',
  );
});

const outside = (value: string, id = 'has-number', values = 'true, false'): string =>
  `value ${value} is not valid for variable "${id}"; valid values: ${values}`;

test.for<[string, string]>([
  ['"true"', '"true"'],
  ['12', '12'],
  ['', 'null'],
  ["''", '""'],
  ['[true]', 'a list'],
  ['{a: 1}', 'a mapping'],
  ['&x [*x]', 'a list'],
  ['&x {a: *x}', 'a mapping'],
])('T21 AC-4: the value %s is outside a boolean, at the top and nested', async ([written, shown]) => {
  await expectAt(
    block(`      var: has-number\n      equals: ${written}`),
    `      equals: ${written}`,
    '.equals',
    'bad_variable_value',
    outside(shown),
  );
  await expectAt(
    block(`      or:\n        - var: has-number\n          in:\n            - true\n            - ${written}`),
    `            - ${written}`,
    '.or[0].in[1]',
    'bad_variable_value',
    outside(shown),
  );
});

test('T21 AC-4: values outside an enum are reported one per wrong item', async () => {
  await expectAt(
    block('      not:\n        var: tax-regime\n        equals: true'),
    '        equals: true',
    '.not.equals',
    'bad_variable_value',
    outside('true', 'tax-regime', REGIMES),
  );
  const text = block('      var: tax-regime\n      in:\n        - a\n        - estimación directa\n        - b');
  expect(await errorsOf(single(text))).toEqual(
    [['a', 0], ['b', 2]].map(([value, i]) =>
      error(
        'g.yaml',
        lineOf(text, `        - ${value}`),
        `nodes[0].condition.in[${i}]`,
        'bad_variable_value',
        outside(`"${value}"`, 'tax-regime', REGIMES),
      ),
    ),
  );
});

test('T21 AC-4: an unknown operator is reported at its key, at the top and nested', async () => {
  const message = `unknown operator "nor"; valid operators: ${OPERATORS}`;
  await expectAt(block('      nor: []'), '      nor: []', '.nor', 'unknown_operator', message);
  await expectAt(
    block('      and:\n        - var: has-number\n          nor: true'),
    '          nor: true',
    '.and[0].nor',
    'unknown_operator',
    message,
  );
});

test.for(['and', 'or'])('T21 AC-4: an empty %s is rejected, at the top and nested', async (key) => {
  const message = `"${key}" needs at least one condition`;
  await expectAt(block(`      ${key}: []`), `      ${key}: []`, `.${key}`, 'empty_condition', message);
  await expectAt(
    block(`      not:\n        ${key}: []`),
    `        ${key}: []`,
    `.not.${key}`,
    'empty_condition',
    message,
  );
});

test('T21 AC-4: a duplicate variable points at the later one, and the first one counts', async () => {
  const other = 'nodes: []\nvariables:\n  - id: has-number\n    question: Q\n    type: enum\n    values: [yes]\n';
  const first = `variables:\n${FLAG}${graph(requirement('requirement-a', '{var: has-number, equals: true}'))}`;
  expect(
    await errorsOf([
      { file: 'b.yaml', text: other },
      { file: 'a.yaml', text: first },
    ]),
  ).toEqual([error('b.yaml', 3, 'variables[0].id', 'duplicate_variable', 'duplicate variable "has-number"')]);
});

const USES_UNKNOWN = {
  file: 'uses.yaml',
  text: graph(requirement('requirement-a', '{var: nope, equals: true}')),
};

test.for<[string, string, string[]]>([
  ['invalid YAML', 'nodes:\n  - id: "a\n', ['invalid_yaml']],
  ['variables of the wrong shape', 'nodes: []\nvariables: text\n', ['wrong_shape']],
  ['an item of the wrong shape', 'nodes: []\nvariables: [text]\n', ['wrong_shape']],
  ['a missing id', variables('  - question: Q\n    type: boolean\n'), ['missing_field']],
  ['an id that is not text', variables('  - id: 12\n    question: Q\n    type: boolean\n'), ['wrong_type']],
  ['a top level that is not a mapping', '- a\n', ['missing_nodes']],
])('T21 AC-4: %s hides variable ids, so none is called undeclared', async ([, text, codes]) => {
  const errors = await errorsOf([{ file: 'broken.yaml', text }, USES_UNKNOWN]);
  expect(errors.map((e) => e.code)).toEqual(codes);
});

test.for([
  `variables:\n${FLAG}`,
  `nodes: text\nvariables:\n${FLAG}`,
])('T21 AC-4: variables of a file without a nodes list still count', async (text) => {
  const uses = graph(requirement('requirement-a', '{var: has-number, equals: 12}'));
  const errors = await errorsOf([
    { file: 'broken.yaml', text },
    { file: 'uses.yaml', text: uses },
  ]);
  expect(errors.map((e) => e.code)).toEqual(['missing_nodes', 'bad_variable_value']);
});

test.for([
  '  - id: a\n    question: Q\n    type: number\n',
  '  - id: a\n    question: Q\n    type: enum\n    values: []\n',
])('T21 AC-4: values compared with a badly declared variable are not checked', async (item) => {
  const text = `variables:\n${item}${graph(requirement('requirement-a', '{var: a, in: [12, x]}'))}`;
  const errors = await errorsOf(single(text));
  expect(errors.map((e) => e.path.split('.')[0])).toEqual(['variables[0]']);
});

const NEW_FIXTURES = [
  'cycle-precedes',
  'cycle-requires',
  'cycle-self-loop',
  'undeclared-variable',
  'value-outside-boolean',
  'value-outside-enum',
  'unknown-operator',
  'empty-and',
  'empty-or',
  'duplicate-variable',
].map((name) => `${name}.yaml`);

test('T21 AC-5: the invalid fixtures each give their error and conditions.yaml gives none', async () => {
  const names = readdirSync(new URL('./fixtures/invalid/', import.meta.url));
  expect(names.length).toBeGreaterThanOrEqual(29);
  expect(names).toEqual(
    expect.arrayContaining([
      ...NEW_FIXTURES,
      'unknown-node-type.yaml',
      'disallowed-endpoints.yaml',
      'missing-url.yaml',
    ]),
  );
  for (const name of names) await checkInvalidFixture(name);
  const result = await run([{ file: 'conditions.yaml', text: readFixture('valid/conditions.yaml') }]);
  expect(result.ok ? [] : result.errors).toEqual([]);
});

const fictitiousRelation = (cyclesAllowed: boolean): string => `${vocabulary}
  - name: blocks_on
    endpoints:
      - from: Step
        to: Step
    cardinality: many_to_many
    cycles_allowed: ${cyclesAllowed}
    propagation: none
`;

const WITH_CONDITION_FIELDS = vocabulary
  .replace(
    '\nrelation_types:\n',
    `
  - name: Gate
    fallback_url_required: false
    fields:
      - name: shows_when
        type: condition
        required: false

relation_types:
`,
  )
  .replace('\nrelation_fields:\n', '\nrelation_fields:\n  - name: taken_when\n    type: condition\n    required: false\n');

test('T21 AC-6: a fictitious acyclic relation is checked from the registry alone', async () => {
  const text = graph(
    linked('step-a', { blocks_on: ['step-b'] }),
    linked('step-b', { blocks_on: ['step-a'] }),
  );
  expect(await errorsOf(single(text), fictitiousRelation(false))).toEqual([
    cycle('g.yaml', lineOf(text, edge('step-b')), 'nodes[0].relations.blocks_on[0]', 'step-a → step-b → step-a'),
  ]);
  expect((await run(single(text), fictitiousRelation(true))).ok).toBe(true);
});

test('T21 AC-6: a condition field of another name is checked and parsed', async () => {
  const gate = (condition: string): Files =>
    single(`variables:\n${FLAG}${graph(node('gate-a', { type: 'Gate', shows_when: condition }))}`);
  const errors = await errorsOf(gate('{var: nope, equals: true}'), WITH_CONDITION_FIELDS);
  expect(errors.map((e) => [e.path, e.code])).toEqual([
    ['nodes[0].shows_when.var', 'undeclared_variable'],
  ]);
  const model = await modelOf(gate('{var: has-number, equals: true}'), WITH_CONDITION_FIELDS);
  expect(model.nodes[0]!.shows_when).toEqual({ op: 'equals', var: 'has-number', value: true });
});

test('T21 AC-6: a condition on a relation field is checked and parsed', async () => {
  const withEdge = (condition: string): Files =>
    single(
      `variables:\n${FLAG}${graph(
        linked('step-a', { precedes: [`step-b\n          taken_when: ${condition}`] }),
        node('step-b'),
      )}`,
    );
  const errors = await errorsOf(withEdge('{and: []}'), WITH_CONDITION_FIELDS);
  expect(errors.map((e) => [e.path, e.code])).toEqual([
    ['nodes[0].relations.precedes[0].taken_when.and', 'empty_condition'],
  ]);
  const model = await modelOf(withEdge('{not: {var: has-number, in: [false]}}'), WITH_CONDITION_FIELDS);
  expect(model.edges[0]!.taken_when).toEqual({
    op: 'not',
    condition: { op: 'in', var: 'has-number', values: [false] },
  });
});

const PAGES = ['docs/graph/nodes/Requirement.md', 'docs/graph/relations/applies_if.md'];

test('T21 AC-7: the documented examples are valid and the syntax is documented', async () => {
  for (const page of PAGES) {
    const source = /^```yaml\n([\s\S]*?)^```/m.exec(readRepoFile(page))![1]!;
    const example = parse(source) as { nodes: object[] };
    example.nodes = example.nodes.map((n) => ({ ...n, locator: 'page', scope: 'state' }));
    const model = await modelOf(single(JSON.stringify(example), page));
    expect(model, page).toMatchObject({
      variables: [{ id: 'has-social-security-number', type: 'boolean' }],
    });
    expect(model.nodes.find((n) => n.type === 'Requirement')!.condition, page).toEqual({
      op: 'equals',
      var: 'has-social-security-number',
      value: false,
    });
  }

  const format = readRepoFile('docs/graph/format.md');
  for (const key of ['variables', 'equals', 'in', 'and', 'or', 'not']) {
    expect(new RegExp(`(^|[\\s{\`-])${key}:`, 'm').test(format), `format.md lacks ${key}:`).toBe(true);
  }
  for (const code of [
    'cycle',
    'undeclared_variable',
    'bad_variable_value',
    'unknown_operator',
    'bad_condition',
    'empty_condition',
    'duplicate_variable',
    'unknown_variable_type',
  ]) {
    expect(format.includes(`\`${code}\``), `format.md lacks ${code}`).toBe(true);
  }
  expect(format.includes('Top-level key: `nodes` only')).toBe(false);
  expect(format.includes('`condition` (required, text)')).toBe(false);
  expect(readRepoFile(PAGES[0]!).includes('format.md')).toBe(true);
  const docs = new URL('../../../docs/graph/', import.meta.url);
  for (const name of readdirSync(docs, { recursive: true }).map(String)) {
    if (!name.endsWith('.md')) continue;
    expect(/not defined/i.test(readRepoFile(`docs/graph/${name}`)), name).toBe(false);
  }
});

const SHAPED_VARIABLES = [
  { id: 'has-number', question: '¿Tienes número?', type: 'boolean' },
  {
    id: 'tax-regime',
    question: '¿En qué régimen tributas?',
    type: 'enum',
    values: ['estimación directa', 'estimación objetiva'],
  },
];

test('T21 AC-8: the model is the same however the graph is written', async () => {
  const nested = requirement(
    'requirement-a',
    '{or: [{and: [{var: has-number, equals: false}, {not: {var: tax-regime, equals: estimación directa}}]}, {var: tax-regime, in: [estimación objetiva, estimación directa]}]}',
  );
  const other = requirement('requirement-b', '{var: has-number, equals: true}');
  const one = await modelOf(single(`variables:\n${FLAG}${REGIME}${graph(nested, other)}`));
  const split = await modelOf([
    { file: 'z.yaml', text: graph(other) },
    { file: 'm.yaml', text: `nodes: []\nvariables:\n${REGIME}` },
    { file: 'a.yaml', text: `variables:\n${FLAG}${graph(nested)}` },
  ]);
  const reordered = await modelOf(single(`${graph(other, nested)}variables:\n${REGIME}${FLAG}`));
  expect(split).toStrictEqual(one);
  expect(reordered).toStrictEqual(one);
  expect(one).toMatchObject({ variables: SHAPED_VARIABLES });
  expect((one as unknown as { variables: unknown }).variables).toStrictEqual(SHAPED_VARIABLES);
  expect(one.nodes[0]!.condition).toStrictEqual({
    op: 'or',
    conditions: [
      {
        op: 'and',
        conditions: [
          { op: 'equals', var: 'has-number', value: false },
          { op: 'not', condition: { op: 'equals', var: 'tax-regime', value: 'estimación directa' } },
        ],
      },
      { op: 'in', var: 'tax-regime', values: ['estimación objetiva', 'estimación directa'] },
    ],
  });
});

test('T21 AC-8: the types Variable and Condition are exported', { timeout: 60_000 }, () => {
  const index = fileURLToPath(new URL('../src/index.ts', import.meta.url));
  const program = ts.createProgram([index], {
    noEmit: true,
    allowImportingTsExtensions: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: [],
  });
  const checker = program.getTypeChecker();
  const symbol = checker.getSymbolAtLocation(program.getSourceFile(index)!)!;
  const names = checker.getExportsOfModule(symbol).map((e) => e.name);
  expect(names).toEqual(expect.arrayContaining(['Variable', 'Condition']));
});

test('T21 AC-9: the committed schema accepts variables and refers to the condition definition', async () => {
  const generate = async (text: string) =>
    (await buildSchema(registry(text))) as {
      properties: Record<string, unknown>;
      required: string[];
      $defs: Record<string, { properties: Record<string, unknown> }>;
    };
  const schema = await generate(vocabulary);
  expect(`${JSON.stringify(schema, null, 2)}\n`).toBe(readRepoFile('docs/graph/schema-1.0.0.json'));
  expect(schema.required).toEqual(['nodes']);
  expect(JSON.stringify(schema.properties.variables ?? null)).toContain('#/$defs/variable');
  expect(Object.keys(schema.$defs)).toEqual(expect.arrayContaining(['variable', 'condition']));
  const condition = JSON.stringify(schema.$defs.condition);
  for (const key of ['var', 'equals', 'in', 'and', 'or', 'not']) expect(condition).toContain(`"${key}":`);

  const reference = '"$ref":"#/$defs/condition"';
  const reg = registry();
  for (const type of reg.node_types) {
    for (const field of [...reg.common_fields, ...type.fields].filter((f) => f.type === 'condition')) {
      expect(JSON.stringify(schema.$defs[type.name]!.properties[field.name])).toContain(reference);
    }
  }
  const extended = await generate(WITH_CONDITION_FIELDS);
  expect(JSON.stringify(extended.$defs.Gate!.properties.shows_when)).toContain(reference);
  expect(JSON.stringify(extended.$defs.Step!.properties.relations)).toContain(reference);
});

test('T21 AC-10: the bad_locator message names an anchor', async () => {
  const text = graph(node('step-a', { locator: 'a299' }));
  expect(await errorsOf(single(text))).toEqual([
    error(
      'g.yaml',
      lineOf(text, '    locator: a299'),
      'nodes[0].locator',
      'bad_locator',
      'invalid locator "a299"; expected boe:<anchor>, css:<selector>, heading:<text> or page',
    ),
  ]);
});
