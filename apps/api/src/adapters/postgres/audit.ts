import type { Registry } from '@ventanilla/graph-schema';
import type { Db } from './db.ts';
import { SCHEMA_POLICY } from './schema-policy.ts';

export interface AuditResult {
  tables: { name: string; rows: number }[];
  // One finding per offending column, `column` is `<table>.<column>`; a key of nodes.fields
  // is `column: 'nodes.fields'` and the problem names the node id and the key, never the value.
  findings: { column: string; problem: string }[];
}

interface CatalogueRow {
  table: string;
  column: string;
  nullable: string;
}

// The name is data taken from the catalogue: quoted as an identifier, never spliced as SQL.
const identifier = (name: string): string => `"${name.replaceAll('"', '""')}"`;

// The keys of nodes.fields that the vocabulary does not declare for the type of their node.
async function undeclaredNodeKeys(db: Db, registry: Registry): Promise<AuditResult['findings']> {
  const { rows } = await db.query<{ id: string; type: string; fields: Record<string, unknown> | null }>(
    'select id, type, fields from nodes',
  );
  const findings: AuditResult['findings'] = [];
  for (const { id, type, fields } of rows) {
    const nodeType = registry.node_types.find((candidate) => candidate.name === type);
    const declared = new Set([...registry.common_fields, ...(nodeType?.fields ?? [])].map((field) => field.name));
    for (const key of Object.keys(fields ?? {})) {
      if (!declared.has(key)) {
        findings.push({ column: 'nodes.fields', problem: `node "${id}" has key "${key}" its type does not declare` });
      }
    }
  }
  return findings;
}

export async function auditDatabase(db: Db, registry: Registry): Promise<AuditResult> {
  const { rows } = await db.query<CatalogueRow>(
    `select table_name as "table", column_name as "column", is_nullable as nullable
       from information_schema.columns
      where table_schema = current_schema()
      order by table_name, ordinal_position`,
  );
  // table -> column -> whether the column allows NULL
  const catalogue = new Map<string, Map<string, boolean>>();
  for (const { table, column, nullable } of rows) {
    const columns = catalogue.get(table) ?? new Map<string, boolean>();
    columns.set(column, nullable === 'YES');
    catalogue.set(table, columns);
  }

  const tables: AuditResult['tables'] = [];
  for (const name of catalogue.keys()) {
    const counted = await db.query<{ n: number }>(
      `select count(*)::int as n from ${identifier(name)}`,
    );
    tables.push({ name, rows: counted.rows[0].n });
  }

  const findings = new Map<string, string>();
  const flag = (column: string, problem: string): void => {
    if (!findings.has(column)) findings.set(column, problem);
  };

  for (const [table, columns] of catalogue) {
    const classed = Object.hasOwn(SCHEMA_POLICY, table) ? SCHEMA_POLICY[table].columns : {};
    for (const column of columns.keys()) {
      if (!Object.hasOwn(classed, column)) flag(`${table}.${column}`, 'has no class');
    }
  }

  for (const [table, { columns, expiry }] of Object.entries(SCHEMA_POLICY)) {
    const actual = catalogue.get(table);
    for (const column of Object.keys(columns)) {
      if (!actual?.has(column)) flag(`${table}.${column}`, 'is in the policy but not in the database');
    }
    if (expiry === undefined) continue;
    const nullable = actual?.get(expiry);
    if (nullable === undefined) flag(`${table}.${expiry}`, 'is the expiry column but is missing');
    else if (nullable) flag(`${table}.${expiry}`, 'is the expiry column but allows NULL');
  }

  const nodes = catalogue.get('nodes');
  const keyFindings =
    nodes?.has('id') && nodes.has('type') && nodes.has('fields')
      ? await undeclaredNodeKeys(db, registry)
      : [];

  return {
    tables,
    findings: [...[...findings].map(([column, problem]) => ({ column, problem })), ...keyFindings],
  };
}
