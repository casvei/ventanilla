import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, test } from 'vitest';

const SRC = fileURLToPath(new URL('../src', import.meta.url));
const PACKAGES = ['pg', 'cheerio', 'robots-parser'];

function forbiddenModule(specifier: string, file: string): string | undefined {
  if (specifier.startsWith('node:')) return 'node:*';
  if (specifier.startsWith('.')) {
    const target = relative(SRC, resolve(dirname(file), specifier));
    return target.split(sep)[0] === 'adapters' ? 'adapters' : undefined;
  }
  return PACKAGES.find((name) => specifier === name || specifier.startsWith(`${name}/`));
}

function moduleSpecifier(node: ts.Node): ts.Node | undefined {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return node.moduleSpecifier;
  if (ts.isExternalModuleReference(node)) return node.expression;
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) return node.argument.literal;
  if (
    ts.isCallExpression(node) &&
    (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(node.expression) && node.expression.text === 'require'))
  ) {
    return node.arguments[0];
  }
  return undefined;
}

const isGlobal = (node: ts.Node, name: string): boolean =>
  (ts.isIdentifier(node) && node.text === name) ||
  (ts.isPropertyAccessExpression(node) &&
    node.name.text === name &&
    isGlobal(node.expression, 'globalThis'));

// An identifier that reads a binding, not the name of a member or of a declaration.
function isReference(node: ts.Identifier): boolean {
  const parent = node.parent;
  if (ts.isPropertyAccessExpression(parent) && parent.name === node) {
    return isGlobal(parent.expression, 'globalThis');
  }
  return !('name' in parent && parent.name === node) || ts.isShorthandPropertyAssignment(parent);
}

function violations(source: string, file: string): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    const specifier = moduleSpecifier(node);
    if (specifier && ts.isStringLiteralLike(specifier)) {
      const category = forbiddenModule(specifier.text, file);
      if (category) found.push(category);
    }
    if (
      ts.isPropertyAccessExpression(node) &&
      node.name.text === 'now' &&
      isGlobal(node.expression, 'Date')
    ) {
      found.push('Date.now');
    }
    if (ts.isNewExpression(node) && isGlobal(node.expression, 'Date') && !node.arguments?.length) {
      found.push('new Date()');
    }
    if (ts.isIdentifier(node) && ['setTimeout', 'fetch'].includes(node.text) && isReference(node)) {
      found.push(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true));
  return found;
}

const sources = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .filter((name) => /\.[cm]?tsx?$/.test(name))
        .map((name) => join(dir, name))
    : [];

describe('AC-6: the guard over src/ports and src/app', () => {
  test('finds nothing forbidden in the sources', () => {
    const ports = sources(join(SRC, 'ports'));
    // Without this the guard would pass over nothing.
    expect(ports.map((file) => relative(SRC, file).split(sep).join('/'))).toEqual(
      expect.arrayContaining(['ports/clock.ts', 'ports/graph.ts', 'ports/source-reader.ts']),
    );
    const found = [...ports, ...sources(join(SRC, 'app'))].flatMap((file) =>
      violations(readFileSync(file, 'utf8'), file).map((v) => `${relative(SRC, file)}: ${v}`),
    );
    expect(found).toEqual([]);
  });

  test('#83 AC-10: the guard reads app/watch-links.ts and finds nothing forbidden in it', () => {
    const job = join(SRC, 'app', 'watch-links.ts');
    expect(sources(join(SRC, 'app'))).toContain(job);
    expect(violations(readFileSync(job, 'utf8'), job)).toEqual([]);
  });

  const sample = join(SRC, 'ports', 'sample.ts');

  test.each([
    ['adapters', "import { a } from '../adapters/a.ts';"],
    ['pg', "import type { Pool } from 'pg';"],
    ['cheerio', "export { load } from 'cheerio';"],
    ['robots-parser', "const parser = await import('robots-parser');"],
    ['node:*', "const fs = require('node:fs');"],
    ['pg', "type Pool = import('pg').Pool;"],
    ['Date.now', 'const t = Date.now();'],
    ['new Date()', 'const d = new Date();'],
    ['setTimeout', 'setTimeout(() => {}, 1);'],
    ['fetch', "await globalThis.fetch('https://example.invalid');"],
  ])('reports %s', (category, source) => {
    expect(violations(source, sample)).toEqual([category]);
  });

  test('accepts new Date(value) and members named like a forbidden global', () => {
    const source = 'const d = new Date(value); interface R { fetch(): void } r.fetch();';
    expect(violations(source, sample)).toEqual([]);
  });
});
