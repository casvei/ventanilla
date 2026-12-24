import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { expect, test } from 'vitest';
import { buildSchema } from '../src/index';
import { modelOf, errorsOf, graph, node, readRepoFile, registry, repoUrl, vocabulary } from './helpers';

const SCHEMA = 'docs/graph/schema-1.0.0.json';

const generate = async (vocabularyText: string = vocabulary): Promise<string> =>
  `${JSON.stringify(await buildSchema(registry(vocabularyText)), null, 2)}\n`;

test('T20 AC-2: the committed schema equals the one generated from the registry', async () => {
  // Read first, so that a missing file fails instead of being written by the snapshot.
  readRepoFile(SCHEMA);
  const text = await generate();
  await expect(text).toMatchFileSnapshot(fileURLToPath(repoUrl(SCHEMA)));
});

test('T20 AC-2: an altered copy of the committed schema does not equal the generated one', async () => {
  const committed = readRepoFile(SCHEMA);
  const altered = committed.replace('"type": "object"', '"type": "array"');
  expect(altered).not.toBe(committed);
  expect(altered).not.toBe(await generate());
});

interface Definition {
  properties: Record<string, unknown>;
  required: string[];
}

test('T20 AC-2: each node type definition has the fields and required list of the registry', async () => {
  const schema = JSON.parse(await generate()) as {
    $defs?: Record<string, Definition>;
    definitions?: Record<string, Definition>;
  };
  const definitions = schema.$defs ?? schema.definitions ?? {};
  const reg = registry();
  // `type` and `relations` belong to the file format, not to the registry fields.
  const own = (keys: string[]) => keys.filter((k) => k !== 'type' && k !== 'relations').sort();

  for (const nodeType of reg.node_types) {
    const fields = [...reg.common_fields, ...nodeType.fields];
    const required = fields.filter((f) => f.required).map((f) => f.name);
    if (nodeType.fallback_url_required) required.push('fallback_url');
    const definition = definitions[nodeType.name];
    expect(definition, nodeType.name).toBeDefined();
    expect(own(Object.keys(definition!.properties)), nodeType.name).toEqual(
      fields.map((f) => f.name).sort(),
    );
    expect(own(definition!.required), nodeType.name).toEqual(required.sort());
  }
});

const EXTENDED = `${vocabulary.replace(
  '\nrelation_types:\n',
  `
  - name: Extra
    fallback_url_required: true
    fields:
      - name: size
        type: text
        required: true

relation_types:
`,
)}  - name: extends
    endpoints:
      - from: Extra
        to: Step
    cardinality: many_to_one
    cycles_allowed: true
    propagation: none
`;

const extra = (fields: Record<string, string | undefined>) =>
  node('extra-a', {
    type: 'Extra',
    fallback_url: 'https://example.org/alternative',
    size: 'large',
    ...fields,
  }) + '    relations:\n      extends:\n        - {to: step-a}\n';

test('T20 AC-2: a new node type and relation type work from the registry alone', async () => {
  const model = await modelOf(
    [{ file: 'g.yaml', text: graph(extra({}), node('step-a')) }],
    EXTENDED,
  );
  expect(model.edges).toEqual([{ from: 'extra-a', type: 'extends', to: 'step-a' }]);

  const errors = await errorsOf(
    [{ file: 'g.yaml', text: graph(extra({ size: undefined, fallback_url: undefined }), node('step-a')) }],
    EXTENDED,
  );
  expect(errors.map((e) => e.code).sort()).toEqual(['missing_fallback_url', 'missing_field']);

  expect(await generate(EXTENDED)).not.toBe(await generate());
});

// String literals, property accesses and object keys of a source file; comments are not nodes.
function hardCodedNames(source: string, names: Set<string>): string[] {
  const found: string[] = [];
  const visit = (current: ts.Node): void => {
    let name: string | undefined;
    if (ts.isStringLiteralLike(current)) name = current.text;
    else if (ts.isPropertyAccessExpression(current)) name = current.name.text;
    else if (
      (ts.isPropertyAssignment(current) ||
        ts.isShorthandPropertyAssignment(current) ||
        ts.isPropertySignature(current) ||
        ts.isPropertyDeclaration(current) ||
        ts.isMethodDeclaration(current)) &&
      ts.isIdentifier(current.name)
    ) {
      name = current.name.text;
    }
    if (name !== undefined && names.has(name)) found.push(name);
    ts.forEachChild(current, visit);
  };
  visit(ts.createSourceFile('source.ts', source, ts.ScriptTarget.ES2022, true));
  return found;
}

test('T20 AC-2: no registry type name is hard-coded in src/', () => {
  const reg = registry();
  const names = new Set([...reg.node_types, ...reg.relation_types].map((t) => t.name));
  const src = new URL('../src/', import.meta.url);
  const files = readdirSync(src, { recursive: true })
    .map(String)
    .filter((file) => file.endsWith('.ts'));
  // The check is meaningful only once the schema and the validator exist.
  expect(files).toEqual(expect.arrayContaining(['schema.ts', 'validate.ts', 'load.ts']));
  for (const file of files) {
    expect(hardCodedNames(readFileSync(new URL(file, src), 'utf8'), names), file).toEqual([]);
  }
});
