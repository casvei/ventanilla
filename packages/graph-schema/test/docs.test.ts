// Drift test: the pages under docs/graph/ must match graph/vocabulary.yaml.
// Each check returns messages naming the type or field, so a failure says what drifted.
import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { parse } from 'yaml';
import { parseVocabulary, type Field, type NodeType, type Registry } from '../src/index';

const repo = (path: string): URL => new URL(`../../../${path}`, import.meta.url);
const read = (path: string): string => readFileSync(repo(path), 'utf8');

function loadRegistry(): Registry {
  const result = parseVocabulary(read('graph/vocabulary.yaml'));
  if (!result.ok) throw new Error(`parse failed: ${JSON.stringify(result.errors)}`);
  return result.registry;
}

// Path below docs/graph/ → page text.
type Pages = Record<string, string>;

const INDEX = 'README.md';
const CHANGELOG = 'CHANGELOG.md';
const RELATION_FIELDS = 'relations/README.md';

const registry = loadRegistry();
const pages: Pages = Object.fromEntries(
  [
    INDEX,
    CHANGELOG,
    ...['nodes', 'relations'].flatMap((dir) =>
      readdirSync(repo(`docs/graph/${dir}`))
        .filter((name) => name.endsWith('.md'))
        .map((name) => `${dir}/${name}`),
    ),
  ].map((path) => [path, read(`docs/graph/${path}`)]),
);

// Rows of the table with this header, without backticks; undefined when there is no such table.
function table(text: string, header: string[]): string[][] | undefined {
  const lines = text.split('\n').map((line) => line.trim());
  const headerLine = `| ${header.join(' | ')} |`;
  const start = lines.indexOf(headerLine);
  if (start === -1) return undefined;
  const rows: string[][] = [];
  for (const line of lines.slice(start + 2)) {
    if (!line.startsWith('|')) break;
    rows.push(
      line
        .slice(1, -1)
        .split('|')
        .map((cell) => cell.replaceAll('`', '').trim()),
    );
  }
  return rows;
}

const FIELD_HEADER = ['Field', 'Type', 'Required', 'Values'];

const fieldRow = (field: Field): string[] => [
  field.name,
  field.type,
  field.required ? 'yes' : 'no',
  field.values?.join(', ') ?? '-',
];

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

const examples = (text: string): string[] =>
  [...text.matchAll(/^```yaml\n(.*?)^```/gms)].map((match) => match[1]);

interface ExampleNode {
  id: string;
  type: string;
  relations?: Record<string, Record<string, unknown>[]>;
  [field: string]: unknown;
}

const exampleNodes = (block: string): ExampleNode[] =>
  (parse(block) as { nodes?: ExampleNode[] } | null)?.nodes ?? [];

function checkNodeFields(path: string, node: ExampleNode, type: NodeType): string[] {
  const problems: string[] = [];
  const fields = [...registry.common_fields, ...type.fields];
  for (const [key, value] of Object.entries(node)) {
    if (key === 'type' || key === 'relations') continue;
    const field = fields.find((candidate) => candidate.name === key);
    if (!field) problems.push(`${path}: undeclared field ${key}`);
    else if (field.values && !field.values.includes(value as string)) {
      problems.push(`${path}: undeclared value ${String(value)} of ${key}`);
    }
  }
  for (const field of type.fields) {
    if (field.required && !Object.hasOwn(node, field.name)) {
      problems.push(`${path}: ${type.name} lacks required field ${field.name}`);
    }
  }
  return problems;
}

function checkEdges(path: string, node: ExampleNode, nodes: ExampleNode[]): string[] {
  const problems: string[] = [];
  const edgeKeys = ['to', ...registry.relation_fields.map((field) => field.name)];
  for (const [name, edges] of Object.entries(node.relations ?? {})) {
    const relation = registry.relation_types.find((candidate) => candidate.name === name);
    if (!relation) {
      problems.push(`${path}: undeclared relation type ${name}`);
      continue;
    }
    for (const edge of edges) {
      for (const key of Object.keys(edge)) {
        if (!edgeKeys.includes(key)) problems.push(`${path}: undeclared field ${key}`);
      }
      const target = nodes.find((candidate) => candidate.id === edge.to);
      if (!target) problems.push(`${path}: ${name} points to missing node ${String(edge.to)}`);
      else if (!relation.endpoints.some((e) => e.from === node.type && e.to === target.type)) {
        problems.push(`${path}: undeclared endpoint pair ${node.type} ${name} ${target.type}`);
      }
    }
  }
  return problems;
}

function checkExample(path: string, block: string): string[] {
  const nodes = exampleNodes(block);
  return nodes.flatMap((node) => {
    const type = registry.node_types.find((candidate) => candidate.name === node.type);
    if (!type) return [`${path}: undeclared node type ${node.type}`];
    return [...checkNodeFields(path, node, type), ...checkEdges(path, node, nodes)];
  });
}

// Presence: one page with a yaml example per registry entry, and no page without an entry.
function checkPages(docs: Pages): string[] {
  const expected = [
    ...registry.node_types.map((type) => `nodes/${type.name}.md`),
    ...registry.relation_types.map((type) => `relations/${type.name}.md`),
  ];
  const problems: string[] = [];
  for (const path of expected) {
    if (!Object.hasOwn(docs, path)) problems.push(`${path}: missing page`);
    else if (examples(docs[path]).length === 0) problems.push(`${path}: no yaml example`);
  }
  for (const path of Object.keys(docs)) {
    const typePage = path.includes('/') && path !== RELATION_FIELDS;
    if (typePage && !expected.includes(path)) problems.push(`${path}: no registry entry`);
  }
  return problems;
}

function checkVersion(docs: Pages): string[] {
  const version = registry.graph_version;
  const problems: string[] = [];
  if (/^`graph_version`: `(.+)`$/m.exec(docs[INDEX])?.[1] !== version) {
    problems.push(`${INDEX}: graph_version is not ${version}`);
  }
  if (/^## (.+)$/m.exec(docs[CHANGELOG])?.[1] !== version) {
    problems.push(`${CHANGELOG}: newest entry is not ${version}`);
  }
  return problems;
}

function checkRelationFields(docs: Pages): string[] {
  const rows = table(docs[RELATION_FIELDS] ?? '', FIELD_HEADER) ?? [];
  return registry.relation_fields
    .filter((field) => !rows.some((row) => same(row, fieldRow(field))))
    .map((field) => `${RELATION_FIELDS}: relation field ${field.name} is missing or differs`);
}

function checkTypePages(docs: Pages): string[] {
  const problems: string[] = [];
  for (const type of registry.node_types) {
    const path = `nodes/${type.name}.md`;
    const text = docs[path];
    if (text === undefined) continue;
    const rows = table(text, FIELD_HEADER);
    const fieldsMatch =
      type.fields.length === 0
        ? rows === undefined && /^No own fields\.$/m.test(text)
        : same(rows, type.fields.map(fieldRow));
    if (!fieldsMatch) problems.push(`${path}: fields differ from the registry`);
    const fallback = type.fallback_url_required ? 'required' : 'optional';
    if (!text.split('\n').includes(`\`fallback_url\`: ${fallback}`)) {
      problems.push(`${path}: fallback_url is not ${fallback}`);
    }
  }
  for (const type of registry.relation_types) {
    const path = `relations/${type.name}.md`;
    const text = docs[path];
    if (text === undefined) continue;
    const endpoints = type.endpoints.map((e) => [e.from, e.to]);
    if (!same(table(text, ['From', 'To']), endpoints)) {
      problems.push(`${path}: endpoints of ${type.name} differ from the registry`);
    }
    const behaviour = [type.cardinality, type.cycles_allowed ? 'yes' : 'no', type.propagation];
    if (!same(table(text, ['Cardinality', 'Cycles allowed', 'Propagation']), [behaviour])) {
      problems.push(`${path}: behaviour of ${type.name} differs from the registry`);
    }
  }
  return problems;
}

function checkExamples(docs: Pages): string[] {
  const problems = Object.entries(docs).flatMap(([path, text]) =>
    examples(text).flatMap((block) => checkExample(path, block)),
  );
  for (const [path, text] of Object.entries(docs)) {
    const [dir, file] = path.split('/');
    if (file === undefined || path === RELATION_FIELDS) continue;
    const name = file.replace(/\.md$/, '');
    const nodes = examples(text).flatMap(exampleNodes);
    const shown =
      dir === 'nodes'
        ? nodes.some((node) => node.type === name)
        : nodes.some((node) => (node.relations?.[name]?.length ?? 0) > 0);
    if (!shown) problems.push(`${path}: example does not show ${name}`);
  }
  return problems;
}

const check = (docs: Pages): string[] => [
  ...checkPages(docs),
  ...checkVersion(docs),
  ...checkRelationFields(docs),
  ...checkTypePages(docs),
  ...checkExamples(docs),
];

// In-memory copies of the pages, altered to prove that each case is detected.
function altered(path: string, search: string, replacement: string): Pages {
  const text = pages[path];
  if (!text?.includes(search)) throw new Error(`${path} does not contain ${search}`);
  return { ...pages, [path]: text.replace(search, replacement) };
}

function without(path: string): Pages {
  const copy = { ...pages };
  delete copy[path];
  return copy;
}

const nodePage = (): string => `nodes/${registry.node_types[0].name}.md`;
const relationPage = (): string => `relations/${registry.relation_types[0].name}.md`;
const pageOf = (predicate: (type: NodeType) => boolean): NodeType => {
  const type = registry.node_types.find(predicate);
  if (!type) throw new Error('no such node type');
  return type;
};
const enumType = (): NodeType => pageOf((t) => t.fields.some((f) => f.values && f.required));

test('the documentation matches the registry', () => {
  expect(check(pages)).toEqual([]);
});

test('a registry entry without a page is reported', () => {
  expect(check(without(nodePage()))).toContain(`${nodePage()}: missing page`);
});

test('a page without a yaml example is reported', () => {
  const docs = altered(nodePage(), '```yaml', '```text');
  expect(check(docs)).toContain(`${nodePage()}: no yaml example`);
});

test('a page without a registry entry is reported', () => {
  const docs = { ...pages, 'nodes/Unknown.md': pages[nodePage()] };
  expect(check(docs)).toContain('nodes/Unknown.md: no registry entry');
});

test('a different version in the index is reported', () => {
  const docs = altered(INDEX, `\`${registry.graph_version}\``, '`0.0.0`');
  expect(check(docs)).toContain(`${INDEX}: graph_version is not ${registry.graph_version}`);
});

test('a different newest changelog entry is reported', () => {
  const docs = altered(CHANGELOG, '## ', '## 0.0.0\n\n## ');
  expect(check(docs)).toContain(`${CHANGELOG}: newest entry is not ${registry.graph_version}`);
});

test('a missing relation field is reported', () => {
  const [field] = registry.relation_fields;
  const docs = altered(RELATION_FIELDS, `| \`${field.name}\``, '| `other`');
  expect(check(docs)).toContain(
    `${RELATION_FIELDS}: relation field ${field.name} is missing or differs`,
  );
});

test('a different fields table is reported', () => {
  const type = enumType();
  const path = `nodes/${type.name}.md`;
  const docs = altered(path, '| yes |', '| no |');
  expect(check(docs)).toContain(`${path}: fields differ from the registry`);
});

test('a different fallback_url line is reported', () => {
  const type = pageOf((t) => !t.fallback_url_required);
  const path = `nodes/${type.name}.md`;
  const docs = altered(path, '`fallback_url`: optional', '`fallback_url`: required');
  expect(check(docs)).toContain(`${path}: fallback_url is not optional`);
});

test('a different endpoints table is reported', () => {
  const [{ name, endpoints }] = registry.relation_types;
  const docs = altered(relationPage(), `| \`${endpoints[0].from}\``, '| `Unknown`');
  expect(check(docs)).toContain(
    `${relationPage()}: endpoints of ${name} differ from the registry`,
  );
});

test('an undeclared type in an example is reported', () => {
  const docs = altered(nodePage(), '    type: ', '    type: Unknown');
  expect(check(docs).join('\n')).toContain(`${nodePage()}: undeclared node type Unknown`);
});

test('an undeclared field in an example is reported', () => {
  const docs = altered(nodePage(), '    title:', '    colour:');
  expect(check(docs)).toContain(`${nodePage()}: undeclared field colour`);
});

test('an undeclared enum value in an example is reported', () => {
  const docs = altered(nodePage(), 'status: ', 'status: unknown_');
  expect(check(docs).join('\n')).toContain(`${nodePage()}: undeclared value unknown_`);
});

test('an undeclared endpoint pair in an example is reported', () => {
  const [{ name, endpoints }] = registry.relation_types;
  const [source] = exampleNodes(examples(pages[relationPage()])[0]);
  const docs = altered(relationPage(), '- {to: ', `- {to: ${source.id}}\n        - {to: `);
  expect(check(docs)).toContain(
    `${relationPage()}: undeclared endpoint pair ${endpoints[0].from} ${name} ${endpoints[0].from}`,
  );
});

test('an example node without a required own field is reported', () => {
  const type = enumType();
  const path = `nodes/${type.name}.md`;
  const field = type.fields.find((f) => f.required)!.name;
  const docs = altered(path, `    ${field}:`, '    #');
  expect(check(docs)).toContain(`${path}: ${type.name} lacks required field ${field}`);
});

test('an example that does not show the type of its page is reported', () => {
  const [{ name }] = registry.node_types;
  const docs = { ...pages, [nodePage()]: pages[`nodes/${registry.node_types[1].name}.md`] };
  expect(check(docs)).toContain(`${nodePage()}: example does not show ${name}`);
});
