import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseVocabulary } from '@ventanilla/graph-schema';
import ts from 'typescript';
import { expect, test } from 'vitest';
import { nodesOf, plain, summaryWorld } from './summary-world.ts';
import { A, graphOf, node } from './watch-world.ts';

const path = (url: string): string => fileURLToPath(new URL(url, import.meta.url));
const SRC = path('../src');

const list = (dir: string, extension: string): string[] =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith(extension))
    .map((name) => join(dir, name));

const withoutSqlComments = (sql: string): string => sql.replace(/--.*$|\/\*[\s\S]*?\*\//gm, ' ');

const words = (text: string): string[] => text.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? [];

// Identifiers and the words inside string and template literals. Comments are not read.
function typescriptWords(source: string): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node)) found.push(node.text);
    else if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) {
      found.push(...words(withoutSqlComments(node.text)));
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile('source.ts', source, ts.ScriptTarget.Latest, true));
  return found;
}

test('AC-2: no node or relation type is named in the SQL, the PostgreSQL adapter, the in-memory search or the app', () => {
  const vocabulary = parseVocabulary(readFileSync(path('../../../graph/vocabulary.yaml'), 'utf8'));
  if (!vocabulary.ok) throw new Error('the vocabulary does not parse');
  const names = new Set(
    [...vocabulary.registry.node_types, ...vocabulary.registry.relation_types].map((t) => t.name),
  );
  const named = (found: string[]): string[] => found.filter((word) => names.has(word));

  // The search itself: comments are ignored, quoted words and identifiers are not.
  expect(named(typescriptWords("// via\nconst a = `x = 'Step' -- requires`; const via = 1;"))).toEqual(
    ['Step', 'via'],
  );

  const sql = list(path('../migrations'), '.sql');
  const sources = list(join(SRC, 'adapters', 'postgres'), '.ts');
  const app = list(join(SRC, 'app'), '.ts');
  const memorySearch = join(SRC, 'adapters', 'memory', 'search.ts');
  expect(sql.length).toBeGreaterThan(0);
  expect(sources.length).toBeGreaterThan(0);
  expect(app.map((file) => relative(SRC, file).split(sep).join('/'))).toEqual(
    expect.arrayContaining(['app/effective-status.ts', 'app/propagation.ts']),
  );
  expect([
    ...sql.flatMap((file) =>
      named(words(withoutSqlComments(readFileSync(file, 'utf8')))).map((w) => `${file}: ${w}`),
    ),
    ...[...sources, memorySearch, ...app].flatMap((file) =>
      named(typescriptWords(readFileSync(file, 'utf8'))).map((w) => `${file}: ${w}`),
    ),
  ]).toEqual([]);
});

test('AC-5: only db.ts imports pg and no source imports PGlite', () => {
  const importers = (name: string): string[] =>
    list(SRC, '.ts')
      .filter((file) =>
        ts
          .preProcessFile(readFileSync(file, 'utf8'), true, true)
          .importedFiles.some((i) => i.fileName === name || i.fileName.startsWith(`${name}/`)),
      )
      .map((file) => relative(SRC, file).split(sep).join('/'));
  expect(importers('pg')).toEqual(['adapters/postgres/db.ts']);
  expect(importers('@electric-sql/pglite')).toEqual([]);
});

test.each(['needs_review', 'link_degraded', 'unverifiable'] as const)(
  '#84 AC-2: with invented type names a change to %s affects the last dependents',
  async (status) => {
    // `base` carries to `mid` and `mid` to `end`, each with a relation of its own.
    const graph = graphOf(
      [{ ...node('base', A), type: 'Zorb' }, plain('mid', 'Quux'), plain('end', 'Blip')],
      [
        { from: 'base', type: 'feeds', to: 'mid' },
        { from: 'end', type: 'leans_on', to: 'mid' },
      ],
    );
    const w = await summaryWorld(graph, {
      directions: { feeds: 'source_to_target', leans_on: 'target_to_source' },
    });
    await w.observe('base', status, 'code');

    const { summary } = await w.send();

    expect(nodesOf(summary.changes[0]!.affected)).toEqual(['end']);
  },
);
