import {
  isAlias,
  isMap,
  isNode,
  isScalar,
  isSeq,
  LineCounter,
  parseDocument,
  type YAMLMap,
} from 'yaml';

export interface SourceInput {
  file: string;
  text: string;
}

// Where a value or an item sits: file, 1-based line, and text path such as `nodes[3].relations.precedes[0]`.
export interface Site {
  file: string;
  line: number;
  path: string;
}

export interface Located<T> extends Site {
  value: T;
}

// A field of a node, edge or variable. `lineAt` gives the line of a key or list item inside its value.
export interface SourceField extends Located<unknown> {
  lineAt: (keys: (string | number)[]) => number;
}

export interface GraphError extends Site {
  code: string;
  message: string;
}

// `site` is the start of the edge; `fields` includes `to`, each at its key.
export interface SourceEdge {
  site: Site;
  fields: Record<string, SourceField>;
}

// `site` is the key of the relation type.
export interface SourceRelation {
  site: Site;
  edges: SourceEdge[];
}

// `site` is the start of the node; `fields` excludes `relations`, each at its key.
export interface SourceNode {
  site: Site;
  fields: Record<string, SourceField>;
  relations: Record<string, SourceRelation>;
}

// `site` is the start of the variable mapping.
export interface SourceVariable {
  site: Site;
  fields: Record<string, SourceField>;
}

// Partial results are returned next to the errors, so the validator still sees the valid parts.
export interface GraphSource {
  file: string;
  nodes: SourceNode[];
  variables: SourceVariable[];
  // True when the file may declare variables that could not be read at all.
  hiddenVariables: boolean;
  errors: GraphError[];
}

// Code unit order, so results do not depend on the locale.
export const compare = (a: string | number, b: string | number): number =>
  a < b ? -1 : a > b ? 1 : 0;

// Null and blank values count as absent everywhere.
export const isBlank = (value: unknown): boolean =>
  value === null || value === undefined || (typeof value === 'string' && value.trim() === '');

// The value of a field when it is usable text.
export const textOf = (fields: Record<string, SourceField>, name: string): string | undefined => {
  const value = fields[name]?.value;
  return typeof value === 'string' && !isBlank(value) ? value : undefined;
};

interface Entry {
  key: string;
  line: number;
  path: string;
  value: unknown;
}

const child = (path: string, key: string): string => (path === '' ? key : `${path}.${key}`);

// Pure: text in, result out. Never throws; malformed input becomes errors.
export function readSource({ file, text }: SourceInput): GraphSource {
  const lines = new LineCounter();
  const doc = parseDocument(text, { lineCounter: lines });
  const errors: GraphError[] = [];
  const report = (line: number, path: string, code: string, message: string): void => {
    errors.push({ file, line, path, code, message });
  };
  const deref = (node: unknown): unknown => (isAlias(node) ? node.resolve(doc) : node);
  const startLine = (node: unknown): number => {
    const start = isNode(node) ? node.range?.[0] : undefined;
    return start === undefined ? 1 : lines.linePos(start).line;
  };

  if (doc.errors.length > 0) {
    for (const error of doc.errors) {
      report(lines.linePos(error.pos[0]).line, '', 'invalid_yaml', error.message.split('\n')[0]!);
    }
    return { file, nodes: [], variables: [], hiddenVariables: true, errors };
  }

  // Plain JS value of a field or edge value; a YAML error here is reported and the value dropped.
  const plainOf = (
    value: unknown,
    path: string,
    line: number,
  ): { ok: true; value: unknown } | { ok: false } => {
    try {
      return { ok: true, value: isNode(value) ? value.toJS(doc) : (value ?? null) };
    } catch (error) {
      report(line, path, 'invalid_yaml', error instanceof Error ? error.message : String(error));
      return { ok: false };
    }
  };

  // Entries of a mapping; a non-text key is reported against the mapping.
  const entriesOf = (map: YAMLMap, path: string): Entry[] => {
    const entries: Entry[] = [];
    for (const pair of map.items) {
      const key = deref(pair.key);
      const line = startLine(pair.key);
      if (!isScalar(key)) {
        report(line, path, 'wrong_shape', 'expected a text key');
        continue;
      }
      const name = String(key.value);
      entries.push({ key: name, line, path: child(path, name), value: pair.value });
    }
    return entries;
  };

  const lineIn = (value: unknown, line: number, keys: (string | number)[]): number => {
    let node = value;
    let found = line;
    for (const key of keys) {
      const container = deref(node);
      if (isMap(container)) {
        const pair = container.items.find((item) => {
          const name = deref(item.key);
          return isScalar(name) && String(name.value) === key;
        });
        if (!pair) break;
        found = startLine(pair.key);
        node = pair.value;
      } else if (isSeq(container) && typeof key === 'number') {
        node = container.items[key];
        found = startLine(node);
      } else break;
    }
    return found;
  };

  // Null prototype: a YAML key such as `__proto__` stays plain data.
  const fieldsOf = (entries: Entry[]): Record<string, SourceField> => {
    const fields: Record<string, SourceField> = Object.create(null);
    for (const entry of entries) {
      const plain = plainOf(entry.value, entry.path, entry.line);
      if (plain.ok) {
        fields[entry.key] = {
          file,
          line: entry.line,
          path: entry.path,
          value: plain.value,
          lineAt: (keys) => lineIn(entry.value, entry.line, keys),
        };
      }
    }
    return fields;
  };

  const edgeOf = (item: unknown, path: string): SourceEdge | undefined => {
    const edge = deref(item);
    if (!isMap(edge)) {
      report(startLine(item), path, 'wrong_shape', 'expected an edge mapping');
      return undefined;
    }
    const entries = entriesOf(edge, path);
    if (!entries.some((entry) => entry.key === 'to')) {
      report(startLine(item), child(path, 'to'), 'missing_field', 'missing required field "to"');
      return undefined;
    }
    return { site: { file, line: startLine(item), path }, fields: fieldsOf(entries) };
  };

  const relationsOf = (entry: Entry): Record<string, SourceRelation> => {
    const map = deref(entry.value);
    if (!isMap(map)) {
      report(entry.line, entry.path, 'wrong_shape', 'expected a mapping of relation types');
      return {};
    }
    const relations: Record<string, SourceRelation> = Object.create(null);
    for (const relation of entriesOf(map, entry.path)) {
      const list = deref(relation.value);
      if (!isSeq(list)) {
        report(relation.line, relation.path, 'wrong_shape', 'expected a list of edges');
        continue;
      }
      const edges = list.items.flatMap((item, i) => {
        const edge = edgeOf(item, `${relation.path}[${i}]`);
        return edge ? [edge] : [];
      });
      relations[relation.key] = {
        site: { file, line: relation.line, path: relation.path },
        edges,
      };
    }
    return relations;
  };

  const nodeOf = (item: unknown, path: string): SourceNode | undefined => {
    const node = deref(item);
    if (!isMap(node)) {
      report(startLine(item), path, 'wrong_shape', 'expected a node mapping');
      return undefined;
    }
    const entries = entriesOf(node, path);
    const relationsEntry = entries.find((entry) => entry.key === 'relations');
    return {
      site: { file, line: startLine(item), path },
      fields: fieldsOf(entries.filter((entry) => entry !== relationsEntry)),
      relations: relationsEntry ? relationsOf(relationsEntry) : Object.create(null),
    };
  };

  const root = doc.contents;
  if (!isMap(root)) {
    report(1, 'nodes', 'missing_nodes', 'missing nodes list');
    return { file, nodes: [], variables: [], hiddenVariables: true, errors };
  }

  let nodesEntry: Entry | undefined;
  let variablesEntry: Entry | undefined;
  for (const entry of entriesOf(root, '')) {
    if (entry.key === 'nodes') nodesEntry = entry;
    else if (entry.key === 'variables') variablesEntry = entry;
    else report(entry.line, entry.path, 'unknown_key', `unknown key ${entry.key}`);
  }

  let hiddenVariables = false;
  const variables: SourceVariable[] = [];
  const declarations = deref(variablesEntry?.value);
  if (variablesEntry && isSeq(declarations)) {
    declarations.items.forEach((item, i) => {
      const path = `variables[${i}]`;
      const variable = deref(item);
      if (isMap(variable)) {
        const site = { file, line: startLine(item), path };
        variables.push({ site, fields: fieldsOf(entriesOf(variable, path)) });
      } else {
        hiddenVariables = true;
        report(startLine(item), path, 'wrong_shape', 'expected a variable mapping');
      }
    });
  } else if (variablesEntry && !isBlank(isScalar(declarations) ? declarations.value : declarations)) {
    hiddenVariables = true;
    report(variablesEntry.line, variablesEntry.path, 'wrong_shape', 'expected a list of variables');
  }

  const list = nodesEntry ? deref(nodesEntry.value) : undefined;
  if (!isSeq(list)) {
    report(nodesEntry?.line ?? 1, 'nodes', 'missing_nodes', 'missing nodes list');
    return { file, nodes: [], variables, hiddenVariables, errors };
  }
  const nodes = list.items.flatMap((item, i) => {
    const node = nodeOf(item, `nodes[${i}]`);
    return node ? [node] : [];
  });
  return { file, nodes, variables, hiddenVariables, errors };
}
