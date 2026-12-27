import { PathError } from './errors.ts';
import type { Notebook } from './notebook.ts';

export type NotebookState = {
  procedure: string;
  answers: Record<string, boolean | string>;
  steps: { id: string; checked: boolean; content_hash: string; status_hash: string }[];
};

// Same source text as the id pattern of the graph schema package, kept here so this module
// does not depend on that package.
export const ID_PATTERN = '^[a-z0-9]+(-[a-z0-9]+)*$';

const ID = new RegExp(ID_PATTERN);
const HASH = /^[0-9a-f]+$/;
const BASE64URL = /^[A-Za-z0-9_-]+$/;
const PREFIX = /^(\d+)\./;
const VERSION = 1;

// What a link stores of a notebook: ids, ticks and hashes. Ids in `checked` that are not steps
// of the notebook are ignored.
export function notebookState(notebook: Notebook, checked: string[]): NotebookState {
  const ticked = new Set(checked);
  return {
    procedure: notebook.procedure.id,
    answers: { ...notebook.answers },
    steps: notebook.steps.map(({ id, content_hash, status_hash }) => ({
      id,
      checked: ticked.has(id),
      content_hash,
      status_hash,
    })),
  };
}

export function encodeState(state: NotebookState): string {
  const answers = Object.fromEntries(
    Object.keys(state.answers)
      .sort()
      .map((key) => [key, state.answers[key]]),
  );
  const payload = {
    p: state.procedure,
    a: answers,
    s: state.steps.map((step) => ({
      i: step.id,
      c: step.checked,
      h: step.content_hash,
      t: step.status_hash,
    })),
  };
  return `${VERSION}.${toBase64Url(new TextEncoder().encode(JSON.stringify(payload)))}`;
}

export function decodeState(text: string): NotebookState {
  const prefix = PREFIX.exec(text);
  if (!prefix) malformed('no version prefix');
  if (Number(prefix[1]) !== VERSION) {
    throw new PathError('unsupported_state_version', `unsupported state version ${prefix[1]}`);
  }
  const body = text.slice(prefix[0].length);
  // A base64url text never has a remainder of 1 modulo 4.
  if (!BASE64URL.test(body) || body.length % 4 === 1) malformed('not base64url');

  let payload: unknown;
  try {
    const bytes = fromBase64Url(body);
    payload = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes));
  } catch {
    malformed('payload is not UTF-8 JSON');
  }

  const state = toState(payload);
  // Re-encoding catches what the shape check accepts: extra keys, spacing, key order, repeated
  // keys and stray bits in the last base64 character.
  if (encodeState(state) !== text) malformed('not in canonical form');
  return state;
}

function toState(payload: unknown): NotebookState {
  if (!isRecord(payload)) malformed('payload is not an object');
  const { p, a, s } = payload;
  if (!isId(p)) malformed('procedure id');
  if (!isRecord(a)) malformed('answers');
  if (!Array.isArray(s)) malformed('steps');

  const answers: NotebookState['answers'] = Object.fromEntries(
    Object.entries(a).map(([id, value]) => {
      if (!isId(id)) malformed('variable id');
      if (typeof value !== 'boolean' && typeof value !== 'string') malformed('answer value');
      return [id, value];
    }),
  );
  const steps = s.map((step): NotebookState['steps'][number] => {
    if (!isRecord(step)) malformed('step is not an object');
    const { i, c, h, t } = step;
    if (!isId(i)) malformed('step id');
    if (typeof c !== 'boolean') malformed('step checked');
    if (!isHash(h) || !isHash(t)) malformed('step hash');
    return { id: i, checked: c, content_hash: h, status_hash: t };
  });
  if (new Set(steps.map((step) => step.id)).size !== steps.length) malformed('repeated step id');

  return { procedure: p, answers, steps };
}

function malformed(detail: string): never {
  throw new PathError('malformed_state', `malformed state: ${detail}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && ID.test(value);
}

function isHash(value: unknown): value is string {
  return typeof value === 'string' && HASH.test(value);
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function fromBase64Url(body: string): Uint8Array {
  const padded = body
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(body.length / 4) * 4, '=');
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}
