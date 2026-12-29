import { describe, expect, test } from 'vitest';
import { effectiveStatus, isSettled } from '../src/app/effective-status.ts';

// Most severe first.
const SEVERITY = ['withdrawn', 'needs_review', 'link_degraded', 'unverifiable', 'ok'] as const;

describe('effectiveStatus', () => {
  test('AC-5: the most severe of the curated and observed statuses wins, in any order', () => {
    const wrong: string[] = [];
    const check = (
      curated: (typeof SEVERITY)[number],
      observed: (typeof SEVERITY)[number][],
    ): void => {
      const expected = SEVERITY.find((s) => s === curated || observed.includes(s));
      const actual = effectiveStatus(curated, observed);
      if (actual !== expected) wrong.push(`${curated} + [${observed}] gave ${actual}`);
    };

    for (const curated of SEVERITY) {
      check(curated, []);
      for (const first of SEVERITY) {
        check(curated, [first]);
        for (const second of SEVERITY) check(curated, [first, second]);
      }
      check(curated, [...SEVERITY]);
      check(curated, [...SEVERITY].reverse());
    }

    expect(wrong).toEqual([]);
  });
});

describe('isSettled', () => {
  test.each([
    ['same graph loaded again the same day', '2026-12-25', '2026-12-25T10:00:00Z', '2026-12-25', false],
    ['confirmed on the day of the observation', '2026-12-25', '2026-12-28T10:00:00Z', '2026-12-28', true],
    ['confirmed before the observation, loaded after it', '2026-12-25', '2026-12-28T10:00:00Z', '2026-12-27', false],
    ['no last_verified now', '2026-12-25', '2026-12-28T10:00:00Z', undefined, false],
    ['next day in Madrid, confirmed on the UTC day', '2026-12-25', '2026-12-27T23:30:00Z', '2026-12-27', false],
    ['next day in Madrid, confirmed on the Madrid day', '2026-12-25', '2026-12-27T23:30:00Z', '2026-12-28', true],
    ['never verified before, confirmed on the day', undefined, '2026-12-28T10:00:00Z', '2026-12-28', true],
  ])('AC-6: %s', (_case, before, instant, now, settled) => {
    const observation = { at: new Date(instant), last_verified: before };

    expect(isSettled(observation, now)).toBe(settled);
  });
});
