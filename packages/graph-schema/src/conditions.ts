import { ID_PATTERN } from './schema.ts';
import {
  compare,
  isBlank,
  textOf,
  type GraphSource,
  type SourceField,
  type SourceVariable,
} from './source.ts';
import type { Missing, Report } from './validate.ts';

type Value = boolean | string;

export type Variable =
  | { id: string; question: string; type: 'boolean' }
  | { id: string; question: string; type: 'enum'; values: string[] };

export type Condition =
  | { op: 'equals'; var: string; value: Value }
  | { op: 'in'; var: string; values: Value[] }
  | { op: 'and' | 'or'; conditions: Condition[] }
  | { op: 'not'; condition: Condition };

// Declared variable id to its valid values; undefined when the declaration does not tell them.
export type Declared = Map<string, Value[] | undefined>;

const ID = new RegExp(ID_PATTERN);
const TYPES = ['boolean', 'enum'];
const OPERATORS = ['equals', 'in', 'and', 'or', 'not'];
const FORMS = 'invalid condition; expected {var, equals}, {var, in}, {and}, {or} or {not}';

const isTextList = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every((item) => typeof item === 'string' && !isBlank(item));

// Checks one declaration and returns its valid values, when they are known.
function checkVariable(
  { site, fields }: SourceVariable,
  report: Report,
  missing: Missing,
): Value[] | undefined {
  const absent = (name: string): void =>
    missing(site, fields, name, 'missing_field', `missing required field "${name}"`);
  const text = (name: string): string | undefined => {
    const field = fields[name];
    if (!field || isBlank(field.value)) absent(name);
    else if (typeof field.value !== 'string') {
      report(field, 'wrong_type', `field "${name}" must be text`);
    }
    return textOf(fields, name);
  };

  const id = text('id');
  if (id !== undefined && !ID.test(id)) {
    report(fields.id!, 'bad_id', `id "${id}" is not kebab-case`);
  }
  text('question');
  const type = text('type');
  if (type !== undefined && !TYPES.includes(type)) {
    report(
      fields.type!,
      'unknown_variable_type',
      `unknown variable type "${type}"; valid types: ${TYPES.join(', ')}`,
    );
  }

  // Without a usable type, nothing can be said about `values`.
  const known = ['id', 'question', 'type'];
  if (type === undefined || !TYPES.includes(type) || type === 'enum') known.push('values');
  for (const [name, field] of Object.entries(fields)) {
    if (!known.includes(name) && !isBlank(field.value)) {
      report(field, 'unknown_field', `unknown field "${name}"`);
    }
  }

  if (type === 'boolean') return [true, false];
  if (type !== 'enum') return undefined;
  const values = fields.values;
  if (!values || isBlank(values.value)) absent('values');
  else if (isTextList(values.value)) return values.value;
  else report(values, 'wrong_type', 'field "values" must be a non-empty list of text');
  return undefined;
}

// Checks every declaration; `sources` come in file name order, so the first one of an id counts.
export function checkVariables(
  sources: GraphSource[],
  report: Report,
  missing: Missing,
): { variables: Variable[]; declared: Declared } {
  const declared: Declared = new Map();
  const variables: Variable[] = [];
  for (const variable of sources.flatMap((source) => source.variables)) {
    const values = checkVariable(variable, report, missing);
    const { fields } = variable;
    const id = textOf(fields, 'id');
    if (id === undefined) continue;
    if (declared.has(id)) {
      report(fields.id!, 'duplicate_variable', `duplicate variable "${id}"`);
      continue;
    }
    declared.set(id, values);
    // Incomplete items only exist next to errors, and then no model is returned.
    const question = textOf(fields, 'question')!;
    variables.push(
      textOf(fields, 'type') === 'enum'
        ? { id, question, type: 'enum', values: values as string[] }
        : { id, question, type: 'boolean' },
    );
  }
  return { variables: variables.sort((a, b) => compare(a.id, b.id)), declared };
}

const shown = (value: unknown): string => {
  if (Array.isArray(value)) return 'a list';
  return typeof value === 'object' && value !== null ? 'a mapping' : JSON.stringify(value);
};

interface ConditionContext {
  declared: Declared;
  hiddenVariables: boolean;
  report: Report;
}

// Checks the condition held by `field`; returns it parsed, or undefined when it has a defect.
export function checkCondition(
  field: SourceField,
  { declared, hiddenVariables, report }: ConditionContext,
): Condition | undefined {
  // Containers being walked: a YAML alias can make a condition contain itself.
  const inside = new Set<unknown>();

  const fail = (keys: (string | number)[], code: string, message: string): undefined => {
    const path = keys.reduce<string>(
      (text, key) => (typeof key === 'number' ? `${text}[${key}]` : `${text}.${key}`),
      field.path,
    );
    report({ file: field.file, line: field.lineAt(keys), path }, code, message);
  };

  const comparison = (
    mapping: Record<string, unknown>,
    keys: (string | number)[],
  ): Condition | undefined => {
    const id = mapping.var;
    let allowed: Value[] | undefined;
    if (typeof id !== 'string' || isBlank(id)) {
      fail([...keys, 'var'], 'wrong_type', 'field "var" must be text');
    } else if (declared.has(id)) {
      allowed = declared.get(id);
    } else if (!hiddenVariables) {
      const ids = [...declared.keys()].sort(compare).join(', ') || 'none';
      fail(
        [...keys, 'var'],
        'undeclared_variable',
        `undeclared variable "${id}"; declared variables: ${ids}`,
      );
    }

    // True when the value fits the variable, or when there is nothing to compare it with.
    const fits = (value: unknown, at: (string | number)[]): boolean => {
      if (!allowed || allowed.includes(value as Value)) return true;
      fail(
        at,
        'bad_variable_value',
        `value ${shown(value)} is not valid for variable "${String(id)}"; valid values: ${allowed.join(', ')}`,
      );
      return false;
    };

    if (Object.hasOwn(mapping, 'equals')) {
      const value = mapping.equals;
      if (!fits(value, [...keys, 'equals']) || !allowed) return undefined;
      return { op: 'equals', var: id as string, value: value as Value };
    }
    const values = mapping.in;
    const at = [...keys, 'in'];
    if (isBlank(values) || (Array.isArray(values) && values.length === 0)) {
      return fail(at, 'empty_condition', '"in" needs at least one value');
    }
    if (!Array.isArray(values)) return fail(at, 'bad_condition', '"in" must be a list of values');
    const wrong = values.filter((value, i) => !fits(value, [...at, i]));
    if (wrong.length > 0 || !allowed) return undefined;
    return { op: 'in', var: id as string, values: values as Value[] };
  };

  const group = (
    op: 'and' | 'or',
    list: unknown,
    keys: (string | number)[],
  ): Condition | undefined => {
    if (isBlank(list) || (Array.isArray(list) && list.length === 0)) {
      return fail(keys, 'empty_condition', `"${op}" needs at least one condition`);
    }
    if (!Array.isArray(list)) {
      return fail(keys, 'bad_condition', `"${op}" must be a list of conditions`);
    }
    if (inside.has(list)) return fail(keys, 'bad_condition', FORMS);
    inside.add(list);
    const items = list.map((item, i) => walk(item, [...keys, i]));
    inside.delete(list);
    const conditions = items.filter((item) => item !== undefined);
    return conditions.length === items.length ? { op, conditions } : undefined;
  };

  const walk = (value: unknown, keys: (string | number)[]): Condition | undefined => {
    if (typeof value !== 'object' || value === null || Array.isArray(value) || inside.has(value)) {
      return fail(keys, 'bad_condition', FORMS);
    }
    const mapping = value as Record<string, unknown>;
    const names = Object.keys(mapping);
    const unknown = names.filter((name) => name !== 'var' && !OPERATORS.includes(name));
    for (const name of unknown) {
      fail(
        [...keys, name],
        'unknown_operator',
        `unknown operator "${name}"; valid operators: ${OPERATORS.join(', ')}`,
      );
    }
    if (unknown.length > 0) return undefined;

    const form = names.sort(compare).join(' ');
    if (form === 'equals var' || form === 'in var') return comparison(mapping, keys);
    if (form !== 'and' && form !== 'or' && form !== 'not') {
      return fail(keys, 'bad_condition', FORMS);
    }
    inside.add(value);
    let parsed: Condition | undefined;
    if (form === 'not') {
      const condition = walk(mapping.not, [...keys, 'not']);
      parsed = condition && { op: 'not', condition };
    } else {
      parsed = group(form, mapping[form], [...keys, form]);
    }
    inside.delete(value);
    return parsed;
  };

  return walk(field.value, []);
}
