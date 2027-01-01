// Delivers a summary to standard output and, with a directory, to two files of it. The directory
// must be outside the clone this code runs from: a report is never committed.
import { realpathSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { summaryText } from '../../app/summary-text.ts';
import { reportDay, runId, type NotifierPort } from '../../ports/notifier.ts';

const CLONE = realpathSync(fileURLToPath(new URL('../../../../../', import.meta.url)));

// The path with the links of its nearest existing parent followed.
function realPath(path: string): string {
  try {
    return realpathSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return join(realPath(dirname(path)), basename(path));
  }
}

function outsideClone(dir: string): string {
  const real = realPath(resolve(dir));
  const inside = relative(CLONE, real);
  if (inside !== '..' && !inside.startsWith(`..${sep}`) && !isAbsolute(inside)) {
    throw new Error('WATCH_REPORT_DIR must be a directory outside the repository clone');
  }
  return real;
}

export function createNotifier(options: {
  reportDir?: string;
  write: (text: string) => void | Promise<void>;
}): NotifierPort {
  const { write } = options;
  const dir = options.reportDir ? outsideClone(options.reportDir) : undefined;
  return {
    async notify(summary) {
      const text = `${summaryText(summary)}\n`;
      if (dir) {
        const { job, started_at } = summary.run;
        const name = join(dir, `${reportDay(started_at)}-${job}-${runId(started_at)}`);
        await mkdir(dir, { recursive: true });
        await writeFile(`${name}.json`, `${JSON.stringify(summary, null, 2)}\n`);
        await writeFile(`${name}.md`, text);
      }
      await write(text);
    },
  };
}
