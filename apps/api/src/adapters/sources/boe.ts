import { load } from 'cheerio';
import type { ClockPort } from '../../ports/clock.ts';
import type { SourceReaderPort } from '../../ports/source-reader.ts';
import type { createFetcher } from './fetch-source.ts';
import { contentHash, toText } from './text.ts';

const API = 'https://www.boe.es/datosabiertos/api/legislacion-consolidada/id';
const PAGE = 'https://www.boe.es/buscar/act.php';
const BLOCKS = 'p, tr, h1, h2, h3, h4, h5, h6';

// Madrid calendar day as YYYYMMDD, the form of fecha_vigencia.
const madridDay = (at: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(at).replaceAll('-', '');

export function createBoeReader(deps: {
  fetchSource: ReturnType<typeof createFetcher>;
  clock: ClockPort;
}): SourceReaderPort {
  return {
    async read({ url, locator }) {
      const law = new URL(url).searchParams.get('id');
      const anchor = locator.slice('boe:'.length);
      const fetched = await deps.fetchSource(`${API}/${law}/texto/bloque/${anchor}`, 'application/xml');
      if (!fetched.ok) return fetched;

      const $ = load(new TextDecoder().decode(fetched.body), { xml: true });
      const today = madridDay(deps.clock.now());
      const versions = $('response > data > bloque > version').toArray();
      const dated = (el: (typeof versions)[number]) => $(el).attr('fecha_vigencia') ?? '';
      const inForce = versions.filter((el) => dated(el) <= today);
      if (inForce.length === 0) {
        return { ok: false, code: 'unavailable', url, detail: 'no version in force' };
      }
      // Ties keep the later element (>=), so the last one in the document wins.
      const version = $(inForce.reduce((best, el) => (dated(el) >= dated(best) ? el : best)));
      version.children('blockquote').remove();
      version.find('p[class^="nota_pie"]').remove();
      const lines = version
        .find(BLOCKS)
        .filter((_, el) => $(el).parents(BLOCKS).length === 0)
        .map((_, el) =>
          $(el).is('tr')
            ? $(el).children().map((_, cell) => $(cell).text()).get().join(' ')
            : $(el).text(),
        )
        .get();
      const text = toText(lines);

      return {
        ok: true,
        trust: 'untrusted',
        text,
        url: `${PAGE}?id=${law}#${anchor}`,
        fetched_at: fetched.fetched_at,
        from_cache: false,
        content_hash: contentHash(text),
      };
    },
  };
}
