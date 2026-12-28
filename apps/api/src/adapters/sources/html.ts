import { type CheerioAPI, loadBuffer } from 'cheerio';
import type { SourceError, SourcePointer, SourceReaderPort, SourceText } from '../../ports/source-reader.ts';
import type { Fetched } from './fetch-source.ts';
import { contentHash, toText } from './text.ts';

const REMOVED = 'script, style, noscript, template, nav, header, footer, form, [hidden]';
const HEADINGS = [1, 2, 3, 4, 5, 6] as const;
// Elements that start and end a line. Cells are not here: they are split by a space.
const BLOCK =
  'address, article, aside, blockquote, caption, dd, details, dialog, div, dl, dt, fieldset, ' +
  'figcaption, figure, hr, li, main, ol, p, pre, section, summary, table, tbody, tfoot, thead, tr, ul';
const MIME_TYPES = ['text/html', 'application/xhtml+xml'];

type Node = ReturnType<ReturnType<CheerioAPI['root']>['contents']>[number];

// A line of text, tagged with the level of the heading it belongs to, if any.
interface Line {
  text: string;
  heading?: number;
}

// Lines of a node in document order. Blocks and br start a new line; cells end with a space.
function linesOf($: CheerioAPI, start: Node): Line[] {
  const lines: Line[] = [];
  let current = '';
  let heading: number | undefined;
  const flush = () => {
    lines.push({ text: current, heading });
    current = '';
  };
  // A heading is one line: what would break it inside is a space.
  const breakLine = () => {
    if (heading === undefined) flush();
    else current += ' ';
  };
  const visit = (node: Node): void => {
    const $node = $(node);
    if ($node.is('br')) return breakLine();
    const level = HEADINGS.find((n) => $node.is(`h${n}`));
    const block = level !== undefined || $node.is(BLOCK);
    if (block) breakLine();
    const outer = heading;
    if (level !== undefined) heading = level;
    const children = $node.contents();
    if (children.length === 0) {
      current += $node.text();
    } else {
      for (const child of children.toArray()) visit(child);
    }
    if (level !== undefined && outer === undefined) flush();
    heading = outer;
    if (block) breakLine();
    if ($node.is('td, th')) current += ' ';
  };
  visit(start);
  flush();
  return lines;
}

// The first main element; else the first role=main; else the only article; else body.
function mainOf($: CheerioAPI) {
  const main = $('main').first();
  if (main.length > 0) return main;
  const role = $('[role=main]').first();
  if (role.length > 0) return role;
  const articles = $('article');
  if (articles.length === 1) return articles;
  return $('body');
}

type Locator =
  | { kind: 'page' }
  | { kind: 'css'; selector: string }
  | { kind: 'heading'; text: string };

function parseLocator(locator: string): Locator | undefined {
  if (locator === 'page') return { kind: 'page' };
  if (locator.startsWith('css:')) return { kind: 'css', selector: locator.slice('css:'.length) };
  if (locator.startsWith('heading:')) {
    return { kind: 'heading', text: toText([locator.slice('heading:'.length)]) };
  }
  return undefined;
}

function charsetOf(contentType: string): string | undefined {
  return /charset\s*=\s*"?([^";\s]+)/i.exec(contentType)?.[1];
}

export function createHtmlReader(deps: {
  fetchSource: (url: string) => Promise<Fetched | SourceError>;
}): SourceReaderPort {
  return {
    async read(pointer: SourcePointer): Promise<SourceText | SourceError> {
      const { url, locator } = pointer;
      const fail = (code: SourceError['code'], detail: string): SourceError => ({
        ok: false,
        code,
        url,
        detail,
      });
      const parsed = parseLocator(locator);
      if (!parsed) {
        return fail('zone_not_found', 'the locator is not page, css: or heading:');
      }

      const fetched = await deps.fetchSource(url);
      if (!fetched.ok) return fetched;

      const mime = fetched.contentType.split(';', 1)[0]!.trim().toLowerCase();
      if (mime !== '' && !MIME_TYPES.includes(mime)) {
        return fail('unavailable', `the content type ${mime} is not an HTML page`);
      }

      const extract = (): SourceText | SourceError => {
        const $ = loadBuffer(Buffer.from(fetched.body), {
          encoding: {
            transportLayerEncodingLabel: charsetOf(fetched.contentType),
            defaultEncoding: 'utf-8',
          },
        });
        $(REMOVED).remove();

        const done = (zone: string): SourceText | SourceError =>
          zone === ''
            ? fail('zone_not_found', 'the zone has no text')
            : {
                ok: true,
                trust: 'untrusted',
                text: zone,
                url,
                fetched_at: fetched.fetched_at,
                from_cache: false,
                content_hash: contentHash(zone),
              };

        if (parsed.kind === 'page') {
          const main = mainOf($).get(0);
          if (!main) return fail('zone_not_found', 'the page has no main content');
          const zone = toText(linesOf($, main).map((line) => line.text));
          return zone === '' ? fail('zone_not_found', 'the main content has no text') : done(zone);
        }

        if (parsed.kind === 'css') {
          if (parsed.selector.trim() === '') return fail('zone_not_found', 'the selector is empty');
          let match;
          try {
            // find, not $(): that one builds elements out of a selector that is markup.
            match = $.root().find(parsed.selector).first();
          } catch {
            return fail('zone_not_found', 'the selector cannot be parsed');
          }
          const element = match.get(0);
          if (!element) return fail('zone_not_found', 'no element matches the selector');
          const zone = toText(linesOf($, element).map((line) => line.text));
          return zone === '' ? fail('zone_not_found', 'the matched element has no text') : done(zone);
        }

        if (parsed.text === '') return fail('zone_not_found', 'the heading is empty');
        const main = mainOf($).get(0);
        if (!main) return fail('zone_not_found', 'the page has no main content');
        const lines = linesOf($, main);
        const start = lines.findIndex(
          (line) => line.heading !== undefined && toText([line.text]) === parsed.text,
        );
        if (start === -1) return fail('zone_not_found', 'no heading matches the text');
        const level = lines[start]!.heading!;
        const next = lines.findIndex(
          (line, i) => i > start && line.heading !== undefined && line.heading <= level,
        );
        const zone = lines.slice(start, next === -1 ? undefined : next);
        if (toText(zone.slice(1).map((line) => line.text)) === '') {
          return fail('zone_not_found', 'nothing follows the heading');
        }
        return done(toText(zone.map((line) => line.text)));
      };

      try {
        return extract();
      } catch {
        return fail('unavailable', 'the page cannot be parsed');
      }
    },
  };
}
