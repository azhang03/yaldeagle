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

/** The starter set and the stickers Yaldidi asked for. */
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
  bagel: {
    name: 'Bacon, egg and cheese bagel sticker',
    draw: `<g stroke-linejoin="round" stroke-linecap="round">
      <path fill="white" stroke="white" stroke-width="3.5" d="M2.4 21.5Q2.4 20 4 19l-.8-4.3 2.3-.5C3.5 3.5 12 3.6 16 3.6s12.4.6 10.5 10.1l2.4.3-.6 5q1.3 1 1.3 2.5c0 4-5 6.7-13.6 6.7S2.4 25.5 2.4 21.5Z"/>
      <path fill="#c3d7dc" stroke="#51606a" stroke-width=".75" d="M2.4 21.5a13.6 5.5 0 0 1 27.2 0c0 4-5 6.7-13.6 6.7S2.4 25.5 2.4 21.5Z"/>
      <ellipse cx="16" cy="21.25" rx="13.55" ry="5.55" fill="white" stroke="#51606a" stroke-width=".7"/>
      <ellipse cx="16" cy="21.55" rx="10.8" ry="3.8" fill="#d5e2e4"/>
      <path fill="#c06726" stroke="#693119" stroke-width=".85" d="M5.4 17.7h21.2v2.6c0 5.4-20.1 5.5-21.2.5Z"/>
      <path fill="#f5a341" d="M6 19h19.6c.2 4.3-17 5.2-19.6 1.3Z"/>
      <path fill="#ffd339" stroke="#9a4b12" stroke-width=".7" d="m4.2 17.8 12-4.5 11.3 4.2-4.3 2.7-3.2-.1-6 2.9-4.8-3.1Z"/>
      <g transform="translate(16 16.5) rotate(-5)">
        <path fill="#c73627" stroke="#752217" stroke-width=".7" d="M-12.8-1.65q2.2 1.4 4.5.1t4.5.05Q-1-.15 1-1.5t4.5.05q1.8 1.2 3.35.1t4 .1L12 1.8q-1.9-1.15-3.65 0t-4.1 0Q2 .55.2 1.8t-4.4 0q-1.8-1.3-4.2-.1t-4.7-.15Z"/>
        <path fill="none" stroke="#ffab87" stroke-width=".78" d="M-12.55-.1q2.05 1.3 4.3.1t4.25.05q2.6 1.4 4.75.1t4.1.05q2.1 1.2 3.8 0t3.5-.05"/>
      </g>
      <path fill="#fffdf0" stroke="#813517" stroke-width=".72" d="M5.6 12.2C3.2 14 4.3 16 7.2 16.3c2.3.2 2.5 1.9 5.5 1.4 2.8-.5 3.8 2.4 8.1 1.1s2.5-2.4 5-3.1q3.4-1.5.1-4Z"/>
      <path fill="#ffad04" stroke="#da6e0c" stroke-width=".45" d="M14.6 15.3c.7 3.4 7.3 3.7 8-.9l-3.2-1.7Z"/>
      <g transform="translate(15.6 9.55) rotate(3)">
        <path fill="#d46b24" stroke="#682f1c" stroke-width=".8" d="M-10.7 1.5C-10.7-2.9-6-5.4-.7-5.4 5.4-5.7 10.7-3.1 10.7 1.2 10.7 4.6 5.1 6 0 6-5.4 6-10.7 4.4-10.7 1.5Z"/>
        <path fill="#f5a53c" d="M-10.15.65C-9.7-3.35-4.6-5.1.2-5 5.1-5 9.45-3 9.85-.1 10 2.5 5.3 4.4-.1 4.4-5.7 4.4-10 2.75-10.15.65Z"/>
        <path d="M-9.4-.85Q-7.4-4.65-.15-4.65 4-4.65 6.3-3.1 2-4.15-.2-3.45-6.4-3.2-9.4-.85" fill="#ffcc64"/>
        <path d="M-3-.35C-2.6-2.25 2.25-2.7 3.2-.65 3.45.5 1.3.9-.1.9-1.6.9-3.15.45-3-.35" fill="#823716"/>
        <path d="M-2.8.2Q-.2-1.2 2.95.1 2.3.9 0 .95T-2.8.2" fill="#ffdda0"/>
        <path d="M-7-.8l1-.7m1.7-1 .95.2m4.2-1.2 1 .25m3 1.6 .8.6m-7.3 3.8 1-.15m-5.55-.6 .9.35m8.9-.5 .75-.55m2.6-.75 .45-.4" fill="none" stroke="#fff1bb" stroke-width=".77"/>
      </g>
    </g>`,
  },
  cake: {
    name: 'Birthday cake sticker',
    draw: `<g stroke-linejoin="round" stroke-linecap="round">
      <path fill="white" stroke="white" stroke-width="3.5" d="M16 1.9 17.8 4.6V11h-3.6V4.6ZM19 12l2-3.4 2.2-1.2.2 4.6ZM6.8 13.2a9.2 3.3 0 0 1 18.4 0v9H6.8ZM2.4 22.7a13.6 5.4 0 0 1 27.2 0c0 3.7-5 6-13.6 6s-13.6-2.3-13.6-6Z"/>
      <path fill="#c3d7dc" stroke="#51606a" stroke-width=".75" d="M2.4 22.7a13.6 5.4 0 0 1 27.2 0c0 3.7-5 6-13.6 6s-13.6-2.3-13.6-6Z"/>
      <ellipse cx="16" cy="22.5" rx="13.55" ry="5.2" fill="white" stroke="#51606a" stroke-width=".7"/>
      <ellipse cx="16" cy="22.8" rx="11" ry="3.7" fill="#d5e2e4"/>
      <path fill="#eba94f" stroke="#7d4520" stroke-width=".8" d="M7.1 13.4v8.3a8.9 3.1 0 0 0 17.8 0v-8.3Z"/>
      <path fill="none" stroke="#fff3d6" stroke-width="1.1" d="M7.8 20.3a8.3 2.9 0 0 0 16.4 0"/>
      <path fill="#fffdf6" stroke="#7d5a4a" stroke-width=".75" d="M6.8 13.2a9.2 3.3 0 0 1 18.4 0v2.5c0 1.6-2.2 1.7-2.4.3-.2-.7-1-.6-1.1.1v1.6c-.1 1.6-2.5 1.7-2.7.1-.1-.9-1.4-.9-1.6-.1-.3 1.3-2.4 1.3-2.6 0-.2-.9-1.4-.9-1.6 0v1c-.2 1.5-2.4 1.3-2.5-.2v-2.1c-.2-.9-1.2-1-1.5-.4-.4 1.1-2.4.9-2.4-.7Z"/>
      <path fill="none" stroke="#dccfc8" stroke-width=".8" d="M8 13.8c1.4 1.7 4.4 2.3 8 2.3s6.6-.6 8-2.3"/>
      <path fill="#4fb0dc" stroke="#235a78" stroke-width=".7" d="M14.6 6.6h2.8v6.6q-1.4.7-2.8 0Z"/>
      <path fill="none" stroke="#e9f8ff" stroke-width=".95" d="m15.1 9 1.8-1.1m-1.8 3.4 1.8-1.1m-1.8 3.2 1.8-1.1"/>
      <path fill="#ffab1f" stroke="#c9560c" stroke-width=".65" d="M16 1.7c2 2 2.2 4.4 0 4.7-2.2-.3-2-2.7 0-4.7Z"/>
      <path fill="#fff2a8" d="M16 3.7c.9 1 .9 2 0 2.1-.9-.1-.9-1.1 0-2.1Z"/>
      <path fill="none" stroke="#4c7a35" stroke-width=".85" d="M21 10.4q.2-2.2 2-3"/>
      <circle cx="21" cy="12.1" r="2.1" fill="#e0273a" stroke="#84121f" stroke-width=".7"/>
      <path fill="none" stroke="#ffc2c6" stroke-width=".7" d="M19.9 11.7q.2-.7.9-.8"/>
    </g>`,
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
