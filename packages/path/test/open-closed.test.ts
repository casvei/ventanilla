import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { procedurePath, type PathGraph } from '../src/index.ts';
import { allAnswers, copyOfSeed, load, proceduresOf, SEED } from './helpers.ts';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const PROCEDURE = 'self-employed-registration';

function edit(file: string, find: string, replacement: string): void {
  const text = readFileSync(file, 'utf8');
  if (!text.includes(find)) throw new Error(`nothing to replace in ${file}: ${find}`);
  writeFileSync(file, text.replace(find, () => replacement));
}

function addFictitiousTypes(dir: string): void {
  const vocabulary = join(dir, 'vocabulary.yaml');
  edit(vocabulary, 'graph_version: 1.0.0', 'graph_version: 1.1.0');
  edit(
    vocabulary,
    '\nrelation_types:\n',
    `
  - name: Gadget
    fallback_url_required: false
    fields: []

relation_types:
  - name: gadget_of
    endpoints:
      - from: Gadget
        to: Procedure
      - from: Procedure
        to: Gadget
    cardinality: many_to_many
    cycles_allowed: true
    propagation: none
`,
  );
  const via = '  - name: via\n    endpoints:\n      - from: Step\n        to: Channel\n';
  edit(vocabulary, via, `${via}      - from: Step\n        to: Gadget\n`);

  writeFileSync(
    join(dir, 'gadgets.yaml'),
    `nodes:
  - id: fictitious-gadget
    type: Gadget
    title: "Fictitious gadget"
    description: "Fictitious gadget"
    url: https://example.org/gadget
    locator: page
    scope: state
    status: needs_review
    relations:
      gadget_of:
        - {to: ${PROCEDURE}}
`,
  );

  // The `via` list of the step that registers in the scheme, which belongs to the procedure.
  edit(
    join(dir, 'becoming-self-employed.yaml'),
    '- {to: online-social-security-portal}\n      done_at:',
    '- {to: online-social-security-portal}\n        - {to: fictitious-gadget}\n      done_at:',
  );
}

test('AC-2: a new node type and a new relation type change only graph_version', async () => {
  const seed = await load(SEED);
  const dir = copyOfSeed();
  addFictitiousTypes(dir);
  const changed = await load(dir);

  expect(changed.graph_version).toBe('1.1.0');
  expect(
    changed.edges
      .filter((e) => e.to === 'fictitious-gadget' || e.from === 'fictitious-gadget')
      .map((e) => `${e.from} ${e.type} ${e.to}`)
      .sort(),
  ).toEqual([
    `fictitious-gadget gadget_of ${PROCEDURE}`,
    'register-in-reta via fictitious-gadget',
  ]);

  const text = (graph: PathGraph, id: string, answered: boolean): string => {
    const notebook = procedurePath(graph, id, answered ? allAnswers(graph, id) : {});
    return JSON.stringify({ ...notebook, graph_version: null });
  };
  const different = proceduresOf(seed).flatMap((id) =>
    [false, true]
      .filter((answered) => text(changed, id, answered) !== text(seed, id, answered))
      .map((answered) => `${id}, answered: ${answered}`),
  );
  expect(proceduresOf(seed)).toContain(PROCEDURE);
  expect(different).toEqual([]);
});

test('AC-2: no file of the sources names the fictitious types', () => {
  const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((file) =>
    file.endsWith('.ts'),
  );
  expect(files.length).toBeGreaterThan(0);
  expect(files.filter((file) => /gadget/i.test(readFileSync(join(SRC, file), 'utf8')))).toEqual([]);
});
