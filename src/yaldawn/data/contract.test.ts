import { describe, expect, it } from 'vitest';
import {
  isArmFile,
  isCompareFile,
  isDayFile,
  isHealthFile,
  isLive,
  isReviewFile,
  isTradesFile,
} from './contract';
import { FIXTURE, S1 } from './test-fixture';

const CASES: [string, (x: unknown) => boolean, Record<string, unknown>, string][] = [
  ['isLive', isLive, { ...FIXTURE.live }, 'arms'],
  ['isArmFile', isArmFile, { ...FIXTURE.arms.R }, 'days'],
  ['isDayFile', isDayFile, { ...FIXTURE.days[S1] }, 'slots'],
  ['isTradesFile', isTradesFile, { ...FIXTURE.trades }, 'trades'],
  ['isCompareFile', isCompareFile, { ...FIXTURE.compare }, 'arms'],
  ['isReviewFile', isReviewFile, { ...FIXTURE.review }, 'names'],
  ['isHealthFile', isHealthFile, { ...FIXTURE.health }, 'sessions'],
];

describe('the guards', () => {
  for (const [name, guard, good, key] of CASES) {
    describe(name, () => {
      it('takes a good file', () => {
        expect(guard(good)).toBe(true);
      });

      it('refuses a wrong schema or track', () => {
        expect(guard({ ...good, schema: 2 })).toBe(false);
        expect(guard({ ...good, track: 'yaldaq' })).toBe(false);
      });

      it(`refuses a file with no ${key}`, () => {
        const { [key]: _, ...rest } = good;
        expect(guard(rest)).toBe(false);
        expect(guard({ ...good, [key]: null })).toBe(false);
      });

      it('refuses what is not a file', () => {
        expect(guard(null)).toBe(false);
        expect(guard([good])).toBe(false);
        expect(guard('live')).toBe(false);
      });

      it('ignores a key that it does not know', () => {
        expect(guard({ ...good, new_key: [1, 2] })).toBe(true);
      });
    });
  }

  it('refuses a day file with no complete flag', () => {
    const { complete: _, ...rest } = FIXTURE.days[S1] ?? {};
    expect(isDayFile(rest)).toBe(false);
  });

  it('refuses a live file with no read', () => {
    expect(isLive({ ...FIXTURE.live, read: null })).toBe(false);
  });

  it('does not take one kind for another', () => {
    expect(isArmFile(FIXTURE.live)).toBe(false);
    expect(isDayFile(FIXTURE.review)).toBe(false);
    expect(isLive(FIXTURE.health)).toBe(false);
  });
});
