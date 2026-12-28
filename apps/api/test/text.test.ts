import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { contentHash, toText } from '../src/adapters/sources/text.ts';

describe('AC-3: text normalisation', () => {
  test('AC-3: white space is collapsed, one line per block, empty lines dropped', () => {
    expect(toText(['  Uno \t dos\u00a0 tres ', '', ' \n ', 'cuatro\r\ncinco'])).toBe(
      'Uno dos tres\ncuatro cinco',
    );
  });

  test('AC-3: control characters and terminal escape sequences are removed', () => {
    const text = toText([
      '\u001b[1;31mrojo\u001b[0m',
      '\u001b]8;;https://evil.example\u0007enlace\u001b]8;;\u001b\\',
      'a\u0000b\u0007c\u007fd\u0080e',
      '\u001b[2J\u0000',
    ]);
    expect(text).toBe('rojo\nenlace\nabcde');
  });

  test('AC-3: the content hash is v1: plus the SHA-256 in hexadecimal', () => {
    const text = 'Artículo 8.\nañadido';
    expect(contentHash(text)).toBe(`v1:${createHash('sha256').update(text, 'utf8').digest('hex')}`);
  });
});
