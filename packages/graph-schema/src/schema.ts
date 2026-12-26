import type { Field, NodeType, Registry, RelationType } from './vocabulary.ts';

// Patterns shared with the validator. Strings, so they work both in JSON Schema and in `new RegExp`.
export const ID_PATTERN = '^[a-z0-9]+(-[a-z0-9]+)*$';
export const HTTPS_PATTERN = '^https://\\S+$';
export const LOCATOR_PATTERN = '^(boe:[A-Za-z0-9-]+|css:.+|heading:.+|page)$';
export const SCOPE_PATTERN =
  '^(state|community:(0[1-9]|1[0-9])|municipality:(0[1-9]|[1-4][0-9]|5[0-2])[0-9]{3})$';

// Fields whose value format is fixed by the file format, keyed by field name.
const FIELD_PATTERNS: Record<string, string> = {
  id: ID_PATTERN,
  to: ID_PATTERN,
  url: HTTPS_PATTERN,
  fallback_url: HTTPS_PATTERN,
  locator: LOCATOR_PATTERN,
  scope: SCOPE_PATTERN,
};

type Json = Record<string, unknown>;

const nullable = (schema: Json): Json => ({ anyOf: [schema, { type: 'null' }] });

function valueSchema(field: Field, required: boolean): Json {
  const pattern = FIELD_PATTERNS[field.name];
  if (field.type === 'condition') {
    const reference = { $ref: '#/$defs/condition' };
    return required ? reference : nullable(reference);
  }
  let base: Json = { type: 'string' };
  if (field.type === 'enum') base = { type: 'string', enum: field.values };
  else if (pattern !== undefined) base = { type: 'string', pattern };
  return required ? base : nullable(base);
}

function objectSchema(properties: Record<string, Json>, required: string[]): Json {
  return { type: 'object', properties, required, additionalProperties: false };
}

function edgeSchema(registry: Registry): Json {
  const properties: Record<string, Json> = { to: valueSchema({ name: 'to', type: 'text' }, true) };
  const required = ['to'];
  for (const field of registry.relation_fields) {
    properties[field.name] = valueSchema(field, !!field.required);
    if (field.required) required.push(field.name);
  }
  return objectSchema(properties, required);
}

function nodeDefinition(registry: Registry, nodeType: NodeType, relationTypes: RelationType[]): Json {
  const fields = [...registry.common_fields, ...nodeType.fields];
  const properties: Record<string, Json> = { type: { const: nodeType.name } };
  const required = ['type'];
  for (const field of fields) {
    const isRequired = !!field.required || (field.name === 'fallback_url' && nodeType.fallback_url_required);
    properties[field.name] = valueSchema(field, isRequired);
    if (isRequired) required.push(field.name);
  }

  const relations: Record<string, Json> = {};
  for (const relation of relationTypes) {
    relations[relation.name] = { type: 'array', items: edgeSchema(registry) };
  }
  properties.relations = objectSchema(relations, []);
  return objectSchema(properties, required);
}

function variableSchema(): Json {
  const common = {
    id: { type: 'string', pattern: ID_PATTERN },
    question: { type: 'string' },
  };
  const values = { type: 'array', items: { type: 'string', pattern: '\\S' }, minItems: 1 };
  return {
    oneOf: [
      objectSchema({ ...common, type: { const: 'boolean' } }, ['id', 'question', 'type']),
      objectSchema({ ...common, type: { const: 'enum' }, values }, [
        'id',
        'question',
        'type',
        'values',
      ]),
    ],
  };
}

function conditionSchema(): Json {
  const condition = { $ref: '#/$defs/condition' };
  const variable = { type: 'string' };
  const value = { type: ['boolean', 'string'] };
  const list = (items: Json): Json => ({ type: 'array', items, minItems: 1 });
  return {
    anyOf: [
      objectSchema({ var: variable, equals: value }, ['var', 'equals']),
      objectSchema({ var: variable, in: list(value) }, ['var', 'in']),
      objectSchema({ and: list(condition) }, ['and']),
      objectSchema({ or: list(condition) }, ['or']),
      objectSchema({ not: condition }, ['not']),
    ],
  };
}

export function buildSchema(registry: Registry): Json {
  const $defs: Record<string, Json> = {
    variable: variableSchema(),
    condition: conditionSchema(),
  };
  for (const nodeType of registry.node_types) {
    const outgoing = registry.relation_types.filter((relation) =>
      relation.endpoints.some((endpoint) => endpoint.from === nodeType.name),
    );
    $defs[nodeType.name] = nodeDefinition(registry, nodeType, outgoing);
  }

  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: {
      variables: nullable({ type: 'array', items: { $ref: '#/$defs/variable' } }),
      nodes: {
        type: 'array',
        items: { oneOf: registry.node_types.map((nodeType) => ({ $ref: `#/$defs/${nodeType.name}` })) },
      },
    },
    required: ['nodes'],
    additionalProperties: false,
    $defs,
  };
}
