// Fingerprints of notebooks: a small hash and the JSON text it is applied to.
import { compare } from './notebook.ts';

// A 64-bit non-cryptographic hash of the UTF-16 code units, as 16 hex digits.
// It detects changes and protects nothing: collisions can be built on purpose.
export function hash(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  const hex = (word: number): string => (word >>> 0).toString(16).padStart(8, '0');
  return hex(b) + hex(a);
}

// JSON without spaces and with the keys of every object sorted by code unit. It writes the text
// itself because an object always lists its integer-like keys first, in numeric order.
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value !== 'object' || value === null) return JSON.stringify(value);
  const members = Object.entries(value)
    .filter(([, inner]) => inner !== undefined)
    .sort(([a], [b]) => compare(a, b))
    .map(([key, inner]) => `${JSON.stringify(key)}:${canonicalJson(inner)}`);
  return `{${members.join(',')}}`;
}
