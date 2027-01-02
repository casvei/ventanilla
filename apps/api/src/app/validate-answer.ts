// The validation of an answer against the evidence of its session: pure, whole or nothing.
import type { Evidence } from './tools/evidence.ts';
import type { ToolSession } from './tools/index.ts';

const MAX_CLAIMS = 6;
const MIN_QUOTE_WORDS = 3;

export interface Claim {
  text: string;
  evidence_id: string;
  quote: string;
}

export interface AcceptedClaim extends Claim {
  url: string;
  last_verified: string | null;
  notices: string[];
  fallback_url?: string;
}

export type Rule =
  | 'no_claims'
  | 'too_many_claims'
  | 'blank_text'
  | 'unknown_evidence'
  | 'quote_too_short'
  | 'quote_not_found'
  | 'web_address'
  | 'unsupported_figure';

// `claim` counts from 1 and is absent for a fault of the whole answer.
export interface Reason {
  rule: Rule;
  claim?: number;
}

export type Validation =
  { ok: true; answer: { claims: AcceptedClaim[] } } | { ok: false; reasons: Reason[] };

// --- quotes and web addresses ---

const collapsed = (text: string): string => text.replace(/\s+/g, ' ').trim().toLowerCase();

const wordCount = (text: string): number =>
  text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;

const DOTTED = /[\p{L}\p{M}\p{N}-]+(?:\.[\p{L}\p{M}\p{N}-]+)+/gu;
// `EE.UU.`, `CC.AA.`, and the placeholder `xx.xx`.
const NOT_A_DOMAIN = /^(?:\p{Lu}{1,2}(?:\.\p{Lu}{1,2})+|[Xx]+(?:\.[Xx]+)+)$/u;

const hasWebAddress = (text: string): boolean =>
  /[a-z][a-z0-9+.-]*:\/\/\S|\bwww\./i.test(text) ||
  (text.match(DOTTED) ?? []).some(
    (name) => /\.\p{L}{2,}$/u.test(name) && !NOT_A_DOMAIN.test(name),
  );

// --- figures ---

// A figure is a key. Words are compared in lower case and without accents.
const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];
const monthOf = (word = ''): number =>
  word === 'setiembre' ? 9 : MONTHS.indexOf(word) + 1;

// The words from 0 to 30 by value; 1 depends on what follows it.
const SMALL = new Map(
  (
    'cero . dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince ' +
    'dieciseis diecisiete dieciocho diecinueve veinte veintiuno veintidos veintitres ' +
    'veinticuatro veinticinco veintiseis veintisiete veintiocho veintinueve treinta'
  )
    .split(' ')
    .map((word, value): [string, number] => [word, value])
    .filter(([word]) => word !== '.'),
).set('veintiun', 21).set('veintiuna', 21);

const ONE = new Set(['un', 'uno', 'una']);
const BEFORE_ONE = new Set(['dia', 'semana', 'mes', 'ano', 'hora', 'euro', '€']);
const MAGNITUDES = new Set(['mil', 'millon', 'millones', 'billon', 'billones']);
const TENS = new Set(
  'treinta cuarenta cincuenta sesenta setenta ochenta noventa'.split(' '),
);
const ABOVE = new Set([
  ...MAGNITUDES,
  ...TENS,
  'cien',
  'ciento',
  ...'dosc tresc cuatroc quin seisc setec ochoc novec'
    .split(' ')
    .flatMap((stem) => [`${stem}ientos`, `${stem}ientas`]),
]);
const UNITS = new Set([
  ...ONE,
  ...'dos tres cuatro cinco seis siete ocho nueve'.split(' '),
]);

const CURRENCIES = new Set(['€', 'euro', 'euros', 'eur']);

const PLACEHOLDER = /(?<![\p{L}\p{N}])x+(?:[.,]x+)+(?:(?![\p{L}\p{N}])|(?=eur))/iu;

// Words and punctuation marks; any mark between two words is one `|` or `,`.
function tokens(text: string): string[] {
  const spaced = text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[€%]/g, ' $& ')
    .replace(/(\d)(?=(?:eur|euros?)(?![\p{L}\p{N}]))/gu, '$1 ')
    .replace(/(?<![\p{L}\p{N}])eur(?=\d)/gu, 'eur ');
  const found: string[] = [];
  for (const [chunk] of spaced.matchAll(/(?:[^\s,;:()[\]{}"«»“”¿?¡!…]|(?<=\d),(?=\d))+|\S/gu)) {
    const [, before, word, after] = /^([^\p{L}\p{N}€%]*)(.*?)([^\p{L}\p{N}€%]*)$/u.exec(chunk)!;
    if (before) found.push(before === ',' ? ',' : '|');
    if (word) found.push(word);
    if (word && after) found.push('|');
  }
  return found;
}

// The days that a word before a month stands for.
function daysOf(word = ''): number[] {
  const range = /^(\d{1,2})(?:[-–](\d{1,2}))?$/.exec(word);
  const named = word === 'primero' || word === 'uno' ? 1 : SMALL.get(word);
  const days = range
    ? range.slice(1).filter(Boolean).map(Number)
    : [word === 'treinta y uno' ? 31 : (named ?? 0)];
  return days.every((day) => day >= 1 && day <= 31) ? days : [];
}

interface DateFigure {
  day?: number;
  month: number;
  year?: string;
}

const needed = ({ day, month, year }: DateFigure): string => {
  if (day !== undefined) return `date ${day}/${month}/${year ?? ''}`;
  return `month ${month}/${year ?? ''}`;
};

// Everything that a date of the evidence backs.
const provided = (date: DateFigure): string[] => {
  const { day, month, year } = date;
  const forms = [{ month }, { month, year }, { day, month }, date].map(needed);
  return year === undefined ? forms : [...forms, ` ${year}`];
};

// The dates written with month names. The words they use are blanked in `words`.
function writtenDates(words: string[]): DateFigure[] {
  const dates: DateFigure[] = [];
  for (let start = 0; start < words.length; start++) {
    if (!monthOf(words[start])) continue;

    // The days, read backwards: `del 1 al 20 de`.
    const days: number[] = [];
    if (words[start - 1] === 'de') {
      let at = start - 2;
      let first = at;
      if (words[at - 2] === 'treinta' && words[at - 1] === 'y' && ONE.has(words[at]!)) {
        words[at] = 'treinta y uno';
        words[at - 1] = words[at - 2] = '';
      }
      while (daysOf(words[at]).length) {
        days.push(...daysOf(words[at]));
        first = at;
        let before = at - 1;
        // The blanks that the merge of `treinta y uno` leaves.
        while (words[before] === '') before--;
        const link: string[] = [];
        while (['al', 'a', 'y', 'o', 'hasta', 'el', ','].includes(words[before]!)) {
          link.push(words[before--]!);
        }
        // A list of days may have commas only before its last `y`.
        const joins = link.some((word) => word !== ',' && word !== 'el');
        if (!joins && !(days.length > 1 && link.join() === ',')) break;
        at = before;
      }
      if (days.length) words.fill('', first, start);
    }

    // The months, each with the next year that the list gives.
    let pending: number[] = [];
    const take = (year?: string): void => {
      for (const month of pending) {
        if (!days.length) dates.push({ month, year });
        for (const day of days) dates.push({ day, month, year });
      }
      pending = [];
    };
    let at = start;
    while (monthOf(words[at])) {
      pending.push(monthOf(words[at]));
      words[at++] = '';
      if (words[at] === 'de' || words[at] === 'del') {
        const skip = words[at + 1] === 'ano' ? 2 : 1;
        const year = words[at + skip];
        if (year && /^\d{4}$/.test(year)) {
          take(year);
          words.fill('', at, at + skip + 1);
          at += skip + 1;
        }
      }
      let next = at;
      while (['', ',', 'y', 'e', 'o', 'de'].includes(words[next] ?? '-')) next++;
      if (next === at || !monthOf(words[next])) break;
      at = next;
    }
    take();
  }
  return dates;
}

const NUMBER = /^(?:\d{1,3}(?:\.\d{3})+|[1-9]\d*|0)(?:,\d+)?$/;

const canonical = (number: string): string => {
  const [whole, decimals = ''] = number.split(',');
  const rest = decimals.replace(/0+$/, '');
  return whole!.replaceAll('.', '') + (rest && `,${rest}`);
};

function isNumberWord(words: string[], at: number): boolean {
  const word = words[at] ?? '';
  if (ONE.has(word)) {
    const next = words[at + 1] ?? '';
    return (
      BEFORE_ONE.has(next) ||
      MAGNITUDES.has(next) ||
      (next === 'por' && words[at + 2] === 'ciento')
    );
  }
  if (word === 'ciento' && words[at - 1] === 'por') return false;
  return SMALL.has(word) || ABOVE.has(word);
}

// The value that starts at `at`, in digits or in words, and where it ends.
function valueAt(words: string[], at: number): { value: string; end: number } | undefined {
  const word = words[at]!;
  let end = at + 1;
  if (/\d/.test(word)) {
    while (MAGNITUDES.has(words[end]!)) end++;
    const head = NUMBER.test(word) ? canonical(word) : word;
    return { value: [head, ...words.slice(at + 1, end)].join(' '), end };
  }
  if (!isNumberWord(words, at)) return undefined;
  for (;;) {
    const last = words[end - 1]!;
    if (isNumberWord(words, end) || (ABOVE.has(last) && ONE.has(words[end]!))) end++;
    else if (TENS.has(last) && words[end] === 'y' && UNITS.has(words[end + 1]!)) end += 2;
    else break;
  }
  const run = words.slice(at, end).join(' ');
  if (/^treinta y (?:un|uno|una)$/.test(run)) return { value: '31', end };
  if (ONE.has(run)) return { value: '1', end };
  return { value: String(SMALL.get(run) ?? run), end };
}

// The percentage or amount mark that follows a value.
function kindAt(words: string[], at: number): { kind: string; end: number } {
  if (words[at] === '%') return { kind: '%', end: at + 1 };
  if (words[at] === 'por' && (words[at + 1] === 'ciento' || words[at + 1] === '100')) {
    return { kind: '%', end: at + 2 };
  }
  // `3 millones de euros`.
  const skip = words[at] === 'de' && /^(?:millon|billon)/.test(words[at - 1]!) ? 1 : 0;
  if (CURRENCIES.has(words[at + skip]!)) return { kind: '€', end: at + skip + 1 };
  return { kind: '', end: at };
}

// The figures that a text states, or, of an evidence, all those that it backs.
function figures(text: string, of: 'text' | 'evidence'): string[] {
  const words = tokens(text);
  const found: string[] = [];
  const addDate = (date: DateFigure): void => {
    found.push(...(of === 'text' ? [needed(date)] : provided(date)));
  };

  words.forEach((word, at) => {
    const numeric =
      /^(?<day>\d{1,2})\/(?<month>\d{1,2})\/(?<year>\d{4})$/.exec(word) ??
      /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/.exec(word);
    if (!numeric) return;
    const { day, month, year } = numeric.groups!;
    if (!daysOf(day).length || Number(month) < 1 || Number(month) > 12) return;
    addDate({ day: Number(day), month: Number(month), year });
    words[at] = '|';
  });
  writtenDates(words).forEach(addDate);

  let prefixed = false;
  for (let at = 0; at < words.length; ) {
    const read = words[at] ? valueAt(words, at) : undefined;
    if (!read) {
      prefixed = words[at] === '€' || words[at] === 'eur';
      at++;
      continue;
    }
    const after = kindAt(words, read.end);
    const kind = after.kind || (prefixed ? '€' : '');
    found.push(`${kind} ${read.value}`);
    // A percentage or an amount also backs the bare number.
    if (of === 'evidence' && kind) found.push(` ${read.value}`);
    prefixed = false;
    at = after.end;
  }
  return found;
}

function figuresBacked(text: string, source: string): boolean {
  if (PLACEHOLDER.test(text)) return false;
  const backing = new Set(figures(source, 'evidence'));
  return figures(text, 'text').every((figure) => backing.has(figure));
}

// --- notices ---

const INFORMATIVE =
  'El texto consolidado tiene carácter informativo; comprueba la publicación oficial.';

const STATUS_NOTICES: Record<string, string> = {
  withdrawn: 'Esta información se ha retirado y puede que ya no sea aplicable',
  needs_review: 'Esta información está pendiente de revisión y puede haber cambiado',
  link_degraded: 'El enlace oficial de esta información está fallando',
  unverifiable: 'No se ha podido comprobar esta información en su fuente oficial',
};
const OTHER_STATUS_NOTICE = 'Confirma esta información en su fuente oficial antes de usarla';

function noticesOf({ status, causes, informative_only }: Evidence): string[] {
  const notices = informative_only ? [INFORMATIVE] : [];
  if (status === 'ok') return notices;
  const [date] = causes
    .flatMap((cause) =>
      cause.status === status && cause.effective_date ? [cause.effective_date] : [],
    )
    .sort();
  const notice = Object.hasOwn(STATUS_NOTICES, status)
    ? STATUS_NOTICES[status]
    : OTHER_STATUS_NOTICE;
  const since = date ? ` (fecha de efecto: ${date.split('-').reverse().join('/')})` : '';
  return [...notices, `${notice}${since}.`];
}

// --- the validation ---

function faultsOf(claim: Claim, evidence: Evidence | undefined): Rule[] {
  const rules: Rule[] = [];
  if (claim.text.trim() === '') rules.push('blank_text');
  if (hasWebAddress(claim.text) || hasWebAddress(claim.quote)) rules.push('web_address');
  if (!evidence) return [...rules, 'unknown_evidence'];
  if (wordCount(claim.quote) < MIN_QUOTE_WORDS) rules.push('quote_too_short');
  if (!collapsed(evidence.text).includes(collapsed(claim.quote))) rules.push('quote_not_found');
  if (!figuresBacked(claim.text, evidence.text)) rules.push('unsupported_figure');
  return rules;
}

export function validateAnswer(
  session: Pick<ToolSession, 'evidence'>,
  claims: readonly Claim[],
): Validation {
  const reasons: Reason[] = [];
  if (claims.length === 0) reasons.push({ rule: 'no_claims' });
  if (claims.length > MAX_CLAIMS) reasons.push({ rule: 'too_many_claims' });

  const accepted: AcceptedClaim[] = [];
  claims.forEach((claim, index) => {
    const evidence = session.evidence(claim.evidence_id);
    for (const rule of faultsOf(claim, evidence)) reasons.push({ rule, claim: index + 1 });
    if (!evidence) return;
    const { text, evidence_id, quote } = claim;
    const { url, fallback_url, last_verified, status } = evidence;
    accepted.push({
      text,
      evidence_id,
      quote,
      url,
      last_verified,
      notices: noticesOf(evidence),
      ...(status === 'link_degraded' && fallback_url ? { fallback_url } : {}),
    });
  });

  return reasons.length ? { ok: false, reasons } : { ok: true, answer: { claims: accepted } };
}
