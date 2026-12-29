import type { parseVocabulary } from '@ventanilla/graph-schema';
import type { Db } from './db.ts';
import { SCHEMA_POLICY } from './schema-policy.ts';

export interface AuditResult {
  tables: { name: string; rows: number }[];
  // One finding per offending column; `column` is `<table>.<column>`.
  findings: { column: string; problem: string }[];
}

interface CatalogueRow {
  table: string;
  column: string;
  nullable: string;
}

// The name is data taken from the catalogue: quoted as an identifier, never spliced as SQL.
const identifier = (name: string): string => `"${name.replaceAll('"', '""')}"`;

export async function auditDatabase(
  db: Db,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- read by the nodes.fields check, not written yet
  registry: Extract<ReturnType<typeof parseVocabulary>, { ok: true }>['registry'],
): Promise<AuditResult> {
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

  return {
    tables,
    findings: [...findings].map(([column, problem]) => ({ column, problem })),
  };
}
