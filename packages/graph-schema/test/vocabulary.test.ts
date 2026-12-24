// Acceptance tests for vocabulary 1.0.0.
//
// Contract pinned here (the specification leaves it open):
//
// parseVocabulary(text) returns
//   { ok: true, registry }  or  { ok: false, errors: [{ line, path, message }] }
// `line` is 1-based; `path` is an array of keys and list indexes.
//
// The registry uses the same keys as graph/vocabulary.yaml:
//   graph_version, statuses: string[],
//   common_fields: [{ name, type, required? }]   (no `required` on fallback_url)
//   relation_fields: [{ name, type, required }]
//   node_types: [{ name, fallback_url_required, fields: [{ name, type, required, values? }] }]
//   relation_types: [{ name, endpoints: [{ from, to }], cardinality, cycles_allowed, propagation }]
// `cardinality` is `many_to_many` or `many_to_one` (each source has at most one target).
//
// Text layout of graph/vocabulary.yaml that the copy tests (AC-8, AC-9, AC-10) edit:
// block-style top-level lists, entries starting with `  - ` (two spaces), and each
// node type entry as `  - name: X` with its own `    fallback_url_required:` line.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { parseVocabulary } from '../src/index';

const readRepoFile = (path: string): string =>
  readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');

const vocabularyText = (): string => readRepoFile('graph/vocabulary.yaml');

function parseOk(text: string) {
  const result = parseVocabulary(text);
  if (!result.ok) throw new Error(`parse failed: ${JSON.stringify(result.errors)}`);
  return result.registry;
}

const realRegistry = () => parseOk(vocabularyText());
type Registry = ReturnType<typeof realRegistry>;

const NODE_TYPES = [
  'LifeEvent',
  'Procedure',
  'Step',
  'Document',
  'FormOrFee',
  'Requirement',
  'Agency',
  'Channel',
  'Norm',
  'Article',
  'OfficialPage',
];

// [name, endpoint pairs, cardinality, cycles allowed, propagation]
const RELATIONS: [string, string[], string, boolean, string][] = [
  ['involves', ['LifeEvent>Procedure'], 'many_to_many', true, 'none'],
  ['has_step', ['Procedure>Step'], 'many_to_many', true, 'target_to_source'],
  ['precedes', ['Step>Step'], 'many_to_many', false, 'none'],
  [
    'requires',
    ['Step>Document', 'Step>FormOrFee', 'Procedure>Procedure'],
    'many_to_many',
    false,
    'target_to_source',
  ],
  [
    'applies_if',
    [
      'Step>Requirement',
      'Procedure>Requirement',
      'Document>Requirement',
      'FormOrFee>Requirement',
      'Channel>Requirement',
    ],
    'many_to_many',
    true,
    'target_to_source',
  ],
  ['triggers_obligation', ['Procedure>Procedure'], 'many_to_many', true, 'none'],
  ['via', ['Step>Channel'], 'many_to_many', true, 'none'],
  ['done_at', ['Step>OfficialPage'], 'many_to_many', true, 'target_to_source'],
  ['competence_of', ['Procedure>Agency'], 'many_to_many', true, 'none'],
  ['regulated_by', ['Procedure>Article'], 'many_to_many', true, 'target_to_source'],
  ['part_of', ['Article>Norm'], 'many_to_one', true, 'target_to_source'],
];

const sorted = (values: string[]): string[] => [...values].sort();

test('AC-1: the repository vocabulary is version 1.0.0 with exactly the listed types', () => {
  const registry = realRegistry();

  expect(registry.graph_version).toBe('1.0.0');
  expect(sorted(registry.node_types.map((n) => n.name))).toEqual(sorted(NODE_TYPES));
  expect(sorted(registry.relation_types.map((r) => r.name))).toEqual(
    sorted(RELATIONS.map(([name]) => name)),
  );
});

const OWN_FIELDS: Record<string, unknown[]> = {
  Step: [{ name: 'deadline_text', type: 'text', required: false }],
  FormOrFee: [{ name: 'code', type: 'text', required: false }],
  Requirement: [{ name: 'condition', type: 'condition', required: true }],
  Channel: [
    {
      name: 'kind',
      type: 'enum',
      values: ['appointment', 'certificate', 'clave', 'in_person', 'online', 'phone', 'post'],
      required: true,
    },
  ],
  Norm: [{ name: 'boe_id', type: 'text', required: false }],
};

const FALLBACK_REQUIRED = ['OfficialPage', 'Procedure'];

const fallbackRequired = (registry: Registry): string[] =>
  sorted(registry.node_types.filter((n) => n.fallback_url_required).map((n) => n.name));

test('AC-2: common fields are declared once, with url required on every node', () => {
  const { common_fields } = realRegistry();

  expect(common_fields).toHaveLength(10);
  expect(Object.fromEntries(common_fields.map((f) => [f.name, f.required]))).toStrictEqual({
    id: true,
    title: true,
    description: true,
    url: true,
    fallback_url: undefined,
    locator: true,
    scope: true,
    status: true,
    last_verified: false,
    reviewer: false,
  });
});

test('AC-2: each node type declares its own fields and whether fallback_url is required', () => {
  const registry = realRegistry();
  const own = Object.fromEntries(
    registry.node_types.map((n) => [
      n.name,
      n.fields.map((f) => (f.values ? { ...f, values: sorted(f.values) } : { ...f })),
    ]),
  );

  expect(own).toEqual(
    Object.fromEntries(NODE_TYPES.map((name) => [name, OWN_FIELDS[name] ?? []])),
  );
  expect(fallbackRequired(registry)).toEqual(FALLBACK_REQUIRED);
  expect(registry.node_types.filter((n) => n.fallback_url_required === false)).toHaveLength(9);
});

test('AC-3: each relation type declares endpoints, cardinality, cycles and propagation', () => {
  const actual = Object.fromEntries(
    realRegistry().relation_types.map((r) => [
      r.name,
      [
        sorted(r.endpoints.map((e) => `${e.from}>${e.to}`)),
        r.cardinality,
        r.cycles_allowed,
        r.propagation,
      ],
    ]),
  );

  expect(actual).toEqual(
    Object.fromEntries(RELATIONS.map(([name, pairs, ...rest]) => [name, [sorted(pairs), ...rest]])),
  );
});

test('AC-4: the statuses are exactly the five listed', () => {
  expect(sorted(realRegistry().statuses)).toEqual(
    sorted(['ok', 'needs_review', 'link_degraded', 'unverifiable', 'withdrawn']),
  );
});

// A small self-contained vocabulary, so that each defect has a known line.
const FIXTURE = `graph_version: 1.0.0
statuses:
  - ok
common_fields:
  - name: id
    type: text
    required: true
relation_fields:
  - name: one_of
    type: text
    required: false
node_types:
  - name: Alpha
    fallback_url_required: false
    fields:
      - name: note
        type: text
        required: false
  - name: Beta
    fallback_url_required: true
    fields: []
relation_types:
  - name: links
    endpoints:
      - from: Alpha
        to: Beta
    cardinality: many_to_many
    cycles_allowed: true
    propagation: none
`;

// 1-based line of the first line of `text` that contains `fragment`.
function lineOf(text: string, fragment: string): number {
  const index = text.split('\n').findIndex((line) => line.includes(fragment));
  if (index < 0) throw new Error(`fragment not found: ${fragment}`);
  return index + 1;
}

function replaceOnce(text: string, search: string | RegExp, replacement: string): string {
  const out = text.replace(search, replacement);
  if (out === text) throw new Error(`nothing replaced: ${String(search)}`);
  return out;
}

function expectDefect(text: string, line: number, path?: (string | number)[]) {
  const result = parseVocabulary(text);

  expect(result.ok).toBe(false);
  expect('registry' in result).toBe(false);
  if (result.ok) return;
  const found = result.errors.map((e) => ({ line: e.line, path: e.path }));
  // The path must reach the defective entry; it may go deeper.
  expect(found).toContainEqual(
    path
      ? { line, path: expect.toSatisfy((p: unknown[]) => path.every((key, i) => p[i] === key)) }
      : expect.objectContaining({ line }),
  );
}

test('AC-5: the fixture without a defect parses', () => {
  expect(parseVocabulary(FIXTURE).ok).toBe(true);
});

test('AC-5: a duplicate type is reported with line and path', () => {
  const text = replaceOnce(FIXTURE, '- name: Beta', '- name: Alpha');
  const line = lineOf(text, '- name: Alpha') + 6;
  expectDefect(text, line, ['node_types', 1]);
});

test('AC-5: an endpoint naming an undeclared type is reported with line and path', () => {
  const text = replaceOnce(FIXTURE, 'to: Beta', 'to: Gamma');
  expectDefect(text, lineOf(text, 'to: Gamma'), ['relation_types', 0, 'endpoints', 0, 'to']);
});

test('AC-5: an invalid propagation value is reported with line and path', () => {
  const text = replaceOnce(FIXTURE, 'propagation: none', 'propagation: sideways');
  expectDefect(text, lineOf(text, 'sideways'), ['relation_types', 0, 'propagation']);
});

test('AC-5: a non-semver graph_version is reported with line and path', () => {
  const text = replaceOnce(FIXTURE, 'graph_version: 1.0.0', 'graph_version: "1.0"');
  expectDefect(text, 1, ['graph_version']);
});

test('AC-5: an unknown field value type is reported with line and path', () => {
  const text = replaceOnce(FIXTURE, /(name: note\n\s+type: )text/, '$1colour');
  expectDefect(text, lineOf(text, 'colour'), ['node_types', 0, 'fields', 0, 'type']);
});

test('AC-5: malformed YAML is reported with its line', () => {
  const text = replaceOnce(FIXTURE, '  - ok\n', '  - "ok" trailing\n');
  expectDefect(text, lineOf(text, 'trailing'));
});

const BLOCKS_NEEDED = 30;

interface Block {
  procedure: string;
  nodes: { id: string; type: string }[];
  edges: { from: string; relation: string; to: string }[];
}

// The check of AC-6: reads only the fenced yaml blocks, never the prose.
async function checkBlocks(markdown: string, registry: Registry): Promise<string[]> {
  const { parse } = await import('yaml');
  const blocks = [...markdown.matchAll(/^```yaml\n([\s\S]*?)^```$/gm)].map(
    (match) => parse(match[1] as string) as Block,
  );
  const problems: string[] = [];
  if (blocks.length < BLOCKS_NEEDED) {
    problems.push(`found ${blocks.length} blocks, ${BLOCKS_NEEDED} needed`);
  }
  const nodeTypes = new Set(registry.node_types.map((n) => n.name));
  const pairs = new Map(
    registry.relation_types.map((r) => [
      r.name,
      new Set(r.endpoints.map((e) => `${e.from}>${e.to}`)),
    ]),
  );
  for (const { procedure, nodes, edges } of blocks) {
    const types = new Map(nodes.map((n) => [n.id, n.type]));
    for (const { from, relation, to } of edges) {
      const source = types.get(from);
      const target = types.get(to);
      const edge = `${procedure}: ${from} -${relation}-> ${to}`;
      if (!source || !target || !nodeTypes.has(source) || !nodeTypes.has(target)) {
        problems.push(`${edge}: undeclared node type (${source} -> ${target})`);
      } else if (!pairs.has(relation)) {
        problems.push(`${edge}: undeclared relation`);
      } else if (!pairs.get(relation)?.has(`${source}>${target}`)) {
        problems.push(`${edge}: pair ${source} -> ${target} not allowed`);
      }
    }
  }
  return problems;
}

const block = (procedure: string, from: string, to: string): string => `\`\`\`yaml
procedure: ${procedure}
nodes:
  - {id: a, type: ${from}}
  - {id: b, type: ${to}}
edges:
  - {from: a, relation: has_step, to: b}
\`\`\`
`;

const validBlocks = (count: number): string =>
  Array.from({ length: count }, (_, i) => block(`valid-${i}`, 'Procedure', 'Step')).join('\n');

test('AC-6: every edge of every block in the field analysis fits the vocabulary', async () => {
  const registry = realRegistry();

  expect(await checkBlocks(readRepoFile('docs/field-analysis.md'), registry)).toEqual([]);
});

test('AC-6: an offending edge is reported with its procedure, and prose is not read', async () => {
  const registry = realRegistry();
  const prose = '| `has_step` | `Step` -> `Agency` |\n  - {from: a, relation: owns, to: b}\n';
  const markdown = [prose, validBlocks(30), block('offender', 'Step', 'Agency')].join('\n');

  const problems = await checkBlocks(markdown, registry);

  expect(problems).toHaveLength(1);
  expect(problems[0]).toContain('offender');
});

test('AC-7: 29 valid blocks fail, stating the number found and the number needed', async () => {
  const registry = realRegistry();

  expect(await checkBlocks(validBlocks(29), registry)).toEqual(['found 29 blocks, 30 needed']);
});

const NEW_NODE_TYPE = `  - name: Extra
    fallback_url_required: false
    fields:
      - name: extra_note
        type: text
        required: false
`;

const NEW_RELATION_TYPE = `  - name: extends
    endpoints:
      - from: Extra
        to: Procedure
    cardinality: many_to_many
    cycles_allowed: true
    propagation: source_to_target
`;

test('AC-8: a new node type and relation type are added by new entries alone', () => {
  const original = vocabularyText();
  const withNode = replaceOnce(original, /^node_types:.*\n/m, `$&${NEW_NODE_TYPE}`);
  const extended = replaceOnce(withNode, /^relation_types:.*\n/m, `$&${NEW_RELATION_TYPE}`);

  const before = parseOk(original);
  const after = parseOk(extended);

  expect(after.node_types.find((n) => n.name === 'Extra')).toEqual({
    name: 'Extra',
    fallback_url_required: false,
    fields: [{ name: 'extra_note', type: 'text', required: false }],
  });
  expect(after.relation_types.find((r) => r.name === 'extends')).toEqual({
    name: 'extends',
    endpoints: [{ from: 'Extra', to: 'Procedure' }],
    cardinality: 'many_to_many',
    cycles_allowed: true,
    propagation: 'source_to_target',
  });
  expect({
    ...after,
    node_types: after.node_types.filter((n) => n.name !== 'Extra'),
    relation_types: after.relation_types.filter((r) => r.name !== 'extends'),
  }).toEqual(before);
});

test('AC-9: making fallback_url required on one type changes only that type', () => {
  const original = vocabularyText();
  // The Step entry only: the match cannot run into the next list entry.
  const changed = replaceOnce(
    original,
    /(^ {2}- name: Step\n(?:(?! {2}- )[^\n]*\n)*? {4}fallback_url_required: )false/m,
    '$1true',
  );

  const before = parseOk(original);
  const after = parseOk(changed);

  expect(fallbackRequired(after)).toEqual(sorted([...FALLBACK_REQUIRED, 'Step']));
  expect(after.node_types).toEqual(
    before.node_types.map((n) =>
      n.name === 'Step' ? { ...n, fallback_url_required: true } : n,
    ),
  );
});

test('AC-10: one_of is the only relation field, optional text, declared once', () => {
  const registry = realRegistry();

  expect(registry.relation_fields).toEqual([{ name: 'one_of', type: 'text', required: false }]);
  for (const relation of registry.relation_types) {
    expect(Object.keys(relation)).not.toContain('fields');
  }
});

test('AC-10: an unknown value type on the relation field is reported with line and path', () => {
  const text = replaceOnce(
    vocabularyText(),
    /(^relation_fields:[^\n]*\n(?:[ #][^\n]*\n|\n)*?[^\n]*?type: )text/m,
    '$1colour',
  );

  expectDefect(text, lineOf(text, 'colour'), ['relation_fields', 0, 'type']);
});
