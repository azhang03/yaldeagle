import { describe, expect, it } from 'vitest';
import { eagleInFront } from './pick';

/** A hit: the eagle, a shown item, or a hidden item. */
type Hit = 'eagle' | 'item' | 'hidden';

const pick = (canPick: boolean, hits: Hit[]): boolean =>
  eagleInFront(
    canPick,
    () => hits,
    (h) => h === 'eagle',
    (h) => h === 'item',
  );

describe('eagleInFront', () => {
  it('gives the click to the eagle in front of an item', () => {
    expect(pick(true, ['eagle', 'item'])).toBe(true);
  });

  it('gives the click to an item in front of the eagle', () => {
    expect(pick(true, ['item', 'eagle'])).toBe(false);
  });

  it('looks through a hidden item in front of the eagle', () => {
    expect(pick(true, ['hidden', 'eagle', 'item'])).toBe(true);
  });

  it('gives nothing to the eagle when no hit is the eagle', () => {
    expect(pick(true, [])).toBe(false);
    expect(pick(true, ['hidden', 'item'])).toBe(false);
  });

  it('gives nothing to the eagle while the pick is off, and does not cast the ray', () => {
    let cast = false;
    const hits = (): Hit[] => {
      cast = true;
      return ['eagle'];
    };
    expect(
      eagleInFront(
        false,
        hits,
        (h) => h === 'eagle',
        (h) => h === 'item',
      ),
    ).toBe(false);
    expect(cast).toBe(false);
  });
});
