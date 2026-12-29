// The curated list of what the watch cannot check by itself.
import { readFile } from 'node:fs/promises';
import { parse } from 'yaml';

export async function readManualChecks(path: string): Promise<{ node: string; reason: string }[]> {
  const entries: unknown = parse(await readFile(path, 'utf8'));
  const filled = (value: unknown): value is string =>
    typeof value === 'string' && value.trim() !== '';
  if (!Array.isArray(entries)) throw new Error(`${path}: not a list of manual checks`);
  return entries.map((entry: { node?: unknown; reason?: unknown } | null, index) => {
    const { node, reason } = entry ?? {};
    if (!filled(node) || !filled(reason)) {
      throw new Error(`${path}: entry ${index + 1} needs a node and a reason`);
    }
    return { node, reason };
  });
}
