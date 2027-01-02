// Acceptance tests of #116: the validation of an answer against the evidence of its session.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadGraph, parseVocabulary, type ModelNode } from '@ventanilla/graph-schema';
import type { PathGraph } from '@ventanilla/path';
import { describe, expect, test } from 'vitest';
import type { Evidence } from '../src/app/tools/evidence.ts';
import { createTools, type ToolSession } from '../src/app/tools/index.ts';
import { createMemoryGraph, createMemorySearch } from '../src/index.ts';

interface Claim {
  text: string;
  evidence_id: string;
  quote: string;
}

interface Accepted extends Claim {
  url: string;
  last_verified: string | null;
  notices: string[];
  fallback_url?: string;
}

type Result =
  | { ok: true; answer: { claims: Accepted[] } }
  | { ok: false; reasons: { rule: string; claim?: number }[] };

type Session = Pick<ToolSession, 'evidence'>;

async function validate(session: Session, claims: Claim[]): Promise<Result> {
  const module = (await import('../src/app/validate-answer.ts')) as unknown as {
    validateAnswer(session: Session, claims: Claim[]): Result;
  };
  return module.validateAnswer(session, claims);
}

// --- evidence ---

const QUOTE = 'Consulta la información oficial';

const entry = (id: string, text: string, extra: Partial<Evidence> = {}): Evidence => ({
  evidence_id: id,
  node_id: `node-${id}`,
  text,
  url: `https://pages.example/${id}`,
  last_verified: '2026-01-10',
  status: 'ok',
  causes: [],
  ...extra,
});

const sessionOf = (...entries: Evidence[]): Session => ({
  evidence: (id) => structuredClone(entries.find((found) => found.evidence_id === id)),
});

const TEXT =
  'Solicitud del certificado digital.\nEl plazo de presentación es de quince días, según la Administración.';

const SESSION = sessionOf(
  entry('e1', TEXT),
  entry('e2', 'La tasa se paga antes de recoger el documento.'),
);

const claim = (extra: Partial<Claim> = {}): Claim => ({
  text: 'Hay que pedir el certificado.',
  evidence_id: 'e1',
  quote: 'Solicitud del certificado digital.',
  ...extra,
});

const reasonsOf = (result: Result) =>
  result.ok
    ? []
    : [...result.reasons].sort(
        (a, b) => (a.claim ?? 0) - (b.claim ?? 0) || a.rule.localeCompare(b.rule),
      );

async function rejects(claims: Claim[], reasons: object[], session = SESSION): Promise<void> {
  const result = await validate(session, claims);
  expect(result.ok).toBe(false);
  expect(Object.keys(result).sort()).toEqual(['ok', 'reasons']);
  expect(reasonsOf(result)).toStrictEqual(reasons);
}

async function accepts(claims: Claim[], session = SESSION): Promise<Accepted[]> {
  const result = await validate(session, claims);
  expect(reasonsOf(result)).toEqual([]);
  if (!result.ok) throw new Error('rejected');
  expect(result.answer.claims).toHaveLength(claims.length);
  return result.answer.claims;
}

// --- AC-1 ---

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

async function repositorySession(): Promise<{ session: ToolSession; nodes: ModelNode[] }> {
  const loaded = await loadGraph(`${ROOT}graph`);
  const vocabulary = parseVocabulary(readFileSync(`${ROOT}graph/vocabulary.yaml`, 'utf8'));
  if (!loaded.ok || !vocabulary.ok) throw new Error('the repository graph does not load');
  const graph: PathGraph = { ...loaded.model, graph_version: vocabulary.registry.graph_version };
  const memory = createMemoryGraph();
  await memory.loadGraph(
    graph,
    Object.fromEntries(
      vocabulary.registry.relation_types.map((type) => [type.name, type.propagation]),
    ),
  );
  const unused = () => {
    throw new Error('not used');
  };
  const tools = createTools({
    graph: memory,
    search: createMemorySearch(memory),
    readSource: unused,
    clock: { now: () => new Date(0), sleep: unused },
    sourceTimeoutMs: 1,
  });
  return { session: tools.openSession(), nodes: graph.nodes };
}

describe('validate answer', () => {
  test('#116 AC-1: an answer is returned whole when every claim passes', async () => {
    const claims = [claim(), claim({ evidence_id: 'e2', quote: 'La tasa se paga' })];
    const accepted = await accepts(claims);
    expect(accepted.map((found) => found.quote)).toEqual(claims.map((found) => found.quote));
  });

  test('#116 AC-1: one failing claim rejects the whole answer, with no partial answer', async () => {
    await rejects([claim(), claim({ evidence_id: 'e9' })], [{ rule: 'unknown_evidence', claim: 2 }]);
  });

  test('#116 AC-1: same input, same result, and nothing is changed', async () => {
    const evidence = entry('e1', TEXT, {
      status: 'needs_review',
      causes: [
        { status: 'needs_review', reason: 'b', effective_date: '2027-03-01' },
        { status: 'needs_review', reason: 'a', effective_date: '2027-01-09' },
      ],
    });
    const before = structuredClone(evidence);
    // Hands out the stored object itself, so that a change to it shows.
    const session: Session = { evidence: () => evidence };
    for (const claims of [[claim()], [claim(), claim({ quote: 'no está en el texto' })]]) {
      const original = structuredClone(claims);
      const first = await validate(session, claims);
      const second = await validate(session, claims);
      expect(second).toStrictEqual(first);
      expect(claims).toStrictEqual(original);
    }
    expect(evidence).toStrictEqual(before);
  });

  test('#116 AC-1: a claim quoting the text of any node of the repository graph is accepted', async () => {
    const { session, nodes } = await repositorySession();
    const rejected: string[] = [];
    let checked = 0;
    for (const { id } of nodes) {
      const outcome = await session.call('get_node', { id });
      if (!outcome.ok) throw new Error(`get_node ${id} failed`);
      for (const { evidence_id, text } of (outcome.result as { evidence: Evidence[] }).evidence) {
        const words = text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word));
        if (words.length < 3 || /https?:\/\/|www\./i.test(text)) continue;
        checked++;
        // The node's own text as the sentence too, unless it has a placeholder.
        const sentences = ['Según la fuente oficial.'];
        if (!/x+[.,]x+/i.test(text)) sentences.push(text);
        for (const sentence of sentences) {
          const result = await validate(session, [{ text: sentence, evidence_id, quote: text }]);
          if (!result.ok) rejected.push(`${id}: ${result.reasons.map((r) => r.rule).join()}`);
        }
      }
    }
    expect(checked).toBeGreaterThan(50);
    expect(rejected).toEqual([]);
  });

  // --- AC-2 ---

  test('#116 AC-2: an evidence id that the session did not give', async () => {
    await rejects([claim({ evidence_id: 'e9' })], [{ rule: 'unknown_evidence', claim: 1 }]);
  });

  test.each([
    ['words that are not there', 'Solicitud del certificado de empadronamiento'],
    ['a different accent', 'Solicitud del certificado dígital'],
    ['different punctuation', 'quince días según la Administración'],
  ])('#116 AC-2: a quote that is not in the evidence: %s', async (_, quote) => {
    await rejects([claim({ quote })], [{ rule: 'quote_not_found', claim: 1 }]);
  });

  test('#116 AC-2: a quote of text that was cut from the evidence', async () => {
    const memory = createMemoryGraph();
    const node: ModelNode = {
      id: 'long',
      type: 'procedure',
      title: 'Texto que se conserva entero',
      description: `${'relleno '.repeat(800)}\nfrase que queda fuera`.replace(/(.{80}) /g, '$1\n'),
      url: 'https://pages.example/long',
      locator: 'heading:long',
      scope: 'state',
      status: 'ok',
      last_verified: '2026-01-10',
    };
    await memory.loadGraph(
      { graph_version: '1.0.0', nodes: [{ ...node }], edges: [], variables: [] },
      {},
    );
    const unused = () => {
      throw new Error('not used');
    };
    const session = createTools({
      graph: memory,
      search: createMemorySearch(memory),
      readSource: unused,
      clock: { now: () => new Date(0), sleep: unused },
      sourceTimeoutMs: 1,
    }).openSession();
    const outcome = await session.call('get_node', { id: 'long' });
    if (!outcome.ok) throw new Error('get_node failed');
    const [kept] = (outcome.result as { evidence: Evidence[] }).evidence;
    expect(kept.text.includes('frase que queda fuera')).toBe(false);
    await rejects(
      [claim({ evidence_id: kept.evidence_id, quote: 'frase que queda fuera' })],
      [{ rule: 'quote_not_found', claim: 1 }],
      session,
    );
  });

  test('#116 AC-2: a quote of the text of another evidence', async () => {
    await rejects([claim({ quote: 'La tasa se paga' })], [{ rule: 'quote_not_found', claim: 1 }]);
  });

  test.each(['certificado digital.', 'certificado — digital. ...'])(
    '#116 AC-2: a quote of two words: %s',
    async (quote) => {
      const session = sessionOf(entry('e1', `${TEXT}\n${quote}`));
      await rejects([claim({ quote })], [{ rule: 'quote_too_short', claim: 1 }], session);
    },
  );

  test.each([
    ['a URL', 'https://sede.example.org/tramite'],
    ['a domain without http', 'sede.example.org'],
    ['an e-mail address', 'ayuda@example.org'],
  ])('#116 AC-2: %s in the text or in the quote', async (_, address) => {
    const session = sessionOf(entry('e1', `${TEXT}\nEscribe a ${address} para pedirlo.`));
    const reason = [{ rule: 'web_address', claim: 1 }];
    await rejects([claim({ text: `Entra en ${address} hoy.` })], reason, session);
    await rejects([claim({ quote: `Escribe a ${address} para pedirlo.` })], reason, session);
  });

  test('#116 AC-2: codes and capital abbreviations are not web addresses', async () => {
    const text = 'Usa Cl@ve, apartado 4.1 del Real Decreto 1065/2007, en EE.UU., CC.AA. o una S.L. hoy.';
    await accepts([claim({ text, quote: text })], sessionOf(entry('e1', text)));
  });

  test('#116 AC-2: an empty list of claims', async () => {
    await rejects([], [{ rule: 'no_claims' }]);
  });

  test.each(['', ' \n\t '])('#116 AC-2: a blank text %j', async (text) => {
    await rejects([claim({ text })], [{ rule: 'blank_text', claim: 1 }]);
  });

  test('#116 AC-2: seven claims', async () => {
    await rejects(Array.from({ length: 7 }, () => claim()), [{ rule: 'too_many_claims' }]);
  });

  test('#116 AC-2: six claims are accepted', async () => {
    await accepts(Array.from({ length: 6 }, () => claim()));
  });

  test.each([
    ['of three words', 'del certificado digital.'],
    ['that differs in white space', '  Solicitud   del\ncertificado\tdigital. '],
    ['that differs in case', 'SOLICITUD DEL CERTIFICADO Digital.'],
    ['that spans two lines', 'certificado digital. El plazo'],
  ])('#116 AC-2: a quote %s is accepted', async (_, quote) => {
    await accepts([claim({ quote })]);
  });

  // --- AC-3 ---

  // Whether a claim with this text is backed by evidence with this line. Any other rejection fails.
  async function backed(source: string, text: string): Promise<boolean> {
    const session = sessionOf(entry('e1', `${QUOTE}.\n${source}`));
    const result = await validate(session, [{ text, evidence_id: 'e1', quote: QUOTE }]);
    if (result.ok) return true;
    expect(result.reasons).toStrictEqual([{ rule: 'unsupported_figure', claim: 1 }]);
    return false;
  }

  // The cases `[source, text]` that do not give what is expected.
  async function wrong(cases: [string, string][], expected: boolean): Promise<string[]> {
    const found: string[] = [];
    for (const [source, text] of cases) {
      if ((await backed(source, text)) !== expected) found.push(`${source} | ${text}`);
    }
    return found;
  }

  const bothWays = (pairs: [string, string][]): [string, string][] =>
    pairs.flatMap(([a, b]): [string, string][] => [
      [a, b],
      [b, a],
    ]);

  test.each([
    ['number', 'El plazo es de 10 días.', 'El plazo es de 20 días.'],
    ['date', 'Empieza el 1 de enero de 2027.', 'Empieza el 2 de enero de 2027.'],
    ['amount', 'La tasa es de 85 euros.', 'La tasa es de 86 euros.'],
    ['percentage', 'El tipo es del 7 %.', 'El tipo es del 8 %.'],
    ['form code', 'Presenta el modelo 036.', 'Presenta el modelo 037.'],
  ])('#116 AC-3: a %s that is not in the evidence', async (_, source, text) => {
    expect(await backed(source, text)).toBe(false);
  });

  test('#116 AC-3: another accepted form of the same figure, in both directions', async () => {
    const pairs: [string, string][] = [
      ['Son quince días.', 'Son 15 días.'],
      ['Desde el 1 de enero de 2027.', 'Desde el 01/01/2027.'],
      ['Desde el 1/1/2027.', 'Desde el 2027-01-01.'],
      ['Desde el primero de enero.', 'Desde el 1 de enero.'],
      ['Cuesta 85.000 euros.', 'Cuesta 85000 €.'],
      ['Cuesta 85.000,00 EUR.', 'Cuesta 85000€.'],
      ['Es el 70 %.', 'Es el 70 por ciento.'],
      ['Es el 70%.', 'Es el 70 por 100.'],
      ['Son veintiún días.', 'Son 21 días.'],
      ['Son treinta y un días.', 'Son 31 días.'],
      ['Son veintiuna semanas.', 'Son 21 semanas.'],
      ['Es una hora.', 'Es 1 hora.'],
      ['Son cero euros.', 'Son 0 €.'],
      ['Usa el modelo EX-15.', 'Usa el modelo ex-15'],
      ['Usa el modelo 620.', 'Son 620 en total.'],
    ];
    expect(await wrong(bothWays(pairs), true)).toEqual([]);
  });

  const WORDS = [
    'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce',
    'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte',
    'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis',
    'veintisiete', 'veintiocho', 'veintinueve', 'treinta', 'treinta y uno',
  ];

  test('#116 AC-3: every number word from dos to treinta y uno', async () => {
    const same = WORDS.map((word, i): [string, string] => [`Quedan ${word}.`, `Quedan ${i + 2}.`]);
    const next = WORDS.map((word, i): [string, string] => [`Quedan ${word}.`, `Quedan ${i + 3}.`]);
    expect(await wrong(bothWays(same), true)).toEqual([]);
    expect(await wrong(bothWays(next), false)).toEqual([]);
  });

  test('#116 AC-3: un mes is 1 mes and not dos meses', async () => {
    expect(await wrong(bothWays([['Es un mes.', 'Es 1 mes.']]), true)).toEqual([]);
    expect(await wrong(bothWays([['Es un mes.', 'Son dos meses.']]), false)).toEqual([]);
  });

  test('#116 AC-3: un and una as articles are not figures', async () => {
    expect(await backed('Hay formulario.', 'Rellena un formulario y una copia.')).toBe(true);
  });

  const MONTHS = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre',
    'octubre', 'noviembre', 'diciembre',
  ];

  test('#116 AC-3: the twelve month names', async () => {
    const good: [string, string][] = [];
    const bad: [string, string][] = [];
    MONTHS.forEach((month, i) => {
      const number = String(i + 1).padStart(2, '0');
      good.push([`Se paga en ${month}.`, `Es en ${month}.`]);
      good.push([`Se paga el 05/${number}/2027.`, `Es en ${month}.`]);
      good.push([`Se paga el 5 de ${month} de 2027.`, `Es el 05/${number}/2027.`]);
      bad.push([`Se paga en ${MONTHS[(i + 1) % 12]}.`, `Es en ${month}.`]);
    });
    expect(await wrong(good, true)).toEqual([]);
    expect(await wrong(bad, false)).toEqual([]);
  });

  test('#116 AC-3: days before a list of months apply to each month', async () => {
    const source = 'Del 1 al 20 de abril, julio y octubre.';
    const good: [string, string][] = ['20 de julio', '1 de julio', '20 de octubre'].map(
      (date) => [source, `Es el ${date}.`],
    );
    const bad: [string, string][] = ['21 de julio', '10 de julio'].map((date) => [
      source,
      `Es el ${date}.`,
    ]);
    expect(await wrong(good, true)).toEqual([]);
    expect(await wrong(bad, false)).toEqual([]);
  });

  test('#116 AC-3: a placeholder backs no amount and cannot be repeated', async () => {
    const source = 'La cuantía es XX,XX€.';
    expect(await backed(source, 'La cuantía es de 85 euros.')).toBe(false);
    expect(await backed(source, 'La cuantía es XX,XX€.')).toBe(false);
    expect(await backed(source, 'La cuantía es xx.xx.')).toBe(false);
    expect(await backed('Norma del siglo XX.', 'Es del siglo XX.')).toBe(true);
  });

  test('#116 AC-3: a figure is compared whole and with its own kind', async () => {
    const bad: [string, string][] = [
      ['Apartado 4,1.', 'Apartado 4.1.'],
      ['Apartado 4.1.', 'Son 4,1.'],
      ['Modelo 036.', 'Modelo 36.'],
      ['Son 1065 en 2007.', 'Decreto 1065/2007.'],
      ['Año 2027 y modelo 620.', 'Son 20.'],
      ['Son 70 euros.', 'Es el 70 %.'],
      ['Son 70.', 'Es el 70 %.'],
      ['Son 85.', 'Son 85 euros.'],
      ['Son dos.', 'Son dos mil.'],
      ['Son 85.', 'Son 85 mil.'],
      ['Son 85 mil.', 'Son 85.'],
      ['Son 3.', 'Son 3 millones.'],
      ['Son 3 millones.', 'Son 3.'],
      ['Son 40 días.', 'Son cuarenta días.'],
    ];
    const good: [string, string][] = [
      ['Son cuarenta días.', 'Son cuarenta días.'],
      ['Son 85 mil.', 'Son 85 mil.'],
    ];
    expect(await wrong(bad, false)).toEqual([]);
    expect(await wrong(good, true)).toEqual([]);
  });

  test('#116 AC-3: years, days and months inside dates', async () => {
    const source = 'Se paga el 15 de enero de 2027.';
    const good: [string, string][] = [
      [source, 'Es el 15 de enero.'],
      [source, 'Es en enero de 2027.'],
      [source, 'Es en 2027.'],
    ];
    const bad: [string, string][] = [
      ['Se paga el 15 de enero.', 'Es el 15 de enero de 2027.'],
      [source, 'Es el 15 de enero de 2026.'],
      [source, 'Es en enero de 2026.'],
      [source, 'Es en febrero de 2027.'],
      [source, 'Es el día 15.'],
      ['Ley 1/1993.', 'Es el 01/01/1993.'],
    ];
    expect(await wrong(good, true)).toEqual([]);
    expect(await wrong(bad, false)).toEqual([]);
  });

  test('#116 AC-3: a figure of another evidence does not back a claim', async () => {
    const session = sessionOf(entry('e1', TEXT), entry('e2', 'Son 99 días.'));
    await rejects(
      [claim({ text: 'Son 99 días.' })],
      [{ rule: 'unsupported_figure', claim: 1 }],
      session,
    );
  });

  // --- AC-4 ---

  test('#116 AC-4: each claim keeps its order and gets the link and date of its evidence', async () => {
    const session = sessionOf(
      entry('e1', TEXT),
      entry('e2', 'La tasa se paga antes.', { last_verified: null }),
    );
    const claims = [
      claim({ text: '  La tasa va antes. ', evidence_id: 'e2', quote: 'la TASA   se paga' }),
      claim(),
    ];
    const result = await validate(session, claims);
    expect(result).toStrictEqual({
      ok: true,
      answer: {
        claims: [
          { ...claims[0], url: 'https://pages.example/e2', last_verified: null, notices: [] },
          { ...claims[1], url: 'https://pages.example/e1', last_verified: '2026-01-10', notices: [] },
        ],
      },
    });
  });

  test('#116 AC-4: only informative evidence gets the informative notice', async () => {
    const session = sessionOf(entry('e1', TEXT, { informative_only: true }), entry('e2', TEXT));
    const [informative, plain] = await accepts([claim(), claim({ evidence_id: 'e2' })], session);
    expect(informative.notices).toHaveLength(1);
    expect(informative.notices[0]).toMatch(/informativ/i);
    expect(informative.text).toBe(claim().text);
    expect(plain.notices).toEqual([]);
  });

  // --- AC-5 ---

  const STATUSES = ['withdrawn', 'needs_review', 'link_degraded', 'unverifiable'] as const;
  const ANY_DATE = /\d{1,2}\/\d{1,2}\/\d{4}|\d{4}/;
  type Cause = Evidence['causes'][number];

  const cause = (status: string, effective_date?: string): Cause => ({
    status: status as Cause['status'],
    reason: 'reason',
    ...(effective_date ? { effective_date } : {}),
  });

  async function answered(extra: Partial<Evidence>): Promise<Accepted> {
    const [accepted] = await accepts([claim()], sessionOf(entry('e1', TEXT, extra)));
    return accepted;
  }

  test('#116 AC-5: ok adds no notice and each other status adds its own', async () => {
    expect((await answered({ status: 'ok' })).notices).toEqual([]);
    const notices: string[] = [];
    for (const status of STATUSES) {
      const found = (await answered({ status, causes: [cause(status)] })).notices;
      expect(found, status).toHaveLength(1);
      expect(found[0].trim(), status).not.toBe('');
      notices.push(found[0]);
    }
    expect(new Set(notices).size).toBe(STATUSES.length);
  });

  test.each(STATUSES)('#116 AC-5: the effective date of %s is shown', async (status) => {
    const [notice] = (await answered({ status, causes: [cause(status, '2027-01-09')] })).notices;
    expect(notice).toContain('09/01/2027');
    expect(notice).not.toContain('2027-01-09');
  });

  test.each(STATUSES)('#116 AC-5: without a date, %s mentions none', async (status) => {
    for (const causes of [[cause(status)], []]) {
      const { notices } = await answered({ status, causes });
      expect(notices).toHaveLength(1);
      expect(notices[0]).not.toMatch(ANY_DATE);
    }
  });

  test('#116 AC-5: the earliest date of the causes with the same status is given', async () => {
    const { notices } = await answered({
      status: 'needs_review',
      causes: [
        cause('needs_review', '2027-03-01'),
        cause('needs_review'),
        cause('needs_review', '2027-02-05'),
        cause('link_degraded', '2027-01-01'),
      ],
    });
    expect(notices).toHaveLength(1);
    expect(notices[0]).toContain('05/02/2027');
    expect(notices[0]).not.toMatch(/01\/03\/2027|01\/01\/2027/);
  });

  test('#116 AC-5: a status that the code does not know gets a notice', async () => {
    const { notices } = await answered({ status: 'archived' });
    expect(notices).toHaveLength(1);
    expect(notices[0].trim()).not.toBe('');
  });

  test('#116 AC-5: only link_degraded gives the fallback url, when there is one', async () => {
    const fallback_url = 'https://pages.example/fallback';
    const degraded = await answered({ status: 'link_degraded', fallback_url });
    expect(degraded.fallback_url).toBe(fallback_url);
    expect('fallback_url' in (await answered({ status: 'link_degraded' }))).toBe(false);
    for (const status of ['ok', 'withdrawn', 'needs_review', 'unverifiable', 'archived']) {
      const found = await answered({ status, fallback_url });
      expect('fallback_url' in found, status).toBe(false);
    }
  });

  test('#116 AC-5: informative evidence that is not ok has both notices', async () => {
    const informative = (await answered({ informative_only: true })).notices;
    const withdrawn = (await answered({ status: 'withdrawn' })).notices;
    const both = (await answered({ status: 'withdrawn', informative_only: true })).notices;
    expect([...both].sort()).toEqual([...informative, ...withdrawn].sort());
    expect(both).toHaveLength(2);
  });

  // --- AC-6 ---

  const MARKED = sessionOf(entry('ZQX-e1', TEXT));

  test('#116 AC-6: one reason per rule and claim, and no text of the claims', async () => {
    const claims: Claim[] = [
      {
        text: 'ZQX en https://zqx.example/zqx',
        evidence_id: 'ZQX-unknown',
        quote: 'ZQX cita de ZQX',
      },
      { text: 'ZQX sin cifras', evidence_id: 'ZQX-e1', quote: 'ZQX zqx' },
      {
        text: 'ZQX cuesta 8642 euros en 9753 días, ver www.zqx.example',
        evidence_id: 'ZQX-e1',
        quote: 'ZQX www.zqx.example ZQX',
      },
    ];
    const result = await validate(MARKED, claims);
    expect(reasonsOf(result)).toStrictEqual([
      { rule: 'unknown_evidence', claim: 1 },
      { rule: 'web_address', claim: 1 },
      { rule: 'quote_not_found', claim: 2 },
      { rule: 'quote_too_short', claim: 2 },
      { rule: 'quote_not_found', claim: 3 },
      { rule: 'unsupported_figure', claim: 3 },
      { rule: 'web_address', claim: 3 },
    ]);
    expect(JSON.stringify(result)).not.toMatch(/zqx|8642|9753/i);
  });

  test('#116 AC-6: a fault of the whole answer comes with those of its claims', async () => {
    const good: Claim = { text: 'ZQX', evidence_id: 'ZQX-e1', quote: 'Solicitud del certificado' };
    const claims = [...Array.from({ length: 6 }, () => good), { ...good, text: ' ' }];
    await rejects(
      claims,
      [{ rule: 'too_many_claims' }, { rule: 'blank_text', claim: 7 }],
      MARKED,
    );
  });
});
