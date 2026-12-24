import { expect, test } from 'vitest';
import { parseVocabulary } from '../src/index';
import { lineOf, vocabulary } from './helpers';

const BASE = `graph_version: 1.0.0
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
relation_types: []
`;

function expectDefect(text: string, line: number, path: (string | number)[]): void {
  const result = parseVocabulary(text);
  expect(result).not.toHaveProperty('registry');
  expect(result).toMatchObject({ ok: false, errors: [{ line, path }] });
}

// BASE with `added` inserted right after `after`.
const insert = (after: string, added: string): string => {
  expect(BASE).toContain(after);
  return BASE.replace(after, after + added);
};

test('T20 AC-8: a repeated status is rejected', () => {
  const text = insert('  - ok\n', '  - ok\n');
  expectDefect(text, lineOf(text, '  - ok', 2), ['statuses', 1]);
});

test('T20 AC-8: a repeated common field is rejected', () => {
  const text = insert('    required: true\n', '  - name: id\n    type: text\n');
  expectDefect(text, lineOf(text, '  - name: id', 2), ['common_fields', 1, 'name']);
});

test('T20 AC-8: a repeated relation field is rejected', () => {
  const text = insert(
    '  - name: one_of\n    type: text\n    required: false\n',
    '  - name: one_of\n    type: text\n    required: false\n',
  );
  expectDefect(text, lineOf(text, '  - name: one_of', 2), ['relation_fields', 1, 'name']);
});

test('T20 AC-8: a repeated own field of a node type is rejected', () => {
  const field = '      - name: note\n        type: text\n        required: false\n';
  const text = insert(field, field);
  expectDefect(text, lineOf(text, '      - name: note', 2), [
    'node_types',
    0,
    'fields',
    1,
    'name',
  ]);
});

test('T20 AC-8: an own field without required is rejected', () => {
  const text = BASE.replace(
    '        type: text\n        required: false\nrelation_types',
    '        type: text\nrelation_types',
  );
  expect(text).not.toBe(BASE);
  expectDefect(text, lineOf(text, '      - name: note'), ['node_types', 0, 'fields', 0]);
});

test('T20 AC-8: graph/vocabulary.yaml still parses, and a repeated status in it does not', () => {
  expect(parseVocabulary(vocabulary).ok).toBe(true);
  const text = vocabulary.replace('  - withdrawn\n', '  - withdrawn\n  - ok\n');
  expectDefect(text, lineOf(text, '  - ok', 2), ['statuses', 5]);
});
