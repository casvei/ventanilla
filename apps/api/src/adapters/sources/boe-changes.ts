// The BOE open data API as the BOE watch reads it. Only identifiers, flags and dates are taken:
// never a title or free text. An answer without the expected element is unreadable, not empty.
import { load, type CheerioAPI } from 'cheerio';
import type { BoeChangesPort, BoeSummary } from '../../ports/boe-changes.ts';
import type { createFetcher } from './fetch-source.ts';

const API = 'https://www.boe.es/datosabiertos/api';
const NORM = /^BOE-[A-Z]-\d{4}-\d+$/;

// The document, or undefined when it is cut short or is not an answer of the API.
function documentOf(xml: string): CheerioAPI | undefined {
  // The parser accepts anything, so a truncated file is told by its missing end.
  return /<\/response>\s*$/.test(xml) ? load(xml, { xml: true }) : undefined;
}

// The text of every element that matches, when it is a BOE identifier.
const norms = ($: CheerioAPI, selector: string): string[] =>
  $(selector)
    .toArray()
    .map((element) => $(element).text().trim())
    .filter((id) => NORM.test(id));

const summaryOf = ($: CheerioAPI): BoeSummary | undefined => {
  const day = $('response > data > sumario > metadatos > fecha_publicacion').text().trim();
  return /^\d{8}$/.test(day)
    ? { day, ids: norms($, 'response > data > sumario item > identificador') }
    : undefined;
};

export function parseSummary(xml: string): BoeSummary | undefined {
  const $ = documentOf(xml);
  return $ && summaryOf($);
}

export function createBoeChanges(deps: {
  fetchSource: ReturnType<typeof createFetcher>;
}): BoeChangesPort {
  const get = async <T>(path: string, read: ($: CheerioAPI) => T | undefined) => {
    const fetched = await deps.fetchSource(`${API}/${path}`, 'application/xml');
    if (!fetched.ok) {
      const detail = `${fetched.code}: ${fetched.detail}`;
      return { ok: false as const, missing: fetched.status === 404, detail };
    }
    const $ = documentOf(new TextDecoder().decode(fetched.body));
    const value = $ && read($);
    return value === undefined
      ? { ok: false as const, missing: false, detail: 'not in the documented shape' }
      : { ok: true as const, value };
  };
  const law = (id: string) => `legislacion-consolidada/id/${id}`;

  return {
    summary: (day) => get(`boe/sumario/${day}`, summaryOf),

    laterReferences: (id) =>
      get(`${law(id)}/analisis`, ($) =>
        $('response > data > analisis').length === 0
          ? undefined
          : norms($, 'response > data > analisis posteriores > posterior > id_norma'),
      ),

    lawState: (id) =>
      get(`${law(id)}/metadatos`, ($) => {
        const metadata = $('response > data > metadatos');
        if (metadata.length === 0) return undefined;
        const field = (name: string) => metadata.children(name).text().trim();
        return {
          repealed: field('estatus_derogacion') === 'S',
          annulled: field('estatus_anulacion') === 'S',
          repealed_on: field('fecha_derogacion') || undefined,
        };
      }),

    versions: (id, anchor) =>
      get(`${law(id)}/texto/bloque/${anchor}`, ($) => {
        const versions = $('response > data > bloque > version').toArray();
        return versions.length === 0
          ? undefined
          : versions.map((version) => ({
              norm: $(version).attr('id_norma') ?? '',
              in_force: $(version).attr('fecha_vigencia'),
            }));
      }),
  };
}
