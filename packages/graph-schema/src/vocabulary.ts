import { parseDocument } from 'yaml';

const VALUE_TYPES = ['text', 'condition', 'enum'] as const;
const CARDINALITIES = ['many_to_many', 'many_to_one'] as const;
const PROPAGATIONS = ['none', 'source_to_target', 'target_to_source'] as const;

export type ValueType = (typeof VALUE_TYPES)[number];
export type Cardinality = (typeof CARDINALITIES)[number];
export type Propagation = (typeof PROPAGATIONS)[number];

export interface Field {
  name: string;
  type: ValueType;
  required?: boolean;
  values?: string[];
}

export interface NodeType {
  name: string;
  fallback_url_required: boolean;
  fields: Field[];
}

export interface Endpoint {
  from: string;
  to: string;
}

export interface RelationType {
  name: string;
  endpoints: Endpoint[];
  cardinality: Cardinality;
  cycles_allowed: boolean;
  propagation: Propagation;
}

export interface Registry {
  graph_version: string;
  statuses: string[];
  common_fields: Field[];
  relation_fields: Field[];
  node_types: NodeType[];
  relation_types: RelationType[];
}

export interface VocabularyError {
  line: number;
  path: (string | number)[];
  message: string;
}

export type ParseResult =
  | { ok: true; registry: Registry }
  | { ok: false; errors: VocabularyError[] };

type Path = (string | number)[];
type Obj = Record<string, unknown>;

// Raised inside the parser at the first defect; parseVocabulary turns it into a VocabularyError.
class Defect extends Error {
  readonly path: Path;

  constructor(path: Path, message: string) {
    super(message);
    this.path = path;
  }
}

const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

function fail(path: Path, message: string): never {
  throw new Defect(path, message);
}

function asList(value: unknown, path: Path): unknown[] {
  if (!Array.isArray(value)) fail(path, 'expected a list');
  return value;
}

function asText(value: unknown, path: Path): string {
  if (typeof value !== 'string') fail(path, 'expected text');
  return value;
}

function asFlag(value: unknown, path: Path): boolean {
  if (typeof value !== 'boolean') fail(path, 'expected true or false');
  return value;
}

function asChoice<T extends string>(value: unknown, choices: readonly T[], path: Path): T {
  const choice = choices.find((candidate) => candidate === value);
  if (choice === undefined) fail(path, `expected one of ${choices.join(', ')}`);
  return choice;
}

// A mapping with exactly the given keys (unknown keys are defects, so typos surface).
function entry(value: unknown, path: Path, keys: string[]): Obj {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail(path, 'expected a mapping');
  }
  const obj = value as Obj;
  for (const key of Object.keys(obj)) {
    if (!keys.includes(key)) fail([...path, key], `unknown key ${key}`);
  }
  return obj;
}

function need(obj: Obj, key: string, path: Path): unknown {
  if (!Object.hasOwn(obj, key)) fail(path, `missing ${key}`);
  return obj[key];
}

function parseField(value: unknown, path: Path): Field {
  const obj = entry(value, path, ['name', 'type', 'required', 'values']);
  const field: Field = {
    name: asText(need(obj, 'name', path), [...path, 'name']),
    type: asChoice(need(obj, 'type', path), VALUE_TYPES, [...path, 'type']),
  };
  if (Object.hasOwn(obj, 'required')) field.required = asFlag(obj.required, [...path, 'required']);
  if (field.type === 'enum') {
    const valuesPath = [...path, 'values'];
    field.values = asList(need(obj, 'values', path), valuesPath).map((item, i) =>
      asText(item, [...valuesPath, i]),
    );
  } else if (Object.hasOwn(obj, 'values')) {
    fail([...path, 'values'], 'values only apply to enum fields');
  }
  return field;
}

// `own` marks the fields of a node type, which must say whether they are required.
function parseFields(value: unknown, path: Path, own: boolean): Field[] {
  const fields = asList(value, path).map((item, i) => {
    const field = parseField(item, [...path, i]);
    if (own && field.required === undefined) fail([...path, i], 'missing required');
    return field;
  });
  assertUnique(fields.map((field) => field.name), path, 'field', ['name']);
  return fields;
}

function parseNodeType(value: unknown, path: Path): NodeType {
  const obj = entry(value, path, ['name', 'fallback_url_required', 'fields']);
  return {
    name: asText(need(obj, 'name', path), [...path, 'name']),
    fallback_url_required: asFlag(need(obj, 'fallback_url_required', path), [
      ...path,
      'fallback_url_required',
    ]),
    fields: parseFields(need(obj, 'fields', path), [...path, 'fields'], true),
  };
}

function parseEndpoint(value: unknown, path: Path): Endpoint {
  const obj = entry(value, path, ['from', 'to']);
  return {
    from: asText(need(obj, 'from', path), [...path, 'from']),
    to: asText(need(obj, 'to', path), [...path, 'to']),
  };
}

function parseRelationType(value: unknown, path: Path): RelationType {
  const obj = entry(value, path, [
    'name',
    'endpoints',
    'cardinality',
    'cycles_allowed',
    'propagation',
  ]);
  const endpointsPath = [...path, 'endpoints'];
  return {
    name: asText(need(obj, 'name', path), [...path, 'name']),
    endpoints: asList(need(obj, 'endpoints', path), endpointsPath).map((item, i) =>
      parseEndpoint(item, [...endpointsPath, i]),
    ),
    cardinality: asChoice(need(obj, 'cardinality', path), CARDINALITIES, [...path, 'cardinality']),
    cycles_allowed: asFlag(need(obj, 'cycles_allowed', path), [...path, 'cycles_allowed']),
    propagation: asChoice(need(obj, 'propagation', path), PROPAGATIONS, [...path, 'propagation']),
  };
}

// Names must be distinct; the defect points at the repeated item, or at `suffix` below it.
function assertUnique(names: string[], path: Path, label: string, suffix: Path = []): void {
  const seen = new Set<string>();
  names.forEach((name, i) => {
    if (seen.has(name)) fail([...path, i, ...suffix], `duplicate ${label} ${name}`);
    seen.add(name);
  });
}

function parseRegistry(root: unknown): Registry {
  const obj = entry(root, [], [
    'graph_version',
    'statuses',
    'common_fields',
    'relation_fields',
    'node_types',
    'relation_types',
  ]);
  const version = need(obj, 'graph_version', []);
  if (typeof version !== 'string' || !SEMVER.test(version)) {
    fail(['graph_version'], 'expected a semantic version such as 1.0.0');
  }
  const statusesPath = ['statuses'];
  const nodeTypesPath = ['node_types'];
  const relationTypesPath = ['relation_types'];

  const statuses = asList(need(obj, 'statuses', []), statusesPath).map((item, i) =>
    asText(item, [...statusesPath, i]),
  );
  assertUnique(statuses, statusesPath, 'status');
  const nodeTypes = asList(need(obj, 'node_types', []), nodeTypesPath).map((item, i) =>
    parseNodeType(item, [...nodeTypesPath, i]),
  );
  assertUnique(nodeTypes.map((n) => n.name), nodeTypesPath, 'node type', ['name']);
  const relationTypes = asList(need(obj, 'relation_types', []), relationTypesPath).map(
    (item, i) => parseRelationType(item, [...relationTypesPath, i]),
  );
  assertUnique(relationTypes.map((r) => r.name), relationTypesPath, 'relation type', ['name']);

  const declared = new Set(nodeTypes.map((n) => n.name));
  relationTypes.forEach((relation, i) =>
    relation.endpoints.forEach((endpoint, j) => {
      for (const key of ['from', 'to'] as const) {
        if (!declared.has(endpoint[key])) {
          fail(
            ['relation_types', i, 'endpoints', j, key],
            `undeclared node type ${endpoint[key]}`,
          );
        }
      }
    }),
  );

  return {
    graph_version: version,
    statuses,
    common_fields: parseFields(need(obj, 'common_fields', []), ['common_fields'], false),
    relation_fields: parseFields(need(obj, 'relation_fields', []), ['relation_fields'], false),
    node_types: nodeTypes,
    relation_types: relationTypes,
  };
}

// Pure: text in, result out. Never throws.
export function parseVocabulary(text: string): ParseResult {
  const doc = parseDocument(text);
  const lineAt = (offset: number): number => text.slice(0, offset).split('\n').length;

  if (doc.errors.length > 0) {
    return {
      ok: false,
      errors: doc.errors.map((error) => ({
        line: lineAt(error.pos[0]),
        path: [],
        message: error.message.split('\n')[0],
      })),
    };
  }

  try {
    return { ok: true, registry: parseRegistry(doc.toJS()) };
  } catch (error) {
    if (!(error instanceof Defect)) {
      // Unexpected failure (e.g. alias limit in toJS): still reported, never thrown.
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, errors: [{ line: 1, path: [], message }] };
    }
    // Line of the defective node, or of its nearest existing ancestor.
    let line = 1;
    for (let depth = error.path.length; depth > 0; depth--) {
      const node = doc.getIn(error.path.slice(0, depth), true) as
        | { range?: readonly number[] | null }
        | undefined;
      if (node?.range) {
        line = lineAt(node.range[0] ?? 0);
        break;
      }
    }
    return { ok: false, errors: [{ line, path: error.path, message: error.message }] };
  }
}
