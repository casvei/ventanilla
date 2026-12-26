import { checkCondition, checkVariables, type Condition, type Variable } from './conditions.ts';
import { findCycles } from './cycles.ts';
import { HTTPS_PATTERN, ID_PATTERN, LOCATOR_PATTERN, SCOPE_PATTERN } from './schema.ts';
import {
  compare,
  isBlank,
  readSource,
  textOf,
  type GraphError,
  type Site,
  type SourceField,
  type SourceInput,
  type SourceNode,
} from './source.ts';
import { parseVocabulary, type Field, type NodeType, type Registry } from './vocabulary.ts';

export type { Condition, Variable };

export type ModelNode = { id: string; type: string } & Record<string, string | Condition>;
export type ModelEdge = { from: string; type: string; to: string } & Record<
  string,
  string | Condition
>;

export interface GraphModel {
  nodes: ModelNode[];
  edges: ModelEdge[];
  variables: Variable[];
}

export interface ValidateInput {
  vocabulary: string;
  files: SourceInput[];
}

export type ValidateResult = { ok: true; model: GraphModel } | { ok: false; errors: GraphError[] };

// An edge that keeps its position, for rules that report on the graph as a whole.
interface LocatedEdge {
  site: Site;
  data: ModelEdge;
}

type Fields = Record<string, SourceField>;
export type Report = (site: Site, code: string, message: string) => void;
export type Missing = (
  owner: Site,
  fields: Fields,
  name: string,
  code: string,
  message: string,
) => void;

interface FieldContext {
  registry: Registry;
  report: Report;
  missing: Missing;
  // Checks one condition field and keeps what it parsed for the model.
  condition: (field: SourceField) => void;
  conditions: Map<SourceField, Condition>;
}

// Format rules fixed by the file format, keyed by field name: pattern, code, message.
const FORMATS = new Map<string, [RegExp, string, (value: string) => string]>([
  ['id', [new RegExp(ID_PATTERN), 'bad_id', (v) => `id "${v}" is not kebab-case`]],
  ['url', [new RegExp(HTTPS_PATTERN), 'url_not_https', () => '"url" must be an HTTPS URL']],
  [
    'fallback_url',
    [new RegExp(HTTPS_PATTERN), 'url_not_https', () => '"fallback_url" must be an HTTPS URL'],
  ],
  [
    'locator',
    [
      new RegExp(LOCATOR_PATTERN),
      'bad_locator',
      (v) => `invalid locator "${v}"; expected boe:<anchor>, css:<selector>, heading:<text> or page`,
    ],
  ],
  ['scope', [new RegExp(SCOPE_PATTERN), 'bad_scope', (v) => `invalid scope "${v}"`]],
]);

const below = (site: Site, key: string): Site => ({ ...site, path: `${site.path}.${key}` });

// The declared fields that are present, in registry order.
const present = (
  declared: Field[],
  fields: Fields,
  conditions: FieldContext['conditions'],
): Record<string, string | Condition> =>
  Object.fromEntries(
    declared.flatMap(({ name, type }): [string, string | Condition][] => {
      const field = fields[name];
      const value = type === 'condition' ? field && conditions.get(field) : textOf(fields, name);
      return value === undefined ? [] : [[name, value]];
    }),
  );

function checkValue(context: FieldContext, field: Field, located: SourceField): void {
  const { registry, report } = context;
  const { value } = located;
  if (field.type === 'condition') {
    context.condition(located);
    return;
  }
  if (typeof value !== 'string') {
    report(located, 'wrong_type', `field "${field.name}" must be text`);
    return;
  }
  if (field.type === 'enum') {
    if (field.name === 'status') {
      if (!registry.statuses.includes(value)) {
        report(
          located,
          'unknown_status',
          `unknown status "${value}"; valid statuses: ${registry.statuses.join(', ')}`,
        );
      }
    } else if (!field.values?.includes(value)) {
      report(
        located,
        'unknown_value',
        `unknown value "${value}" for "${field.name}"; valid values: ${field.values?.join(', ')}`,
      );
    }
    return;
  }
  const format = FORMATS.get(field.name);
  if (format && !format[0].test(value)) report(located, format[1], format[2](value));
}

function checkNodeFields(context: FieldContext, node: SourceNode, nodeType: NodeType): void {
  const { registry, report, missing } = context;
  const declared = [...registry.common_fields, ...nodeType.fields];
  const names = new Set(['type', ...declared.map((field) => field.name)]);
  for (const [name, located] of Object.entries(node.fields)) {
    if (!names.has(name) && !isBlank(located.value)) {
      report(located, 'unknown_field', `unknown field "${name}"`);
    }
  }

  const url = textOf(node.fields, 'url');
  for (const field of declared) {
    if (field.name === 'id') continue; // checked for every node, whatever its type
    const located = node.fields[field.name];
    if (located && !isBlank(located.value)) {
      // A copy of `url` is one defect; its format is already reported on `url`.
      if (field.name === 'fallback_url' && url !== undefined && located.value === url) {
        report(located, 'fallback_equals_url', '"fallback_url" must differ from "url"');
      } else {
        checkValue(context, field, located);
      }
    } else if (field.name === 'fallback_url' && nodeType.fallback_url_required) {
      missing(
        node.site,
        node.fields,
        field.name,
        'missing_fallback_url',
        `missing "fallback_url", required for ${nodeType.name}`,
      );
    } else if (field.required) {
      if (field.name === 'url') {
        missing(node.site, node.fields, 'url', 'missing_url', 'missing official pointer "url"');
      } else if (field.name === 'locator') {
        missing(node.site, node.fields, 'locator', 'missing_locator', 'missing "locator"');
      } else {
        missing(
          node.site,
          node.fields,
          field.name,
          'missing_field',
          `missing required field "${field.name}"`,
        );
      }
    }
  }

  if (textOf(node.fields, 'status') !== 'ok') return;
  const status = node.fields.status!;
  for (const name of ['reviewer', 'last_verified']) {
    if (isBlank(node.fields[name]?.value)) {
      report(status, `ok_without_${name}`, `status "ok" requires "${name}"`);
    }
  }
}

const sortErrors = (errors: GraphError[]): GraphError[] =>
  errors.sort(
    (a, b) =>
      compare(a.file, b.file) ||
      compare(a.line, b.line) ||
      compare(a.path, b.path) ||
      compare(a.code, b.code),
  );

const edgeKey = ({ from, type, to, ...fields }: ModelEdge): string[] => [
  from,
  type,
  to,
  JSON.stringify(Object.entries(fields).sort(([a], [b]) => compare(a, b))),
];

const compareEdges = (a: ModelEdge, b: ModelEdge): number => {
  const other = edgeKey(b);
  return edgeKey(a).reduce((order, part, i) => order || compare(part, other[i]!), 0);
};

const pathText = (path: (string | number)[]): string =>
  path.reduce<string>(
    (text, part) =>
      typeof part === 'number' ? `${text}[${part}]` : text === '' ? part : `${text}.${part}`,
    '',
  );

// Pure: text in, result out. Never throws.
export function validate({ vocabulary, files }: ValidateInput): ValidateResult {
  const parsed = parseVocabulary(vocabulary);
  if (!parsed.ok) {
    return {
      ok: false,
      errors: sortErrors(
        parsed.errors.map(({ line, path, message }) => ({
          file: 'vocabulary.yaml',
          line,
          path: pathText(path),
          code: 'invalid_vocabulary',
          message,
        })),
      ),
    };
  }
  const { registry } = parsed;
  const nodeTypes = new Map(registry.node_types.map((type) => [type.name, type]));
  const relationTypes = new Map(registry.relation_types.map((type) => [type.name, type]));
  const relationFields = new Map(registry.relation_fields.map((field) => [field.name, field]));

  // File name order, then position, decides which of two places is the later one.
  const sources = [...files].sort((a, b) => compare(a.file, b.file)).map(readSource);
  const errors = sources.flatMap((source) => source.errors);
  const nodes = sources.flatMap((source) => source.nodes);

  const report: Report = ({ file, line, path }, code, message) => {
    errors.push({ file, line, path, code, message });
  };
  // A key the reader already reported (and dropped) is not also missing.
  const unread = new Set(errors.map((error) => `${error.file}\n${error.path}`));
  const missing: FieldContext['missing'] = (owner, fields, name, code, message) => {
    const site = below(owner, name);
    if (!unread.has(`${site.file}\n${site.path}`)) {
      report(fields[name] ?? site, code, message);
    }
  };
  const { variables, declared } = checkVariables(sources, report, missing);
  // True when some variable's id cannot be known, so no condition can be called undeclared.
  const hiddenVariables = sources.some(
    (source) =>
      source.hiddenVariables ||
      source.variables.some((variable) => textOf(variable.fields, 'id') === undefined),
  );
  const conditions: FieldContext['conditions'] = new Map();
  const condition: FieldContext['condition'] = (field) => {
    const parsed = checkCondition(field, { declared, hiddenVariables, report });
    if (parsed) conditions.set(field, parsed);
  };
  const context: FieldContext = { registry, report, missing, condition, conditions };

  // True when some node's id cannot be known, so no reference can be called dangling.
  const hiddenNodes =
    nodes.some((node) => textOf(node.fields, 'id') === undefined) ||
    sources.some((source) => {
      const read = new Set(source.nodes.map((node) => node.site.path));
      return source.errors.some(
        (error) =>
          error.code === 'missing_nodes' ||
          (error.code === 'invalid_yaml' && error.path === '') ||
          (/^nodes\[\d+\]$/.test(error.path) && !read.has(error.path)),
      );
    });

  const byId = new Map<string, SourceNode>();
  for (const node of nodes) {
    const id = node.fields.id;
    if (!id || isBlank(id.value)) {
      missing(node.site, node.fields, 'id', 'missing_field', 'missing required field "id"');
      continue;
    }
    checkValue(context, { name: 'id', type: 'text' }, id);
    if (typeof id.value !== 'string') continue;
    if (byId.has(id.value)) report(id, 'duplicate_id', `duplicate id "${id.value}"`);
    else byId.set(id.value, node);
  }

  const typeOf = (node: SourceNode): NodeType | undefined =>
    nodeTypes.get(textOf(node.fields, 'type') ?? '');

  const edges: LocatedEdge[] = [];
  for (const node of nodes) {
    const type = node.fields.type;
    const nodeType = typeOf(node);
    if (nodeType) {
      checkNodeFields(context, node, nodeType);
    } else if (!type || isBlank(type.value)) {
      missing(node.site, node.fields, 'type', 'missing_field', 'missing required field "type"');
    } else if (typeof type.value !== 'string') {
      report(type, 'wrong_type', 'field "type" must be text');
    } else {
      report(
        type,
        'unknown_node_type',
        `unknown node type "${type.value}"; valid types: ${[...nodeTypes.keys()].join(', ')}`,
      );
    }

    const from = textOf(node.fields, 'id');
    for (const [name, relation] of Object.entries(node.relations)) {
      const relationType = relationTypes.get(name);
      if (!relationType) {
        report(
          relation.site,
          'unknown_relation_type',
          `unknown relation type "${name}"; valid types: ${[...relationTypes.keys()].join(', ')}`,
        );
        continue;
      }

      const targets = new Set<string>();
      const groups = new Map<string, { site: Site; targets: Set<string>; unsure: boolean }>();
      for (const edge of relation.edges) {
        for (const [key, located] of Object.entries(edge.fields)) {
          if (key !== 'to' && !relationFields.has(key) && !isBlank(located.value)) {
            report(located, 'unknown_edge_field', `unknown edge field "${key}"`);
          }
        }
        for (const field of registry.relation_fields) {
          const located = edge.fields[field.name];
          if (located && !isBlank(located.value)) checkValue(context, field, located);
          else if (field.required) {
            missing(
              edge.site,
              edge.fields,
              field.name,
              'missing_field',
              `missing required field "${field.name}"`,
            );
          }
        }

        const to = textOf(edge.fields, 'to');
        const group = relationFields.has('one_of') ? textOf(edge.fields, 'one_of') : undefined;
        if (group !== undefined) {
          const members = groups.get(group) ?? {
            site: edge.fields.one_of!,
            targets: new Set<string>(),
            unsure: false,
          };
          if (to === undefined) members.unsure = true;
          else members.targets.add(to);
          groups.set(group, members);
        }

        const toField = edge.fields.to;
        if (to === undefined) {
          if (toField && !isBlank(toField.value)) {
            report(toField, 'wrong_type', 'field "to" must be text');
          } else {
            missing(edge.site, edge.fields, 'to', 'missing_field', 'missing required field "to"');
          }
          continue;
        }

        const target = byId.get(to);
        if (!target) {
          if (!hiddenNodes) {
            report(toField!, 'dangling_reference', `no node has the id "${to}"`);
            continue;
          }
        } else {
          const targetType = typeOf(target);
          const allowed = relationType.endpoints.some(
            (end) => end.from === nodeType?.name && end.to === targetType?.name,
          );
          if (nodeType && targetType && !allowed) {
            report(
              edge.site,
              'disallowed_endpoints',
              `relation "${name}" does not allow ${nodeType.name} -> ${targetType.name}`,
            );
            continue;
          }
        }

        // Only a new target can exceed the cardinality; a repeated edge does not.
        if (!targets.has(to)) {
          targets.add(to);
          if (relationType.cardinality === 'many_to_one' && targets.size > 1) {
            report(
              edge.site,
              'cardinality_exceeded',
              `relation "${name}" allows only one target per node`,
            );
          }
        }

        if (from !== undefined) {
          const values = present(registry.relation_fields, edge.fields, conditions);
          const data = { from, type: name, to, ...values };
          edges.push({ site: edge.site, data: data as ModelEdge });
        }
      }

      // An edge the reader dropped may be the group's other target.
      const read = new Set(relation.edges.map((edge) => edge.site.path));
      const incomplete = sources.some(
        (source) =>
          source.file === relation.site.file &&
          source.errors.some((error) => {
            const edgePath = /^.*\[\d+\](?=\.to$|$)/.exec(error.path)?.[0];
            return edgePath?.startsWith(`${relation.site.path}[`) && !read.has(edgePath);
          }),
      );
      for (const [group, members] of groups) {
        if (!incomplete && !members.unsure && members.targets.size === 1) {
          report(
            members.site,
            'single_target_one_of',
            `one_of group "${group}" has a single target`,
          );
        }
      }
    }
  }

  for (const { name, cycles_allowed } of registry.relation_types) {
    if (cycles_allowed) continue;
    findCycles(edges.filter((edge) => edge.data.type === name), report);
  }

  if (errors.length > 0) return { ok: false, errors: sortErrors(errors) };

  const model: GraphModel = {
    nodes: nodes
      .map((node) => {
        const nodeType = typeOf(node)!;
        return {
          id: textOf(node.fields, 'id')!,
          type: nodeType.name,
          ...present([...registry.common_fields, ...nodeType.fields], node.fields, conditions),
        } as ModelNode;
      })
      .sort((a, b) => compare(a.id, b.id)),
    edges: edges.map((edge) => edge.data).sort(compareEdges),
    variables,
  };
  return { ok: true, model };
}
