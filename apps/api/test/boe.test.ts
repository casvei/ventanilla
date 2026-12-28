import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, test, vi } from 'vitest';
import { createBoeReader } from '../src/adapters/sources/boe.ts';
import type { Fetched } from '../src/adapters/sources/fetch-source.ts';
import type { ClockPort, SourceError, SourceText } from '../src/index.ts';

// No socket and no real time: a fixed clock and a fetcher that records what it is asked.
const NOW = '2026-09-15T12:00:00.000Z';
const FETCHED_AT = '2026-09-15T12:00:01.000Z';
const API = 'https://www.boe.es/datosabiertos/api/legislacion-consolidada/id';
const PAGE = 'https://www.boe.es/buscar/act.php';

type Answer = string | (SourceError & { status?: number });

function setup(answer: Answer, now = NOW) {
  const sent: [string, string | undefined][] = [];
  const fetchSource = async (url: string, accept?: string): Promise<Fetched | SourceError> => {
    sent.push([url, accept]);
    if (typeof answer !== 'string') return { ...answer, url };
    return {
      ok: true,
      url,
      contentType: 'application/xml',
      body: new TextEncoder().encode(answer),
      fetched_at: FETCHED_AT,
    };
  };
  const clock: ClockPort = { now: () => new Date(now), sleep: async () => {} };
  return { sent, reader: createBoeReader({ fetchSource, clock }) };
}

const pointer = (law: string, anchor: string) => ({
  url: `${PAGE}?id=${law}`,
  locator: `boe:${anchor}`,
});

const read = (answer: Answer, now = NOW) =>
  setup(answer, now).reader.read(pointer('BOE-A-2000-1', 'a1'));

function textOf(result: SourceText | SourceError): SourceText {
  if (!result.ok) throw new Error(`the read failed: ${result.code}: ${result.detail}`);
  return result;
}

function errorOf(result: SourceText | SourceError): SourceError {
  if (result.ok) throw new Error('the read did not fail');
  return result;
}

const lines = (result: SourceText | SourceError) => textOf(result).text.split('\n');

const document = (inner: string) =>
  `<?xml version="1.0" encoding="utf-8"?>
<response><status><code>200</code><text>ok</text></status><data>${inner}</data></response>`;
const block = (...versions: string[]) => document(`<bloque id="a1">${versions.join('\n')}</bloque>`);
const version = (date: string, inner: string) =>
  `<version id_norma="BOE-A-2000-1" fecha_vigencia="${date}">${inner}</version>`;
const worded = (date: string, words: string) =>
  version(date, `<p class="parrafo">${words}</p>`);

const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/boe/${name}.xml`, import.meta.url), 'utf8');

const A32 = fixture('BOE-A-1996-4447_a32');
const A307 = fixture('BOE-A-2015-11724_a307');

describe('AC-1: the request', () => {
  test('AC-1: the block of the law in the url is asked for as XML', async () => {
    const { reader, sent } = setup(A32);
    textOf(await reader.read(pointer('BOE-A-1996-4447', 'a32')));
    expect(sent).toEqual([[`${API}/BOE-A-1996-4447/texto/bloque/a32`, 'application/xml']]);
  });

  test.for(['a1-3', 'a_1', 'ANXIV'])('AC-1: the anchor %s is accepted', async (anchor) => {
    const { reader, sent } = setup(block(worded('20000101', 'Texto.')));
    textOf(await reader.read(pointer('BOE-A-2000-1', anchor)));
    expect(sent.map(([url]) => url)).toEqual([`${API}/BOE-A-2000-1/texto/bloque/${anchor}`]);
  });

  test.for([
    PAGE,
    `${PAGE}?id=`,
    `${PAGE}?ref=BOE-A-2000-1`,
    'not a url',
  ])('AC-1: the url %s has no law id: nothing is requested', async (url) => {
    const { reader, sent } = setup(A32);
    const result = errorOf(await reader.read({ url, locator: 'boe:a32' }));
    expect(result.code).toBe('zone_not_found');
    expect(sent).toEqual([]);
  });

  test.for(['', 'a 1', 'a.1', '../a1', 'a1/a2', 'a1?x=1', 'a1#x', 'a%31', 'a1\n'])(
    'AC-1: the anchor %j is refused: nothing is requested',
    async (anchor) => {
      const { reader, sent } = setup(A32);
      const result = errorOf(await reader.read(pointer('BOE-A-2000-1', anchor)));
      expect(result.code).toBe('zone_not_found');
      expect(sent).toEqual([]);
    },
  );

  test('AC-1: no node type appears in the adapter', () => {
    const code = readFileSync(new URL('../src/adapters/sources/boe.ts', import.meta.url), 'utf8');
    const vocabulary = readFileSync(new URL('../../../graph/vocabulary.yaml', import.meta.url), 'utf8');
    const section = vocabulary.split('\nnode_types:')[1]!.split(/\n(?=\S)/)[0]!;
    const types = [...section.matchAll(/^ {2}- name: (\w+)/gm)].map((match) => match[1]!);
    expect(types).toContain('Article');
    expect(types.filter((type) => new RegExp(`['"\`]${type}['"\`]`).test(code))).toEqual([]);
  });
});

describe('AC-2: the version in force', () => {
  test.for([
    ['2026-07-31T12:00:00.000Z', 'tres'],
    ['2026-07-31T21:30:00.000Z', 'tres'],
    ['2026-07-31T22:30:00.000Z', 'seis'],
    ['2026-08-01T12:00:00.000Z', 'seis'],
  ] as const)('AC-2: article 32 read at %s gives %s natural days', async ([now, days]) => {
    const { reader } = setup(A32, now);
    const { text } = textOf(await reader.read(pointer('BOE-A-1996-4447', 'a32')));
    const found = [...text.matchAll(/plazo de los (\w+) días naturales siguientes/g)];
    expect(found.map((match) => match[1])).toEqual([days]);
  });

  test('AC-2: the latest date wins, whatever the order of the document', async () => {
    const xml = block(
      worded('20260915', 'Hoy.'),
      worded('20300101', 'Futura.'),
      worded('20100101', 'Antigua.'),
    );
    expect(textOf(await read(xml)).text).toBe('Hoy.');
  });

  test('AC-2: between equal dates, the last in the document wins', async () => {
    const xml = block(worded('20200101', 'Primera.'), worded('20200101', 'Segunda.'));
    expect(textOf(await read(xml)).text).toBe('Segunda.');
  });

  // Madrid is UTC+1 in winter.
  test.for([
    ['2026-12-31T22:30:00.000Z', 'Vieja.'],
    ['2026-12-31T23:30:00.000Z', 'Nueva.'],
  ] as const)('AC-2: at %s the winter date of Madrid is used', async ([now, expected]) => {
    const xml = block(worded('20200101', 'Vieja.'), worded('20270101', 'Nueva.'));
    expect(textOf(await read(xml, now)).text).toBe(expected);
  });
});

describe('AC-3: the text of a version', () => {
  test('AC-3: editorial notes are left out whole', async () => {
    const xml = block(
      version(
        '20200101',
        `<p class="articulo">Artículo 1.</p>
<p class="parrafo">Uno.</p>
<blockquote class="soloTexto">
  <p class="parrafo">Redacción anterior.</p>
  <table><tr><td>Vieja tabla.</td></tr></table>
  <blockquote><p>Más vieja.</p></blockquote>
  Texto suelto.
</blockquote>
<p class="nota_pie">Se modifica.</p>
<p class="nota_pie_2">Se añade.</p>
<p class="parrafo_2">Dos.</p>
<blockquote><p class="parrafo">Otra nota.</p></blockquote>`,
      ),
    );
    expect(lines(await read(xml))).toEqual(['Artículo 1.', 'Uno.', 'Dos.']);
  });

  test('AC-3: each paragraph is one line, headings and classless paragraphs included', async () => {
    const xml = block(
      version(
        '20200101',
        `<h4>Capítulo I</h4>
<p>Sin   clase,
  en <a class="refPost">dos</a> líneas.</p><p class="parrafo">Pegado.</p>
<p class="parrafo"> </p>`,
      ),
    );
    expect(lines(await read(xml))).toEqual(['Capítulo I', 'Sin clase, en dos líneas.', 'Pegado.']);
  });

  test('AC-3: a table gives one line per row', async () => {
    const xml = block(
      version(
        '20200101',
        `<p class="parrafo">Antes.</p>
<table class="tabla">
  <thead><tr><th>Concepto</th> <th>Importe</th></tr></thead>
  <tbody>
    <tr><td><p class="cuerpo_tabla_izq">Alta</p></td> <td><p class="cuerpo_tabla_der">10</p></td></tr>
    <tr><td>Baja</td> <td>20</td></tr>
  </tbody>
</table>
<p class="parrafo">Después.</p>`,
      ),
    );
    expect(lines(await read(xml))).toEqual([
      'Antes.',
      expect.stringMatching(/^Concepto.*Importe$/),
      expect.stringMatching(/^Alta.*10$/),
      expect.stringMatching(/^Baja.*20$/),
      'Después.',
    ]);
  });

  test('AC-3: recorded article 307 carries no former wording nor warning', async () => {
    const { reader } = setup(A307);
    const found = lines(await reader.read(pointer('BOE-A-2015-11724', 'a307')));
    expect(found.filter((line) => /Redacción anterior|Téngase en cuenta/.test(line))).toEqual([]);
    expect(found).toHaveLength(2);
  });
});

describe('AC-4: a successful read', () => {
  test('AC-4: the result names the page of the article', async () => {
    const { reader } = setup(A32);
    const result = textOf(
      await reader.read({
        url: `${PAGE}?id=BOE-A-1996-4447&p=20260730&tn=1#a1`,
        locator: 'boe:a32',
      }),
    );
    expect(result).toEqual({
      ok: true,
      trust: 'untrusted',
      text: result.text,
      url: `${PAGE}?id=BOE-A-1996-4447#a32`,
      fetched_at: FETCHED_AT,
      from_cache: false,
      content_hash: `v1:${createHash('sha256').update(result.text, 'utf8').digest('hex')}`,
    });
  });
});

describe('AC-5: errors', () => {
  const page = `${PAGE}?id=BOE-A-2000-1#a1`;
  const failure = (code: SourceError['code'], detail: string, status?: number) => ({
    ok: false as const,
    code,
    url: '',
    detail,
    status,
  });

  test('AC-5: a 404 says that the law or the block does not exist', async () => {
    const result = errorOf(await read(failure('unavailable', 'the server answered 404', 404)));
    expect(result).toMatchObject({ code: 'zone_not_found', url: page });
    expect(result.detail).toMatch(/law/i);
    expect(result.detail).toMatch(/block/i);
    expect(result.detail).toMatch(/exist/i);
  });

  test('AC-5: a block with only future versions gives the first date', async () => {
    const xml = block(worded('20300101', 'Después.'), worded('20280315', 'Antes.'));
    const result = errorOf(await read(xml));
    const missing = errorOf(await read(failure('unavailable', 'the server answered 404', 404)));
    expect(result).toMatchObject({ code: 'zone_not_found', url: page });
    expect(result.detail).toMatch(/2028-?03-?15/);
    expect(result.detail).not.toBe(missing.detail);
  });

  test.for([
    ['an empty body', ''],
    ['not XML', 'Service unavailable'],
    ['a JSON body', '{"status":{"code":"200"}}'],
    ['no bloque', document('')],
    ['no version', block()],
    ['a date of seven digits', block(worded('2020010', 'Texto.'))],
    ['a date with hyphens', block(worded('2020-01-01', 'Texto.'))],
    ['a date of nine digits', block(worded('202001011', 'Texto.'))],
    ['no date', block('<version><p class="parrafo">Texto.</p></version>')],
    ['an empty version', block(version('20200101', ''))],
    [
      'a version with notes only',
      block(version('20200101', '<blockquote><p>Nota.</p></blockquote><p class="nota_pie">N.</p>')),
    ],
  ] as const)('AC-5: %s is unavailable', async ([, body]) => {
    const result = errorOf(await read(body));
    expect(result).toMatchObject({ code: 'unavailable', url: page });
  });

  test.for([
    ['unavailable', 'the server answered 500', 500],
    ['timeout', 'no answer within 10000 ms', undefined],
    ['blocked_by_robots', 'disallowed by robots.txt', undefined],
    ['too_large', 'over 10 bytes', undefined],
  ] as const)('AC-5: %s from the fetcher passes through', async ([code, detail, status]) => {
    const result = errorOf(await read(failure(code, detail, status)));
    expect(result).toMatchObject({ ok: false, code, detail, url: page });
  });
});

describe('AC-6: recorded responses', () => {
  test.for([
    [
      'BOE-A-1996-4447',
      'a32',
      'Artículo 32. Forma, lugar y plazo de las solicitudes de altas, bajas y variaciones de datos.',
      'éstos podrán exigir copia sellada en los términos regulados en los artículos 35.c) y 70.3 de la Ley 30/1992, de 26 de noviembre.',
    ],
    [
      'BOE-A-2015-11724',
      'a307',
      'Artículo 307. Afiliación, altas, bajas y variaciones de datos.',
      'en los términos, plazos y condiciones establecidos en esta ley y en sus disposiciones de aplicación y desarrollo.',
    ],
    [
      'BOE-A-2004-4214',
      'a99',
      'Artículo 99. Justificación del pago del impuesto.',
      'La inexistencia de anotaciones por impago en el Registro de Vehículos implicará, a los únicos efectos de realización del trámite, la acreditación anteriormente señalada.',
    ],
    [
      'BOE-A-1995-15071',
      'a102',
      'Artículo 102. Plazo de presentación.',
      'La suspensión de la autoliquidación en los casos previstos en los números anteriores interrumpirá el plazo de prescripción de la acción de la Administración para liquidar el impuesto.',
    ],
    [
      'BOE-A-1993-25359',
      'a8',
      'Artículo 8.',
      'h) En la concesión administrativa, el concesionario; en los actos y contratos administrativos equiparados a la concesión, el beneficiario.',
    ],
    [
      'BOE-A-1999-1826',
      'anxiv',
      'ANEXO XIV',
      'escrito del arrendador en el que conste su consentimiento para la cancelación de la inscripción, con su firma reconocida.',
    ],
  ] as const)('AC-6: %s %s starts and ends as expected', async ([law, anchor, first, last]) => {
    const { reader } = setup(fixture(`${law}_${anchor}`));
    const { text } = textOf(await reader.read(pointer(law, anchor)));
    expect(text.slice(0, first.length)).toBe(first);
    expect(text.slice(-last.length)).toBe(last);
  });
});

describe('AC-7: entities', () => {
  test('AC-7: no declared entity is expanded and no file or URL is opened', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'boe-'));
    const secret = join(dir, 'secret.txt');
    writeFileSync(secret, 'FILE-SECRET');
    const fetched = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network'));
    try {
      const xml = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE response [
  <!ENTITY inner "INNER-EXPANDED">
  <!ENTITY twice "&inner;&inner;">
  <!ENTITY file SYSTEM "${pathToFileURL(secret).href}">
  <!ENTITY web SYSTEM "https://evil.example/x">
]>
<response><data><bloque id="a1">${worded('20200101', 'Antes &inner; &twice; &file; &web; después.')}</bloque></data></response>`;
      const { reader, sent } = setup(xml);
      const result = JSON.stringify(await reader.read(pointer('BOE-A-2000-1', 'a1')));
      expect(result).not.toContain('INNER-EXPANDED');
      expect(result).not.toContain('FILE-SECRET');
      expect(sent).toHaveLength(1);
      expect(fetched).not.toHaveBeenCalled();
    } finally {
      fetched.mockRestore();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
