import type { ClockPort } from '../../ports/clock.ts';
import type { SourceReaderPort } from '../../ports/source-reader.ts';
import { createBoeReader } from './boe.ts';
import type { createFetcher } from './fetch-source.ts';
import { createHtmlReader } from './html.ts';

// Picks the reader by the locator's scheme; `proceed` gates every page request of the read.
export function createSourceReader(deps: {
  fetchSource: ReturnType<typeof createFetcher>;
  clock: ClockPort;
}): { openReader: (proceed: () => Promise<boolean>) => SourceReaderPort } {
  return {
    openReader(proceed) {
      const fetchSource = (url: string, accept?: string) =>
        deps.fetchSource(url, accept, proceed);
      const boe = createBoeReader({ fetchSource, clock: deps.clock });
      const html = createHtmlReader({ fetchSource: (url) => fetchSource(url) });
      return {
        read: (pointer) =>
          pointer.locator.startsWith('boe:') ? boe.read(pointer) : html.read(pointer),
      };
    },
  };
}
