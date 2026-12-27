import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, test } from 'vitest';

const SRC = fileURLToPath(new URL('../src', import.meta.url));
const GRAPH_SCHEMA = '@ventanilla/graph-schema';

const FOREIGN = 'foreign module';
const VALUE_IMPORT = 'value import from graph-schema';
const LEAVES_SRC = 'relative import that leaves src';
const DYNAMIC = 'dynamic import()';
const REQUIRE = 'require';

const GLOBALS = new Set([
  'Date',
  'performance',
  'crypto',
  'process',
  'Buffer',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'document',
  'window',
  'navigator',
  'setTimeout',
  'setInterval',
  'console',
  'eval',
  'Function',
  'Intl',
  REQUIRE,
]);

// `(globalThis as any)`, `globalThis!` and `globalThis.globalThis` are still `globalThis`.
function unwrap(node: ts.Expression): ts.Expression {
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isTypeAssertionExpression(node)
  ) {
    return unwrap(node.expression);
  }
  return node;
}

function refersTo(node: ts.Expression, name: string): boolean {
  const target = unwrap(node);
  if (ts.isIdentifier(target)) return target.text === name;
  return (
    memberName(target) === name &&
    refersTo((target as ts.PropertyAccessExpression).expression, 'globalThis')
  );
}

// The property read by `a.b` or `a['b']`.
function memberName(node: ts.Node): string | undefined {
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) {
    return node.argumentExpression.text;
  }
  return undefined;
}

// Identifiers that only name a property or a key, so they refer to no global.
function isOnlyAName(node: ts.Identifier): boolean {
  const parent = node.parent;
  if (ts.isBindingElement(parent)) return parent.propertyName === node;
  if (ts.isQualifiedName(parent)) return parent.right === node;
  if (ts.isImportSpecifier(parent) || ts.isExportSpecifier(parent)) {
    return parent.propertyName !== undefined && parent.name === node;
  }
  return (
    (ts.isPropertyAccessExpression(parent) ||
      ts.isPropertyAssignment(parent) ||
      ts.isPropertyDeclaration(parent) ||
      ts.isPropertySignature(parent) ||
      ts.isMethodDeclaration(parent) ||
      ts.isMethodSignature(parent) ||
      ts.isGetAccessorDeclaration(parent) ||
      ts.isSetAccessorDeclaration(parent) ||
      ts.isEnumMember(parent)) &&
    parent.name === node
  );
}

// `const { name } = source`
function destructured(node: ts.Node): { name: string; source: ts.Expression } | undefined {
  if (!ts.isBindingElement(node) || !ts.isObjectBindingPattern(node.parent)) return undefined;
  const declaration = node.parent.parent;
  const key = node.propertyName ?? node.name;
  if (!ts.isVariableDeclaration(declaration) || !declaration.initializer) return undefined;
  if (!ts.isIdentifier(key) && !ts.isStringLiteralLike(key)) return undefined;
  return { name: key.text, source: declaration.initializer };
}

function moduleProblem(specifier: string, typeOnly: boolean, file: string): string | undefined {
  if (specifier === GRAPH_SCHEMA) return typeOnly ? undefined : VALUE_IMPORT;
  if (!/^\.\.?(\/|$)/.test(specifier)) return FOREIGN;
  const path = relative(SRC, resolve(dirname(file), specifier));
  const outside = path === '..' || path.startsWith(`..${sep}`) || isAbsolute(path);
  return outside ? LEAVES_SRC : undefined;
}

// Returns the entries of the "Forbidden in `src`" table that `code` breaks.
function check(code: string, file = join(SRC, 'sample.ts')): string[] {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);
  const found = new Set<string>();
  const from = (specifier: ts.Node | undefined, typeOnly: boolean): void => {
    if (!specifier || !ts.isStringLiteralLike(specifier)) return;
    const problem = moduleProblem(specifier.text, typeOnly, file);
    if (problem) found.add(problem);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      const typeOnly = node.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword;
      from(node.moduleSpecifier, typeOnly);
    } else if (ts.isExportDeclaration(node)) {
      from(node.moduleSpecifier, node.isTypeOnly);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      from(node.argument.literal, true);
    } else if (ts.isExternalModuleReference(node)) {
      found.add(REQUIRE);
      from(node.expression, false);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      found.add(DYNAMIC);
    } else if (ts.isIdentifier(node) && GLOBALS.has(node.text) && !isOnlyAName(node)) {
      found.add(node.text);
    } else if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const name = memberName(node);
      if (name === 'localeCompare') found.add(name);
      if (name === 'random' && refersTo(node.expression, 'Math')) found.add('Math.random');
      if (name && GLOBALS.has(name) && refersTo(node.expression, 'globalThis')) found.add(name);
    }
    const binding = destructured(node);
    if (binding) {
      const { name, source: object } = binding;
      if (name === 'localeCompare') found.add(name);
      if (name === 'random' && refersTo(object, 'Math')) found.add('Math.random');
      if (GLOBALS.has(name) && refersTo(object, 'globalThis')) found.add(name);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return [...found];
}

const SAMPLES: [entry: string, code: string][] = [
  [FOREIGN, "import { readFileSync } from 'node:fs';"],
  [VALUE_IMPORT, `import { type GraphModel } from '${GRAPH_SCHEMA}';`],
  [LEAVES_SRC, "import { x } from '../test/x.ts';"],
  [DYNAMIC, "const m = import('./x.ts');"],
  [REQUIRE, "const m = require('./x.ts');"],
  ['Date', 'const now = Date.now();'],
  ['Math.random', 'const n = Math.random();'],
  ['performance', 'const t = performance.now();'],
  ['crypto', 'const id = crypto.randomUUID();'],
  ['process', 'const env = process.env;'],
  ['Buffer', "const b = Buffer.from('x');"],
  ['fetch', "fetch('x');"],
  ['XMLHttpRequest', 'const r = new XMLHttpRequest();'],
  ['WebSocket', "const s = new WebSocket('x');"],
  ['localStorage', "localStorage.getItem('x');"],
  ['sessionStorage', "sessionStorage.getItem('x');"],
  ['indexedDB', "indexedDB.open('x');"],
  ['document', 'const t = document.title;'],
  ['window', 'const w = window;'],
  ['navigator', 'const l = navigator.language;'],
  ['setTimeout', 'setTimeout(() => 1, 0);'],
  ['setInterval', 'setInterval(() => 1, 0);'],
  ['console', "console.log('x');"],
  ['eval', "eval('1');"],
  ['Function', "const f = new Function('return 1');"],
  ['Intl', 'const c = new Intl.Collator();'],
  ['localeCompare', "const n = 'a'.localeCompare('b');"],
];

const ALLOWED = `
import type { GraphModel } from '${GRAPH_SCHEMA}';
import { x } from './x.ts';
export type { GraphError } from '${GRAPH_SCHEMA}';
export * from './nested/../y.ts';
// Date, fetch and process.env in a comment
const text = 'Math.random and window in a string';
const a = node.document;
const b = { process: 1, console: 2 };
const c = Math.max(rng.random(), 1);
const { document: d } = node;
interface E { fetch: string; Date(): void }
const e = [new TextEncoder(), new TextDecoder(), btoa, atob, globalThis.btoa];
`;

describe('purity of src', () => {
  test('AC-3: no source file under src breaks the table', () => {
    const files = existsSync(SRC)
      ? readdirSync(SRC, { recursive: true, encoding: 'utf8' })
          .map((name) => join(SRC, name))
          .filter((path) => statSync(path).isFile())
      : [];
    expect(files.length, 'source files checked').toBeGreaterThan(0);
    const problems = files.flatMap((file) =>
      check(readFileSync(file, 'utf8'), file).map((e) => `${relative(SRC, file)}: ${e}`),
    );
    expect(problems).toEqual([]);
  });
});

describe('the checker', () => {
  test('AC-4: there is one sample for each of the 27 entries', () => {
    expect(new Set(SAMPLES.map(([entry]) => entry)).size).toBe(27);
  });

  test.each(SAMPLES)('AC-4: reports %s', (entry, code) => {
    expect(check(code)).toEqual([entry]);
  });

  test.each([
    ["export * from 'node:fs';", FOREIGN],
    [`export * from '${GRAPH_SCHEMA}';`, VALUE_IMPORT],
    [`export { type GraphModel } from '${GRAPH_SCHEMA}';`, VALUE_IMPORT],
    ["export * from '../index.ts';", LEAVES_SRC],
    ['globalThis.fetch;', 'fetch'],
    ["(globalThis as any)['process'];", 'process'],
    ['const { console: log } = globalThis;', 'console'],
    ['const o = { process };', 'process'],
    ["Math['random']();", 'Math.random'],
    ['globalThis.Math.random();', 'Math.random'],
    ["x['localeCompare'](y);", 'localeCompare'],
  ])('AC-4: reports the other form %s', (code, entry) => {
    expect(check(code)).toEqual([entry]);
  });

  test('AC-4: reports nothing for what is allowed', () => {
    expect(check(ALLOWED)).toEqual([]);
  });
});
