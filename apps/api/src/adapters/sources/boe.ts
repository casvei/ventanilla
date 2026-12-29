import { load } from 'cheerio';
import type { ClockPort } from '../../ports/clock.ts';
import type { SourceError, SourceReaderPort } from '../../ports/source-reader.ts';
import type { createFetcher } from './fetch-source.ts';
import { contentHash, toText } from './text.ts';

const API = 'https://www.boe.es/datosabiertos/api/legislacion-consolidada/id';
const PAGE = 'https://www.boe.es/buscar/act.php';
const BLOCKS = 'p, tr, h1, h2, h3, h4, h5, h6';
// Law ids and anchors come from the untrusted pointer; this charset cannot alter the request path.
const SAFE = /^[\w-]+$/;

// Madrid calendar day as YYYYMMDD, the form of fecha_vigencia.
const madridDay = (at: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(at).replaceAll('-', '');

// The law id named by a page url, or undefined when it names none or it is unsafe.
function lawOf(url: string): string | undefined {
  try {
    const id = new URL(url).searchParams.get('id') ?? '';
    return SAFE.test(id) ? id : undefined;
  } catch {
    return undefined;
  }
}

export function createBoeReader(deps: {
  fetchSource: ReturnType<typeof createFetcher>;
  clock: ClockPort;
}): SourceReaderPort {
  return {
    async read({ url, locator }) {
      const law = lawOf(url);
      const anchor = locator.startsWith('boe:') ? locator.slice('boe:'.length) : undefined;
      // Errors name the article's page; without a law, the pointer's own url.
      const page =
        law && anchor !== undefined ? `${PAGE}?id=${law}#${encodeURIComponent(anchor)}` : url;
      const fail = (code: SourceError['code'], detail: string): SourceError => ({
        ok: false,
        code,
        url: page,
        detail,
      });
      if (!law || anchor === undefined || !SAFE.test(anchor)) {
        return fail('zone_not_found', 'the pointer names no law and no block');
      }

      const fetched = await deps.fetchSource(
        `${API}/${law}/texto/bloque/${anchor}`,
        'application/xml',
      );
      if (!fetched.ok) {
        return fetched.status === 404
          ? fail('zone_not_found', 'the law or the block does not exist')
          : { ...fetched, url: page };
      }

      const $ = load(new TextDecoder().decode(fetched.body), { xml: true });
      const today = madridDay(deps.clock.now());
      const versions = $('response > data > bloque > version').toArray();
      const dated = (el: (typeof versions)[number]) => $(el).attr('fecha_vigencia') ?? '';
      const days = versions.map(dated);
      if (days.length === 0 || days.some((day) => !/^\d{8}$/.test(day))) {
        return fail('unavailable', 'the block is not in the documented shape');
      }
      const inForce = versions.filter((el) => dated(el) <= today);
      if (inForce.length === 0) {
        const first = days.reduce((min, day) => (day < min ? day : min));
        return fail(
          'zone_not_found',
          `the first version comes into force on ${first.replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3')}`,
        );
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
            ? $(el)
                .children()
                .map((_, cell) => $(cell).find('p').after(' ').end().text())
                .get()
                .join(' ')
            : $(el).text(),
        )
        .get();
      const text = toText(lines);
      if (text === '') return fail('unavailable', 'the version has no text');

      return {
        ok: true,
        trust: 'untrusted',
        text,
        url: page,
        fetched_at: fetched.fetched_at,
        from_cache: false,
        content_hash: contentHash(text),
      };
    },
  };
}
