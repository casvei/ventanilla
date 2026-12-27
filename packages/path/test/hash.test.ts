import { describe, expect, test } from 'vitest';
import { canonicalJson, hash } from '../src/hash.ts';

describe('hash', () => {
  test.each([
    ['', '488bdcb81aee8d83'],
    ['abc', '7a91f9f91ac18c8d'],
    ['ñ€😀', '8356adacbd1af161'],
  ])('AC-3: the hash of "%s" is %s', (input, expected) => {
    expect(hash(input)).toBe(expected);
  });
});

describe('canonicalJson', () => {
  test('AC-3: the order of the keys does not change the text', () => {
    const one = { b: 1, a: { d: [{ f: true, e: 'x' }], c: null } };
    const other = { a: { c: null, d: [{ e: 'x', f: true }] }, b: 1 };
    expect(canonicalJson(one)).toBe(canonicalJson(other));
    expect(canonicalJson(one)).toBe('{"a":{"c":null,"d":[{"e":"x","f":true}]},"b":1}');
  });

  test('AC-3: keys are sorted by code unit and arrays keep their order', () => {
    expect(canonicalJson({ a: 1, Z: 2, '9': 3, '10': 4 })).toBe('{"10":4,"9":3,"Z":2,"a":1}');
    expect(canonicalJson(['b', 'a', [2, 1]])).toBe('["b","a",[2,1]]');
  });
});
