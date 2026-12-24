import { readdirSync, readFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { expect, onTestFinished, test, vi } from 'vitest';
import {
  checkInvalidFixture,
  errorsOf,
  EXPECTED,
  graph,
  lineOf,
  modelOf,
  node,
  readFixture,
  readRepoFile,
  run,
  vocabulary,
} from './helpers';

const sourceText = (name: string): string =>
  readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');

const importsOf = (name: string): string[] =>
  ts.preProcessFile(sourceText(name), true, true).importedFiles.map((i) => i.fileName);

test('T20 AC-1: the package is importable by name and exports the public functions', async () => {
  const name = '@ventanilla/graph-schema';
  const api = (await import(/* @vite-ignore */ name)) as Record<string, unknown>;
  for (const exported of ['buildSchema', 'validate', 'loadGraph', 'parseVocabulary']) {
    expect(typeof api[exported], exported).toBe('function');
  }
});

test('T20 AC-1: the types GraphModel and GraphError are exported', { timeout: 60_000 }, () => {
  const index = fileURLToPath(new URL('../src/index.ts', import.meta.url));
  const program = ts.createProgram([index], {
    noEmit: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: [],
  });
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(index);
  const symbol = source && checker.getSymbolAtLocation(source);
  const exports = symbol ? checker.getExportsOfModule(symbol) : [];
  expect(exports.map((e) => e.name)).toEqual(expect.arrayContaining(['GraphModel', 'GraphError']));

  const error = exports.find((e) => e.name === 'GraphError')!;
  const target = error.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(error) : error;
  const properties = checker.getDeclaredTypeOfSymbol(target).getProperties();
  expect(properties.map((p) => p.name).sort()).toEqual([
    'code',
    'file',
    'line',
    'message',
    'path',
  ]);
});

test('T20 AC-1: only the loader imports built-in modules', () => {
  for (const name of ['vocabulary.ts', 'schema.ts', 'source.ts', 'validate.ts']) {
    expect(importsOf(name).filter(isBuiltin), name).toEqual([]);
  }
  const others = readdirSync(new URL('../src/', import.meta.url), { recursive: true })
    .map(String)
    .filter((name) => name.endsWith('.ts') && name !== 'load.ts');
  for (const name of others) expect(importsOf(name).filter(isBuiltin), name).toEqual([]);
});

test('T20 AC-1: validate answers from in-memory input without network or clock', async () => {
  const forbidden = (): never => {
    throw new Error('forbidden access');
  };
  vi.stubGlobal('fetch', forbidden);
  const clock = vi.spyOn(Date, 'now').mockImplementation(forbidden);
  onTestFinished(() => {
    vi.unstubAllGlobals();
    clock.mockRestore();
  });

  const result = await run([{ file: 'not/on/disk.yaml', text: graph(node('step-a')) }]);
  expect(result).toEqual({
    ok: true,
    model: {
      nodes: [
        {
          id: 'step-a',
          type: 'Step',
          title: 'A title',
          description: 'Does a thing.',
          url: 'https://example.org/step-a',
          locator: 'page',
          scope: 'state',
          status: 'needs_review',
        },
      ],
      edges: [],
      variables: [],
    },
  });
});

const formatExample = (): string => {
  const blocks = [...readRepoFile('docs/graph/format.md').matchAll(/^```yaml\n([\s\S]*?)^```/gm)];
  expect(blocks.length).toBe(1);
  return blocks[0]![1]!;
};

test('T20 AC-3: the complete example in docs/graph/format.md is valid', async () => {
  const model = await modelOf([{ file: 'example.yaml', text: formatExample() }]);
  expect(model.nodes.length).toBeGreaterThan(1);
  expect(model.edges.length).toBeGreaterThan(0);
});

test('T20 AC-3: every node and relation is in the model, with its edge fields', async () => {
  const model = await modelOf([
    { file: 'complete.yaml', text: readFixture('valid/complete.yaml') },
    { file: 'more.yaml', text: graph(node('step-c'), node('step-d')) },
  ]);
  expect(Object.keys(model).sort()).toEqual(['edges', 'nodes', 'variables']);
  expect(model.nodes.map((n) => n.id).sort()).toEqual([
    'document-a',
    'document-b',
    'procedure-a',
    'step-a',
    'step-b',
    'step-c',
    'step-d',
  ]);
  expect(model.edges).toHaveLength(5);
  expect(model.edges).toEqual(
    expect.arrayContaining([
      { from: 'procedure-a', type: 'has_step', to: 'step-a' },
      { from: 'procedure-a', type: 'has_step', to: 'step-b' },
      { from: 'step-a', type: 'precedes', to: 'step-b' },
      { from: 'step-a', type: 'requires', to: 'document-a', one_of: 'proof' },
      { from: 'step-a', type: 'requires', to: 'document-b', one_of: 'proof' },
    ]),
  );
  // Blank and null fields are left out; relations are not part of a node.
  expect(model.nodes.find((n) => n.id === 'step-b')).toStrictEqual({
    id: 'step-b',
    type: 'Step',
    title: 'A title',
    description: 'Does a thing.',
    url: 'https://example.org/step-b',
    locator: 'page',
    scope: 'state',
    status: 'needs_review',
  });
  expect(model.nodes.filter((n) => 'relations' in n)).toHaveLength(0);
});

test.for(Object.keys(EXPECTED))('T20 AC-4: %s is rejected with its error', async (file) => {
  await checkInvalidFixture(file);
});

test('T20 AC-4: a duplicate id across two files points at the later file', async () => {
  const content = graph(node('step-a'));
  const errors = await errorsOf([
    { file: 'b.yaml', text: content },
    { file: 'a.yaml', text: content },
  ]);
  expect(errors).toEqual([
    {
      file: 'b.yaml',
      line: 2,
      path: 'nodes[0].id',
      code: 'duplicate_id',
      message: 'duplicate id "step-a"',
    },
  ]);
});

test('T20 AC-4: a fallback_url that is not HTTPS is rejected', async () => {
  const content = graph(node('step-a', { fallback_url: 'http://example.org/other' }));
  expect(await errorsOf([{ file: 'g.yaml', text: content }])).toEqual([
    {
      file: 'g.yaml',
      line: lineOf(content, '    fallback_url: http://example.org/other'),
      path: 'nodes[0].fallback_url',
      code: 'url_not_https',
      message: '"fallback_url" must be an HTTPS URL',
    },
  ]);
});

test('T20 AC-4: invalid YAML gives a file and line, never an exception', async () => {
  const errors = await errorsOf([{ file: 'g.yaml', text: 'nodes:\n  - id: "step-a\n' }]);
  expect(errors.map((e) => [e.file, e.code])).toEqual([['g.yaml', 'invalid_yaml']]);
  expect(errors[0]!.line).toBeGreaterThanOrEqual(2);
});

test('T20 AC-4: a value on the line after its key is reported at the key', async () => {
  const content = graph(node('step-a', { title: '\n      12' }));
  const errors = await errorsOf([{ file: 'g.yaml', text: content }]);
  expect(errors.map((e) => [e.line, e.path, e.code])).toEqual([
    [lineOf(content, '    title: '), 'nodes[0].title', 'wrong_type'],
  ]);
});

const edgeList = (body: string): string => graph(node('step-a'), '    relations:', body);

test.for([
  { name: 'no nodes list', text: '{}\n', line: 1, path: 'nodes', code: 'missing_nodes' },
  {
    name: 'another top-level key',
    text: `${graph(node('step-a'))}extra: 1\n`,
    line: 10,
    path: 'extra',
    code: 'unknown_key',
  },
  { name: 'a node of the wrong shape', text: 'nodes:\n  - step\n', line: 2, path: 'nodes[0]', code: 'wrong_shape' },
  {
    name: 'relations of the wrong shape',
    text: edgeList(' text\n'),
    line: 10,
    path: 'nodes[0].relations',
    code: 'wrong_shape',
  },
  {
    name: 'an edge list of the wrong shape',
    text: edgeList('\n      precedes: step-a\n'),
    line: 11,
    path: 'nodes[0].relations.precedes',
    code: 'wrong_shape',
  },
  {
    name: 'an edge of the wrong shape',
    text: edgeList('\n      precedes:\n        - step-a\n'),
    line: 12,
    path: 'nodes[0].relations.precedes[0]',
    code: 'wrong_shape',
  },
  {
    name: 'an edge without to',
    text: edgeList('\n      precedes:\n        - {}\n'),
    line: 12,
    path: 'nodes[0].relations.precedes[0].to',
    code: 'missing_field',
  },
])('T20 AC-4: $name is rejected', async ({ text, line, path, code }) => {
  const errors = await errorsOf([{ file: 'g.yaml', text }]);
  expect(errors.map((e) => [e.file, e.line, e.path, e.code])).toEqual([
    ['g.yaml', line, path, code],
  ]);
});

test('T20 AC-4: an error of the vocabulary is reported against vocabulary.yaml', async () => {
  const broken = vocabulary.replace('  - withdrawn\n', '  - withdrawn\n  - ok\n');
  const errors = await errorsOf([{ file: 'g.yaml', text: graph(node('step-a')) }], broken);
  expect(errors.map((e) => [e.file, e.line, e.path, e.code])).toEqual([
    ['vocabulary.yaml', lineOf(broken, '  - ok', 2), 'statuses[5]', 'invalid_vocabulary'],
  ]);
});

const nodeWith = (fields: Record<string, string>) => ({
  file: 'g.yaml',
  text: graph(node('step-a', fields)),
});

test.for([
  'boe:a299',
  'boe:a1-3',
  'boe:ddunica',
  "'css:#main > p'",
  "'heading:Required documents'",
  'page',
])('T20 AC-5: locator %s is accepted', async (locator) => {
  expect((await run([nodeWith({ locator })])).ok).toBe(true);
});

test.for([
  'state',
  'community:01',
  'community:19',
  'municipality:01001',
  'municipality:28079',
  'municipality:52999',
])('T20 AC-5: scope %s is accepted', async (scope) => {
  expect((await run([nodeWith({ scope })])).ok).toBe(true);
});

test.for(['a299', 'boe:a_1', "'boe:'", "'css:'", "'heading:'", 'Page', 'xpath://a'])(
  'T20 AC-5: locator %s is rejected',
  async (locator) => {
    const errors = await errorsOf([nodeWith({ locator })]);
    expect(errors.map((e) => [e.path, e.code])).toEqual([['nodes[0].locator', 'bad_locator']]);
  },
);

test.for([
  'community:00',
  'community:20',
  'community:1',
  'community',
  'state:x',
  'municipality:00001',
  'municipality:53001',
  'municipality:2807',
  'ccaa:13',
  'muni:28079',
])('T20 AC-5: scope %s is rejected', async (scope) => {
  const errors = await errorsOf([nodeWith({ scope })]);
  expect(errors.map((e) => [e.path, e.code, e.message])).toEqual([
    ['nodes[0].scope', 'bad_scope', `invalid scope "${scope}"`],
  ]);
});

const fixtureNames = (dir: string): string[] =>
  readdirSync(new URL(`./fixtures/${dir}/`, import.meta.url)).sort();

test.for(fixtureNames('invalid'))('T20 AC-6: invalid/%s yields exactly its error', async (file) => {
  await checkInvalidFixture(file);
});

test.for(fixtureNames('valid'))('T20 AC-6: valid/%s yields no error', async (file) => {
  const result = await run([{ file, text: readFixture(`valid/${file}`) }]);
  expect(Object.keys(result).sort()).toEqual(['model', 'ok']);
  expect(result.ok).toBe(true);
});

test('T20 AC-6: a fixture without an expected error fails the check', async () => {
  expect(fixtureNames('invalid')).toEqual(Object.keys(EXPECTED).sort());
  expect(fixtureNames('invalid').length).toBeGreaterThanOrEqual(14);
  await expect(checkInvalidFixture('not-listed.yaml')).rejects.toThrow('no expected error');
  await checkInvalidFixture('bad-id.yaml');
});

test('T20 AC-6: all defects are reported, sorted, whatever the order of the files', async () => {
  const files = [
    { file: 'b.yaml', text: graph(node('Bad_Id')) },
    { file: 'a.yaml', text: graph(node('step-a', { scope: 'nowhere', colour: 'red' }), node('step-b', { title: undefined })) },
  ];
  const errors = await errorsOf(files);
  expect(errors.map((e) => [e.file, e.line, e.path, e.code])).toEqual([
    ['a.yaml', 8, 'nodes[0].scope', 'bad_scope'],
    ['a.yaml', 10, 'nodes[0].colour', 'unknown_field'],
    ['a.yaml', 11, 'nodes[1].title', 'missing_field'],
    ['b.yaml', 2, 'nodes[0].id', 'bad_id'],
  ]);
  expect(await errorsOf([...files].reverse())).toEqual(errors);
});
