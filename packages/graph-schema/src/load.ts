import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { validate, type ValidateResult } from './validate.ts';

const VOCABULARY = 'vocabulary.yaml';

// Code unit order, so the file order does not depend on the locale or the listing order.
const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

// Every yaml and yml file below `dir` except the vocabulary, as paths relative to `dir` with `/` separators.
export async function listFiles(dir: string, prefix = ''): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry): Promise<string[]> => {
      const path = `${prefix}${entry.name}`;
      if (entry.isDirectory()) return listFiles(join(dir, entry.name), `${path}/`);
      return entry.isFile() && /\.ya?ml$/.test(entry.name) && path !== VOCABULARY ? [path] : [];
    }),
  );
  return nested.flat();
}

// Reads the graph directory and validates it as one graph.
export async function loadGraph(dir: string): Promise<ValidateResult> {
  let vocabulary: string;
  try {
    vocabulary = await readFile(join(dir, VOCABULARY), 'utf8');
  } catch (error) {
    if ((error as { code?: string }).code !== 'ENOENT') throw error;
    return {
      ok: false,
      errors: [
        {
          file: VOCABULARY,
          line: 1,
          path: '',
          code: 'missing_vocabulary',
          message: `${VOCABULARY} is missing from the graph directory`,
        },
      ],
    };
  }
  const paths = (await listFiles(dir)).sort(compare);
  const files = await Promise.all(
    paths.map(async (file) => ({ file, text: await readFile(join(dir, file), 'utf8') })),
  );
  return validate({ vocabulary, files });
}
