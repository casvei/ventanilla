import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { parseVocabulary, validate, type GraphError } from '../src/index';

export const repoUrl = (path: string): URL => new URL(`../../../${path}`, import.meta.url);
export const readRepoFile = (path: string): string => readFileSync(repoUrl(path), 'utf8');
export const vocabulary = readRepoFile('graph/vocabulary.yaml');

export function registry(text: string = vocabulary) {
  const result = parseVocabulary(text);
  if (!result.ok) throw new Error(`parse failed: ${JSON.stringify(result.errors)}`);
  return result.registry;
}

const names = (items: { name: string }[]): string => items.map((item) => item.name).join(', ');

export type Files = { file: string; text: string }[];

export const run = async (files: Files, vocabularyText: string = vocabulary) =>
  await validate({ vocabulary: vocabularyText, files });

export async function modelOf(files: Files, vocabularyText: string = vocabulary) {
  const result = await run(files, vocabularyText);
  if (!result.ok) throw new Error(`rejected: ${JSON.stringify(result.errors)}`);
  return result.model;
}

// The errors of a rejected input; also checks that no model came with them.
export async function errorsOf(files: Files, vocabularyText: string = vocabulary) {
  const result = await run(files, vocabularyText);
  expect(Object.keys(result).sort()).toEqual(['errors', 'ok']);
  if (result.ok) throw new Error('expected errors');
  return result.errors;
}

// 1-based line of the nth (from 1) line of `text` that equals `line`.
export function lineOf(text: string, line: string, nth = 1): number {
  let seen = 0;
  const index = text.split('\n').findIndex((candidate) => candidate === line && ++seen === nth);
  if (index < 0) throw new Error(`line not found: ${line}`);
  return index + 1;
}

// A node in block style; a key set to undefined is left out.
export function node(id: string, fields: Record<string, string | undefined> = {}): string {
  const all: Record<string, string | undefined> = {
    id,
    type: 'Step',
    title: 'A title',
    description: 'Does a thing.',
    url: `https://example.org/${id}`,
    locator: 'page',
    scope: 'state',
    status: 'needs_review',
    ...fields,
  };
  return Object.entries(all)
    .filter(([, value]) => value !== undefined)
    .map(([key, value], i) => `${i === 0 ? '  - ' : '    '}${key}: ${value}\n`)
    .join('');
}

export const graph = (...nodes: string[]): string => `nodes:\n${nodes.join('')}`;

interface Expected {
  at: [line: string, nth?: number];
  path: string;
  code: string;
  message: () => string;
}

const nodeStart = (id: string): [string] => [`  - id: ${id}`];
const text = (message: string) => () => message;

// One entry per file in fixtures/invalid/, in the order of the "Rejected content" table.
export const EXPECTED: Record<string, Expected> = {
  'unknown-node-type.yaml': {
    at: ['    type: Widget'],
    path: 'nodes[0].type',
    code: 'unknown_node_type',
    message: () => `unknown node type "Widget"; valid types: ${names(registry().node_types)}`,
  },
  'unknown-relation-type.yaml': {
    at: ['      blocks:'],
    path: 'nodes[0].relations.blocks',
    code: 'unknown_relation_type',
    message: () =>
      `unknown relation type "blocks"; valid types: ${names(registry().relation_types)}`,
  },
  'unknown-field.yaml': {
    at: ['    colour: red'],
    path: 'nodes[0].colour',
    code: 'unknown_field',
    message: text('unknown field "colour"'),
  },
  'missing-required-field.yaml': {
    at: nodeStart('step-a'),
    path: 'nodes[0].title',
    code: 'missing_field',
    message: text('missing required field "title"'),
  },
  'wrong-value-type.yaml': {
    at: ['    title: 12'],
    path: 'nodes[0].title',
    code: 'wrong_type',
    message: text('field "title" must be text'),
  },
  'bad-id.yaml': {
    at: nodeStart('Bad_Id'),
    path: 'nodes[0].id',
    code: 'bad_id',
    message: text('id "Bad_Id" is not kebab-case'),
  },
  'duplicate-id.yaml': {
    at: ['  - id: step-a', 2],
    path: 'nodes[1].id',
    code: 'duplicate_id',
    message: text('duplicate id "step-a"'),
  },
  'dangling-reference.yaml': {
    at: ['        - to: step-missing'],
    path: 'nodes[0].relations.precedes[0].to',
    code: 'dangling_reference',
    message: text('no node has the id "step-missing"'),
  },
  'disallowed-endpoints.yaml': {
    at: ['        - to: agency-a'],
    path: 'nodes[0].relations.precedes[0]',
    code: 'disallowed_endpoints',
    message: text('relation "precedes" does not allow Step -> Agency'),
  },
  'cardinality-exceeded.yaml': {
    at: ['        - to: norm-b'],
    path: 'nodes[0].relations.part_of[1]',
    code: 'cardinality_exceeded',
    message: text('relation "part_of" allows only one target per node'),
  },
  'missing-url.yaml': {
    at: nodeStart('step-a'),
    path: 'nodes[0].url',
    code: 'missing_url',
    message: text('missing official pointer "url"'),
  },
  'missing-fallback-url.yaml': {
    at: nodeStart('procedure-a'),
    path: 'nodes[0].fallback_url',
    code: 'missing_fallback_url',
    message: text('missing "fallback_url", required for Procedure'),
  },
  'fallback-equals-url.yaml': {
    at: ['    fallback_url: https://example.org/step-a'],
    path: 'nodes[0].fallback_url',
    code: 'fallback_equals_url',
    message: text('"fallback_url" must differ from "url"'),
  },
  'url-not-https.yaml': {
    at: ['    url: http://example.org/step-a'],
    path: 'nodes[0].url',
    code: 'url_not_https',
    message: text('"url" must be an HTTPS URL'),
  },
  'missing-locator.yaml': {
    at: nodeStart('step-a'),
    path: 'nodes[0].locator',
    code: 'missing_locator',
    message: text('missing "locator"'),
  },
  'bad-scope-code.yaml': {
    at: ['    scope: community:99'],
    path: 'nodes[0].scope',
    code: 'bad_scope',
    message: text('invalid scope "community:99"'),
  },
  'unknown-status.yaml': {
    at: ['    status: done'],
    path: 'nodes[0].status',
    code: 'unknown_status',
    message: () => `unknown status "done"; valid statuses: ${registry().statuses.join(', ')}`,
  },
  'unknown-edge-field.yaml': {
    at: ['          weight: 3'],
    path: 'nodes[0].relations.precedes[0].weight',
    code: 'unknown_edge_field',
    message: text('unknown edge field "weight"'),
  },
  'single-target-one-of.yaml': {
    at: ['          one_of: proof'],
    path: 'nodes[0].relations.requires[0].one_of',
    code: 'single_target_one_of',
    message: text('one_of group "proof" has a single target'),
  },
  'ok-without-reviewer.yaml': {
    at: ['    status: ok'],
    path: 'nodes[0].status',
    code: 'ok_without_reviewer',
    message: text('status "ok" requires "reviewer"'),
  },
  'ok-without-last-verified.yaml': {
    at: ['    status: ok'],
    path: 'nodes[0].status',
    code: 'ok_without_last_verified',
    message: text('status "ok" requires "last_verified"'),
  },
};

export const readFixture = (path: string): string =>
  readFileSync(new URL(`./fixtures/${path}`, import.meta.url), 'utf8');

// Validates one invalid fixture alone and compares its only error in all five fields.
export async function checkInvalidFixture(file: string): Promise<void> {
  const expected = EXPECTED[file];
  if (!expected) throw new Error(`no expected error for fixture ${file}`);
  const content = readFixture(`invalid/${file}`);
  const error: GraphError = {
    file,
    line: lineOf(content, ...expected.at),
    path: expected.path,
    code: expected.code,
    message: expected.message(),
  };
  expect(await errorsOf([{ file, text: content }])).toEqual([error]);
}
