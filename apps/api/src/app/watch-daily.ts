// The daily run: waits for the time of the day, runs the jobs in order and prints what each one
// wrote, until the signal is aborted.
import type { ClockPort } from '../ports/clock.ts';

interface Output {
  stdout: string;
  stderr: string;
}

export interface DailyJob {
  name: string;
  run(): Promise<Output & { exitCode: number }>;
}

export interface WatchDaily {
  jobs: DailyJob[];
  clock: ClockPort;
  // `HH:MM`, GMT.
  at: string;
  print(output: Output): void;
  signal: AbortSignal;
}

const DAY_MS = 86_400_000;

// The first `at` strictly after `after`.
function nextAt(after: number, at: string): number {
  const sameDay = Date.parse(`${new Date(after).toISOString().slice(0, 10)}T${at}:00Z`);
  return sameDay > after ? sameDay : sameDay + DAY_MS;
}

export async function watchDaily({ jobs, clock, at, print, signal }: WatchDaily): Promise<void> {
  // A job in progress is not waited for: it is left behind when the signal comes.
  const stopped = new Promise<undefined>((resolve) => {
    signal.addEventListener('abort', () => resolve(undefined), { once: true });
  });
  // The time of the last run: a clock set back does not repeat it.
  let done = 0;
  const following = () => nextAt(Math.max(clock.now().getTime(), done), at);

  while (!signal.aborted) {
    const next = following();
    print({ stdout: `Next run: ${new Date(next).toISOString()}\n`, stderr: '' });
    // A timer that fires early sleeps again.
    while (!signal.aborted && clock.now().getTime() < next) {
      await clock.sleep(next - clock.now().getTime(), signal).catch((error: unknown) => {
        if (!signal.aborted) throw error;
      });
    }
    done = next;
    for (const job of jobs) {
      if (signal.aborted) return;
      const result = await Promise.race([job.run(), stopped]);
      if (!result) return;
      const { exitCode, stdout, stderr } = result;
      const failure =
        exitCode === 0 ? '' : `${job.name} failed, it will run again at ${new Date(following()).toISOString()}\n`;
      print({ stdout, stderr: `${stderr}${failure}` });
    }
  }
}
