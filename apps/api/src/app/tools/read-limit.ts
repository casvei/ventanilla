// The time limit of a source read and the places for the reads in progress.
import type { ClockPort } from '../../ports/clock.ts';

const PLACES = 2;

export function createReadLimit(clock: ClockPort, timeoutMs: number) {
  let free = PLACES;
  const queue: (() => void)[] = [];
  const leave = (): void => {
    const next = queue.shift();
    if (next) next();
    else free++;
  };

  // Starts the clock of one call. `run` gives `late` once the limit passes, waiting included. A
  // read that started keeps its place until it ends.
  return function start() {
    const startedAt = clock.now().getTime();
    const abort = new AbortController();
    const late = clock.sleep(timeoutMs, abort.signal).then(
      () => 'late' as const,
      () => 'late' as const,
    );
    return {
      cancel: () => abort.abort(),
      async run<T>(read: () => Promise<T>): Promise<T | 'late'> {
        let grant!: () => void;
        const place = new Promise<'place'>((resolve) => {
          grant = () => resolve('place');
        });
        if (free > 0) {
          free--;
          grant();
        } else queue.push(grant);
        const first = await Promise.race([place, late]);
        if (first === 'late' || clock.now().getTime() - startedAt >= timeoutMs) {
          const waiting = queue.indexOf(grant);
          if (waiting >= 0) queue.splice(waiting, 1);
          else leave();
          return 'late';
        }
        return Promise.race([read().finally(leave), late]);
      },
    };
  };
}
