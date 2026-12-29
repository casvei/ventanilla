import { createHash } from 'node:crypto';

// Terminal escape sequences: OSC (ended by BEL or ST), DCS/SOS/PM/APC strings,
// CSI, and two-byte Fe/Fs escapes. Listed in this order so CSI wins over Fe.
// The pattern must match the ESC and BEL bytes, hence the control-regex opt-out.
const ESCAPE_SEQUENCE =
  // eslint-disable-next-line no-control-regex
  /\u001b(?:\][^\u0007\u001b]*(?:\u0007|\u001b\\)|[PX^_][^\u001b]*(?:\u001b\\)?|\[[0-?]*[ -/]*[@-~]|[@-Z\\-_])/g;

// C0 and C1 control characters and DEL. Tab, LF, VT, FF and CR are not removed:
// they are white space, so the collapse step turns them into spaces.
function isControl(code: number): boolean {
  if (code >= 0x09 && code <= 0x0d) return false;
  return code < 0x20 || (code >= 0x7f && code <= 0x9f);
}

function stripControl(text: string): string {
  let kept = '';
  for (let i = 0; i < text.length; i += 1) {
    if (!isControl(text.charCodeAt(i))) kept += text[i];
  }
  return kept;
}

// The only place that normalises source text. Each input block becomes one line
// with its white space collapsed; blocks left empty are dropped.
export function toText(lines: readonly string[]): string {
  return lines
    .map((line) => stripControl(line.replace(ESCAPE_SEQUENCE, '')).replace(/\s+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n');
}

// Version-prefixed SHA-256 of the normalised text, so a later hash scheme can coexist.
export function contentHash(text: string): string {
  return `v1:${createHash('sha256').update(text, 'utf8').digest('hex')}`;
}
