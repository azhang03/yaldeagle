// The stickers on the pinned notes of the corkboard, as inline SVG, one drawing for each ID. The
// markup is the site's own: no text from the board file goes into it. An ID that the site does
// not know draws the plain fallback sticker, so its label can still be reached. A new sticker is
// a new entry in STICKERS (F8). No DOM, no Three.js.

/** The white cut edge under each drawing, like a real sticker. */
const EDGE = 'fill="#fff" stroke="#fff" stroke-width="4.5" stroke-linejoin="round"';

function starPath(cx: number, cy: number, outer: number, inner: number): string {
  const points: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? inner : outer;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    points.push(`${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`);
  }
  return `M${points.join(' L')} Z`;
}

const STAR = starPath(16, 17, 13.5, 6);
const HEART =
  'M16 27.5 C 6.5 21 3 15 5.5 9.8 C 8 5 13.6 5.3 16 9.6 C 18.4 5.3 24 5 26.5 9.8 C 29 15 25.5 21 16 27.5 Z';
const FEATHER = 'M25.5 3.5 C 15 5.5 8.5 13 7.5 24.5 L 9.5 26.5 C 19.5 24 27 16 25.5 3.5 Z';
const HAT_DOME = 'M6.5 21 C 6.5 12.5 10.5 7.5 16 7.5 C 21.5 7.5 25.5 12.5 25.5 21 Z';

interface Sticker {
  /** What the sticker shows, for a screen reader. */
  readonly name: string;
  /** The SVG body in a 32 by 32 box. */
  readonly draw: string;
}

/** The starter set. */
const STICKERS: Readonly<Record<string, Sticker>> = {
  star: {
    name: 'Star sticker',
    draw: `<path d="${STAR}" ${EDGE}/><path d="${STAR}" fill="#f6c431" stroke="#d99c12" stroke-width="1.2" stroke-linejoin="round"/><path d="M12.5 12.5 L15 9.5" stroke="#fff6cf" stroke-width="1.8" stroke-linecap="round"/>`,
  },
  heart: {
    name: 'Heart sticker',
    draw: `<path d="${HEART}" ${EDGE}/><path d="${HEART}" fill="#ef5b6e" stroke="#c8394d" stroke-width="1.2" stroke-linejoin="round"/><path d="M9 11.5 C 9.6 9.8 11 9 12.4 9.2" stroke="#ffd3d9" stroke-width="1.8" fill="none" stroke-linecap="round"/>`,
  },
  feather: {
    name: 'Feather sticker',
    draw: `<path d="${FEATHER}" ${EDGE}/><path d="${FEATHER}" fill="#f2efe7" stroke="#8a6a4a" stroke-width="1.1" stroke-linejoin="round"/><path d="M25.5 3.5 C 22 4.4 19 6 17 8 L 22.6 11.4 C 24.6 9 25.6 6.4 25.5 3.5 Z" fill="#55341d"/><path d="M13 13.5 L 17.5 17 M11 17.5 L 15 20.5" stroke="#c9b89c" stroke-width="1.1" stroke-linecap="round"/><path d="M6 28 L 23.5 6" stroke="#55341d" stroke-width="1.5" stroke-linecap="round"/>`,
  },
  'hard-hat': {
    name: 'Hard hat sticker',
    draw: `<path d="${HAT_DOME} M3 20 H29 V25 H3 Z" ${EDGE}/><path d="${HAT_DOME}" fill="#f6c431" stroke="#d99c12" stroke-width="1.1"/><rect x="14" y="7.6" width="4" height="13.4" fill="#e0a91c"/><rect x="3" y="20" width="26" height="5" rx="1.6" fill="#e0a91c" stroke="#c88d10" stroke-width="1"/><path d="M9.5 16 C 9.8 13.4 11 11.4 12.6 10.4" stroke="#fff1bd" stroke-width="1.8" fill="none" stroke-linecap="round"/>`,
  },
};

/** The plain sticker for an ID that the site does not know: a round kraft dot. */
const FALLBACK: Sticker = {
  name: 'Sticker',
  draw: `<circle cx="16" cy="16" r="12.5" ${EDGE}/><circle cx="16" cy="16" r="12.5" fill="#d9b98c" stroke="#a8814f" stroke-width="1.2"/><circle cx="16" cy="16" r="5" fill="#f3e3c2"/><path d="M10.5 11 C 11.5 9.4 13 8.6 14.6 8.4" stroke="#f7ead0" stroke-width="1.8" fill="none" stroke-linecap="round"/>`,
};

/** True when the site has a drawing for the ID. */
export function knownSticker(id: string): boolean {
  return Object.hasOwn(STICKERS, id);
}

/** The sticker of an ID: its name and its SVG markup. An unknown ID gives the fallback. */
export function sticker(id: string): { name: string; svg: string } {
  const s = knownSticker(id) ? (STICKERS[id] ?? FALLBACK) : FALLBACK;
  return {
    name: s.name,
    svg: `<svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true" focusable="false">${s.draw}</svg>`,
  };
}
