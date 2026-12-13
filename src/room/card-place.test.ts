import { describe, expect, it } from 'vitest';
import {
  CARD_EDGE,
  CARD_TOP,
  TAIL_INSET,
  eagleSpan,
  placeCard,
  type CardPlace,
} from './card-place';

const WIDE = { width: 1440, height: 900 };
const TALL = { width: 390, height: 844 };
const CARD = { w: 230, h: 200 };

/** The eagle with its head at (x, y) and its feet 80 px lower. */
const at = (view: { width: number; height: number }, x: number, y: number): CardPlace =>
  placeCard(view, { x, y }, { x, y: y + 80 }, CARD);

/** The card is inside the screen, under the top line, and its tail is inside its limits. */
function expectInside(view: { width: number; height: number }, p: CardPlace): void {
  expect(p.x).toBeGreaterThanOrEqual(CARD_EDGE);
  expect(p.x + CARD.w).toBeLessThanOrEqual(view.width - CARD_EDGE);
  expect(p.y).toBeGreaterThanOrEqual(CARD_TOP);
  expect(p.y + CARD.h).toBeLessThanOrEqual(view.height - CARD_EDGE);
  const length = p.side === 'right' || p.side === 'left' ? CARD.h : CARD.w;
  expect(p.tail).toBeGreaterThanOrEqual(TAIL_INSET);
  expect(p.tail).toBeLessThanOrEqual(length - TAIL_INSET);
}

describe('eagleSpan', () => {
  it('is the height of the eagle on screen, at least 30', () => {
    expect(eagleSpan({ x: 0, y: 100 }, { x: 0, y: 180 })).toBe(80);
    expect(eagleSpan({ x: 0, y: 100 }, { x: 0, y: 110 })).toBe(30);
  });
});

describe('placeCard at 1440 by 900', () => {
  it('puts the card at the right of the head, with the tail at the head', () => {
    const p = at(WIDE, 700, 450);
    expect(p).toEqual({ x: 700 + 80 * 0.4 + 34, y: 450 - 44, side: 'right', tail: 50 });
    expectInside(WIDE, p);
  });

  it('puts the card at the left near the right edge', () => {
    const p = at(WIDE, 1350, 450);
    expect(p.side).toBe('left');
    expect(p.x).toBe(1350 - 80 * 0.4 - 34 - CARD.w);
    expectInside(WIDE, p);
  });

  it('keeps the card under the top line and above the bottom edge', () => {
    const top = at(WIDE, 700, 20);
    expect(top.y).toBe(CARD_TOP);
    expect(top.tail).toBe(TAIL_INSET);
    expectInside(WIDE, top);
    const bottom = at(WIDE, 700, 880);
    expect(bottom.y).toBe(900 - CARD.h - CARD_EDGE);
    expect(bottom.tail).toBe(CARD.h - TAIL_INSET);
    expectInside(WIDE, bottom);
  });

  it('keeps the card inside at the left edge and with the head off screen', () => {
    expectInside(WIDE, at(WIDE, 5, 450));
    expectInside(WIDE, at(WIDE, -200, -100));
  });
});

describe('placeCard at 390 by 844', () => {
  it('puts the card over the head, with the tail at the head', () => {
    const p = at(TALL, 195, 500);
    expect(p).toEqual({ x: 195 - CARD.w / 2, y: 500 - CARD.h - 34, side: 'above', tail: 115 });
    expectInside(TALL, p);
  });

  it('puts the card under the feet when the top has no room', () => {
    const p = at(TALL, 195, 200);
    expect(p.side).toBe('below');
    expect(p.y).toBe(200 + 80 + 34);
    expectInside(TALL, p);
  });

  it('keeps the card inside at the left and the right edge, and the tail near the head', () => {
    const left = at(TALL, 20, 500);
    expect(left.x).toBe(CARD_EDGE);
    expect(left.tail).toBe(TAIL_INSET);
    expectInside(TALL, left);
    const right = at(TALL, 380, 500);
    expect(right.x).toBe(390 - CARD.w - CARD_EDGE);
    expect(right.tail).toBe(CARD.w - TAIL_INSET);
    expectInside(TALL, right);
  });

  it('keeps the card above the bottom edge when the feet are low', () => {
    const p = at(TALL, 195, 260);
    expect(p.side).toBe('below');
    expectInside(TALL, p);
    expectInside(TALL, at(TALL, 195, 830));
  });
});
