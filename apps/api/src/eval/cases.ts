import { readdir, readFile } from 'node:fs/promises';
import { Ajv2020, type ErrorObject } from 'ajv/dist/2020.js';
import { parse } from 'yaml';

const CONTRACT = new URL('../../../../docs/tools/case-1.0.0.json', import.meta.url);

// Loads every `*.yaml` case file of `dir`. Each file is a YAML sequence of `case` entries that must fit
// `$defs/case` of the 1.0.0 contract. All problems are collected and reported in one error.
export async function loadCases(dir: string): Promise<Record<string, unknown>[]> {
  const schema = JSON.parse(await readFile(CONTRACT, 'utf8'));
  const ajv = new Ajv2020({ strict: true, allErrors: true });
  ajv.addSchema(schema, 'contract');
  const validate = ajv.getSchema('contract#/$defs/case');
  if (!validate) throw new Error('docs/tools/case-1.0.0.json has no $defs/case');

  const files = (await readdir(dir)).filter((name) => name.endsWith('.yaml')).sort();
  const problems: string[] = [];
  const seen = new Map<string, string>();
  const cases: Record<string, unknown>[] = [];

  for (const file of files) {
    let parsed: unknown;
    try {
      parsed = parse(await readFile(`${dir}/${file}`, 'utf8'));
    } catch (error) {
      problems.push(`${file}: invalid YAML: ${(error as Error).message}`);
      continue;
    }
    if (!Array.isArray(parsed)) {
      problems.push(`${file}: not a sequence of cases`);
      continue;
    }

    parsed.forEach((entry: unknown, index: number) => {
      const id = typeof (entry as { id?: unknown })?.id === 'string' ? (entry as { id: string }).id : undefined;
      const label = `${file}, case ${id ?? `#${index + 1}`}`;
      if (!validate(entry)) {
        for (const error of validate.errors ?? []) problems.push(`${label}: ${causeOf(error)}`);
        return;
      }
      const record = entry as Record<string, unknown>;
      const first = seen.get(record.id as string);
      if (first !== undefined) {
        problems.push(`${label}: repeated id "${record.id}" (also in ${first})`);
        return;
      }
      seen.set(record.id as string, file);
      cases.push(record);
    });
  }

  if (problems.length > 0) throw new Error(`invalid evaluation cases in ${dir}:\n${problems.join('\n')}`);
  return cases;
}

function causeOf(error: ErrorObject): string {
  const params = error.params as { missingProperty?: string; additionalProperty?: string };
  if (error.keyword === 'required') return `missing field "${params.missingProperty}"`;
  if (error.keyword === 'additionalProperties') return `unknown field "${params.additionalProperty}"`;
  return `${error.instancePath || 'entry'} ${error.message}`;
}
