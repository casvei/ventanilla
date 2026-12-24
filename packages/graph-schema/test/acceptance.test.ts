// Acceptance tests of #25: open/closed vocabulary, published JSON Schema, README.
import { existsSync, readdirSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { expect, test } from 'vitest';
import { parse, stringify } from 'yaml';
import type { GraphError, GraphModel } from '../src/index';
import {
  errorsOf,
  graph,
  modelOf,
  node,
  readFixture,
  readRepoFile,
  registry,
  repoUrl,
  vocabulary,
  type Files,
} from './helpers';

const SLOW = { timeout: 60_000 };
const SCHEMA = 'docs/graph/schema-1.0.0.json';
const NEW_NODE = 'FictitiousNode';
const NEW_RELATION = 'fictitious_relation';

const yamlIn = (dir: URL): string[] =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.ya?ml$/.test(name))
    .sort();

// The seed, listed at run time.
const seed = (): Files =>
  yamlIn(repoUrl('graph/'))
    .filter((file) => file !== 'vocabulary.yaml')
    .map((file) => ({ file, text: readRepoFile(`graph/${file}`) }));

function extendedVocabulary(): string {
  const copy = parse(vocabulary) as { node_types: unknown[]; relation_types: unknown[] };
  copy.node_types.push({ name: NEW_NODE, fallback_url_required: false, fields: [] });
  copy.relation_types.push({
    name: NEW_RELATION,
    endpoints: [{ from: NEW_NODE, to: 'Step' }],
    cardinality: 'many_to_many',
    cycles_allowed: false,
    propagation: 'none',
  });
  return stringify(copy);
}

test('T25 AC-1: the seed keeps its result and model under an extended registry', SLOW, async () => {
  const files = seed();
  const extended = extendedVocabulary();
  expect(registry(extended).node_types.map((type) => type.name)).toContain(NEW_NODE);
  expect(registry(extended).relation_types.map((type) => type.name)).toContain(NEW_RELATION);

  const original = await modelOf(files);
  expect(original.nodes.length).toBeGreaterThan(0);
  expect(await modelOf(files, extended)).toEqual(original);
});

const NEW_TYPES_GRAPH: Files = [
  {
    file: 'small.yaml',
    text: graph(
      node('new-a', { type: NEW_NODE }) +
        `    relations:\n      ${NEW_RELATION}:\n        - to: step-a\n`,
      node('step-a'),
    ),
  },
];

test('T25 AC-2: the extended registry accepts a graph with the new types', async () => {
  const model = await modelOf(NEW_TYPES_GRAPH, extendedVocabulary());
  expect(model.nodes.map(({ id, type }) => `${id}:${type}`)).toContain(`new-a:${NEW_NODE}`);
  expect(model.edges).toContainEqual({ from: 'new-a', type: NEW_RELATION, to: 'step-a' });
});

test('T25 AC-2: the original registry rejects that graph', async () => {
  const codes = (await errorsOf(NEW_TYPES_GRAPH)).map((error) => error.code);
  expect(codes).toContain('unknown_node_type');
  expect(codes).toContain('unknown_relation_type');
});

// The seed file and the position in its `nodes` list of a node.
function locate(files: Files, id: string): { index: number; position: number } {
  for (const [index, { text }] of files.entries()) {
    const { nodes = [] } = parse(text) as { nodes?: { id: string }[] };
    const position = nodes.findIndex((candidate) => candidate.id === id);
    if (position >= 0) return { index, position };
  }
  throw new Error(`node not in the seed: ${id}`);
}

test('T25 AC-3: a node type changed to Foo gives a located error', SLOW, async () => {
  const files = seed();
  const [target] = (await modelOf(files)).nodes;
  const { index, position } = locate(files, target!.id);
  const { file, text } = files[index]!;

  // Change the first `type:` line at or after the id of the node.
  const lines = text.split('\n');
  const idLine = lines.findIndex((line) => line.trim() === `- id: ${target!.id}`);
  const typeLine = lines.indexOf(`    type: ${target!.type}`, idLine);
  expect(idLine).toBeGreaterThanOrEqual(0);
  expect(typeLine).toBeGreaterThan(idLine);
  lines[typeLine] = '    type: Foo';
  const broken = files.map((entry, i) => (i === index ? { file, text: lines.join('\n') } : entry));

  const valid = registry()
    .node_types.map((type) => type.name)
    .join(', ');
  expect(await errorsOf(broken)).toContainEqual({
    file,
    line: typeLine + 1,
    path: `nodes[${position}].type`,
    code: 'unknown_node_type',
    message: `unknown node type "Foo"; valid types: ${valid}`,
  } satisfies GraphError);
});

// The longest chain of `precedes` that is also the shortest path between its two ends, so that
// closing it cannot produce a shorter cycle.
function longestShortestChain(model: GraphModel): string[] {
  const next = new Map<string, string[]>();
  for (const { from, type, to } of model.edges) {
    if (type === 'precedes') next.set(from, [...(next.get(from) ?? []), to]);
  }
  let longest: string[] = [];
  for (const start of next.keys()) {
    // Breadth first: the first path to reach a node is a shortest one.
    const paths = new Map([[start, [start]]]);
    for (const [id, path] of paths) {
      if (path.length > longest.length) longest = path;
      for (const to of next.get(id) ?? []) {
        if (!paths.has(to)) paths.set(to, [...path, to]);
      }
    }
  }
  return longest;
}

test('T25 AC-3: closing a precedes chain gives the full cycle', SLOW, async () => {
  const files = seed();
  const chain = longestShortestChain(await modelOf(files));
  expect(chain.length).toBeGreaterThanOrEqual(3);

  const start = chain[0]!;
  const end = chain.at(-1)!;
  const { index, position } = locate(files, end);
  const { file, text } = files[index]!;
  const document = parse(text) as {
    nodes: { relations?: Record<string, { to: string }[]> }[];
  };
  const closing = document.nodes[position]!;
  closing.relations = {
    ...closing.relations,
    precedes: [...(closing.relations?.precedes ?? []), { to: start }],
  };

  const closed = files.map((entry, i) => (i === index ? { file, text: stringify(document) } : entry));
  const errors = await errorsOf(closed);
  expect(errors.map((error) => error.code)).toEqual(['cycle']);
  const named = errors[0]!.message.replace(/^cycle /, '').split(' → ');
  expect(named).toHaveLength(chain.length + 1);
  expect(named.at(-1)).toBe(named[0]);
  expect(named.slice(0, -1).sort()).toEqual([...chain].sort());
});

test('T25 AC-4: README.md documents the validator and links the vocabulary and analysis', () => {
  const readme = readRepoFile('README.md');
  expect(readme).toContain('pnpm graph validate');
  expect(readme).toContain('--json');
  const links = [...readme.matchAll(/\]\((?:\.\/)?([^)#\s]+)[^)]*\)/g)].map((match) => match[1]);
  for (const target of ['docs/field-analysis.md', 'docs/graph/']) {
    expect(links).toContain(target);
    expect(existsSync(repoUrl(target))).toBe(true);
  }
});

function compileSchema() {
  const ajv = new Ajv2020({ strict: true, allowUnionTypes: true });
  return ajv.compile(JSON.parse(readRepoFile(SCHEMA)) as object);
}

test('T25 AC-5: ajv compiles the published schema and accepts every graph file', SLOW, () => {
  const check = compileSchema();
  const files = seed();
  expect(files.length).toBeGreaterThan(0);
  const rejected = files
    .filter(({ text }) => !check(parse(text)))
    .map(({ file }) => file);
  expect(rejected).toEqual([]);
});

type Reason = 'semantic rule only' | 'not parseable as YAML';

const UNCAUGHT: Record<string, Reason> = Object.fromEntries(
  [
    'cardinality-exceeded',
    'cycle-precedes',
    'cycle-requires',
    'cycle-self-loop',
    'dangling-reference',
    'disallowed-endpoints',
    'duplicate-id',
    'duplicate-variable',
    'fallback-equals-url',
    'ok-without-last-verified',
    'ok-without-reviewer',
    'single-target-one-of',
    'undeclared-variable',
    'value-outside-boolean',
    'value-outside-enum',
  ].map((name) => [`${name}.yaml`, 'semantic rule only']),
);

// File name → text of the fixtures in one directory, listed at run time.
const fixtures = (dir: 'invalid' | 'valid'): Record<string, string> =>
  Object.fromEntries(
    readdirSync(new URL(`./fixtures/${dir}/`, import.meta.url)).map((name) => [
      name,
      readFixture(`${dir}/${name}`),
    ]),
  );

// One message per broken expectation about the invalid fixtures, each naming its file.
function problems(
  check: (data: unknown) => boolean,
  files: Record<string, string>,
  listed: Record<string, Reason>,
): string[] {
  const found = Object.keys(listed)
    .filter((name) => !(name in files))
    .map((name) => `${name}: listed but does not exist`);
  for (const [name, text] of Object.entries(files)) {
    let data: unknown;
    try {
      data = parse(text);
    } catch {
      if (listed[name] !== 'not parseable as YAML') found.push(`${name}: cannot be parsed`);
      continue;
    }
    const accepted = check(data);
    if (accepted && !(name in listed)) found.push(`${name}: accepted but not listed`);
    if (!accepted && listed[name] === 'semantic rule only') {
      found.push(`${name}: rejected but listed as semantic rule only`);
    }
  }
  return found;
}

test('T25 AC-6: every fixture is judged by the schema or explicitly listed', SLOW, () => {
  const check = compileSchema();
  const valid = Object.entries(fixtures('valid'));
  expect(valid.length).toBeGreaterThan(0);
  expect(valid.filter(([, text]) => !check(parse(text))).map(([name]) => name)).toEqual([]);

  const invalid = fixtures('invalid');
  expect(Object.keys(invalid).length).toBeGreaterThan(0);
  expect(problems(check, invalid, UNCAUGHT)).toEqual([]);
});

test('T25 AC-6: each kind of failure is detected and names the file', SLOW, () => {
  const check = compileSchema();
  const invalid = fixtures('invalid');
  const listed = 'dangling-reference.yaml';
  const rejected = 'unknown-field.yaml';

  const without = { ...UNCAUGHT };
  delete without[listed];
  expect(problems(check, invalid, without)).toEqual([`${listed}: accepted but not listed`]);

  expect(problems(check, { ...invalid, 'broken.yaml': 'nodes: [' }, UNCAUGHT)).toEqual([
    'broken.yaml: cannot be parsed',
  ]);

  expect(problems(check, invalid, { ...UNCAUGHT, [rejected]: 'semantic rule only' })).toEqual([
    `${rejected}: rejected but listed as semantic rule only`,
  ]);

  expect(problems(check, invalid, { ...UNCAUGHT, 'gone.yaml': 'semantic rule only' })).toEqual([
    'gone.yaml: listed but does not exist',
  ]);
});

type Manifest = Partial<Record<string, Record<string, string>>>;

test('T25 AC-7: ajv is a development dependency that no source imports', () => {
  const packages = readdirSync(repoUrl('packages/')).map((name) => `packages/${name}/package.json`);
  const declared = ['package.json', ...packages].flatMap((path) => {
    const manifest = JSON.parse(readRepoFile(path)) as Manifest;
    return Object.entries(manifest)
      .filter(([key, value]) => /dependencies$/i.test(key) && value?.ajv !== undefined)
      .map(([key]) => `${path} ${key}`);
  });
  expect(declared).toEqual(['packages/graph-schema/package.json devDependencies']);

  const src = new URL('../src/', import.meta.url);
  const importers = readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.ts'))
    .filter((name) =>
      /['"]ajv(\/[^'"]*)?['"]/.test(readRepoFile(`packages/graph-schema/src/${name}`)),
    );
  expect(importers).toEqual([]);
});
