// The place of the status card beside the eagle on the screen. No DOM, no Three.js.

/** The gap between the card and the screen edge (px). */
export const CARD_EDGE = 10;
/** The card stays under this line, so it does not cover the view toggle (px). */
export const CARD_TOP = 56;
/** The gap between the eagle and the card on a wide screen (px), added to a part of its span. */
const SIDE_GAP = 34;
/** The gap over the head or under the feet on a tall screen (px). */
const ABOVE_GAP = 34;
/** The tail stays this far from a corner of the card (px). */
export const TAIL_INSET = 14;

export interface ScreenPoint {
  x: number;
  y: number;
}

/** Where the card is from the eagle. The tail of the card points back at the eagle. */
export type CardSide = 'right' | 'left' | 'above' | 'below';

export interface CardPlace {
  /** The top left corner of the card (px). */
  x: number;
  y: number;
  side: CardSide;
  /** The place of the tail along the card's edge: from the top for a side, from the left else. */
  tail: number;
}

/** The height of the eagle on screen (px), at least 30. It grows with the zoom. */
export function eagleSpan(head: ScreenPoint, feet: ScreenPoint): number {
  return Math.max(30, feet.y - head.y);
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);

/**
 * The place of a card of the size `card` for the eagle's head and feet on a screen of the size
 * `view`. On a wide screen the card is at the right of the head, or at the left when the right has
 * no room. On a tall screen it is over the head, or under the feet when the top has no room. The
 * card stays inside the screen and under the top line, and the tail stays inside its limits.
 */
export function placeCard(
  view: { width: number; height: number },
  head: ScreenPoint,
  feet: ScreenPoint,
  card: { w: number; h: number },
): CardPlace {
  const { width, height } = view;
  const { w, h } = card;
  if (width >= height) {
    const reach = eagleSpan(head, feet) * 0.4 + SIDE_GAP;
    const side = head.x + reach + w <= width - CARD_EDGE ? 'right' : 'left';
    const x = clamp(
      side === 'right' ? head.x + reach : head.x - reach - w,
      CARD_EDGE,
      width - w - CARD_EDGE,
    );
    const y = clamp(head.y - 44, CARD_TOP, height - h - CARD_EDGE);
    return { x, y, side, tail: clamp(head.y + 6 - y, TAIL_INSET, h - TAIL_INSET) };
  }
  const side = head.y - h - ABOVE_GAP >= CARD_TOP ? 'above' : 'below';
  const y = clamp(
    side === 'above' ? head.y - h - ABOVE_GAP : feet.y + ABOVE_GAP,
    CARD_TOP,
    height - h - CARD_EDGE,
  );
  const x = clamp(head.x - w / 2, CARD_EDGE, width - w - CARD_EDGE);
  return { x, y, side, tail: clamp(head.x - x, TAIL_INSET, w - TAIL_INSET) };
}
