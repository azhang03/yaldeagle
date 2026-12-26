// The card beside a character after a tap: a pilot license for the two leads, a boarding pass for
// the other living, a prisoner card for Peerless, and a luggage tag on a toe for the dead. The
// frames and the pictures are here. The values come from card-content.ts, and update() writes only
// the parts that changed.
import './cards.css';
import type { Model } from '../data/model';
import {
  INMATE,
  LEAD_ABOUT,
  LEAD_NAME,
  PASSES,
  TAGS,
  cardParts,
  isLead,
  isPass,
  isTag,
  type Both,
  type HudContext,
  type LeadId,
  type PassId,
  type Subject,
} from './card-content';

export type { HudContext, Subject } from './card-content';

export interface Card {
  readonly root: HTMLElement;
  show(subject: Subject): void;
  /** Writes the values at the play time. null: there is no feed yet. `drill`: see drill.ts. */
  update(ctx: HudContext | null, drill?: boolean): void;
  /** The place of the open card in the host, in px. null: no card is open. */
  measure(): { left: number; top: number; width: number; height: number } | null;
  hide(): void;
}

type Box = readonly [x: number, y: number, w: number, h: number, fill: string];
const boxes = (list: readonly Box[]): string =>
  list
    .map(([x, y, w, h, c]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`)
    .join('');
const picture = (w: number, h: number, inner: string, cls = 'ya-art'): string =>
  `<svg class="${cls}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${inner}</svg>`;

const HAIR = '#3a2316';
const SKIN = '#e7b694';
const FUR = '#94551f';
const PHOTO: Readonly<Record<LeadId, string>> = {
  michael: picture(
    100,
    120,
    boxes([
      [0, 0, 100, 120, '#b7cfe4'],
      [0, 78, 100, 42, '#a6c0d7'],
      [8, 100, 84, 20, '#cfd2d7'],
      [38, 88, 24, 15, '#1f4b9a'],
      [41, 86, 18, 12, '#d79f7c'],
      [30, 103, 3, 17, '#2b3350'],
      [67, 103, 3, 17, '#2b3350'],
      [38, 111, 24, 3, '#1f4b9a'],
      [44, 107, 6, 4, '#1f4b9a'],
      [27, 32, 46, 58, SKIN],
      [21, 52, 7, 14, '#d79f7c'],
      [72, 52, 7, 14, '#d79f7c'],
      [20, 14, 60, 22, HAIR],
      [14, 22, 14, 28, HAIR],
      [72, 22, 14, 28, HAIR],
      [26, 7, 14, 10, HAIR],
      [44, 4, 16, 12, HAIR],
      [62, 8, 13, 10, HAIR],
      [30, 34, 10, 5, HAIR],
      [52, 34, 12, 4, HAIR],
      [24, 12, 9, 6, '#5d3b26'],
      [47, 8, 9, 6, '#5d3b26'],
      [66, 16, 9, 6, '#5d3b26'],
      [17, 28, 6, 8, '#5d3b26'],
      [36, 19, 8, 6, '#5d3b26'],
      [32, 42, 13, 4, HAIR],
      [55, 42, 13, 4, HAIR],
      [32, 49, 14, 12, '#fff'],
      [54, 49, 14, 12, '#fff'],
      [37, 51, 7, 8, '#6b3f22'],
      [57, 51, 7, 8, '#6b3f22'],
      [39, 53, 3, 4, '#160c06'],
      [59, 53, 3, 4, '#160c06'],
      [46, 58, 8, 10, '#d79f7c'],
      [36, 69, 28, 3, '#5a3a28'],
      [33, 73, 34, 14, '#5c1420'],
      [35, 73, 30, 5, '#fff'],
      [42, 82, 16, 5, '#e2757e'],
    ]),
  ),
  // The bear stands much too close to the camera, so the face does not fit.
  freddy: picture(
    100,
    120,
    boxes([[0, 0, 100, 120, '#b7cfe4']]) +
      `<g transform="rotate(-7 50 60)">${boxes([
        [94, -4, 24, 26, '#7a4417'],
        [-14, 6, 128, 130, FUR],
        [-14, 6, 128, 5, '#a8652a'],
        [-4, -12, 108, 20, '#17161e'],
        [-4, 2, 108, 3, '#33313f'],
        [8, 16, 34, 8, '#1a110b'],
        [58, 16, 34, 8, '#1a110b'],
        [4, 28, 40, 31, '#1a110b'],
        [56, 28, 40, 31, '#1a110b'],
        [9, 32, 30, 24, '#eef5f9'],
        [61, 32, 30, 24, '#eef5f9'],
        [20, 34, 15, 19, '#3f93dc'],
        [65, 34, 15, 19, '#3f93dc'],
        [24, 39, 7, 9, '#0b1420'],
        [69, 39, 7, 9, '#0b1420'],
        [21, 35, 5, 5, '#fff'],
        [66, 35, 5, 5, '#fff'],
        [-4, 66, 108, 26, '#c5843f'],
        [34, 57, 32, 16, '#120e0d'],
        [38, 59, 10, 4, '#4b4648'],
        [10, 74, 4, 4, '#7a4417'],
        [20, 80, 4, 4, '#7a4417'],
        [76, 80, 4, 4, '#7a4417'],
        [87, 74, 4, 4, '#7a4417'],
        [0, 90, 100, 21, '#1c0f08'],
        [2, 90, 14, 13, '#f3ecd6'],
        [18, 90, 14, 13, '#f3ecd6'],
        [34, 90, 14, 13, '#f3ecd6'],
        [50, 90, 14, 13, '#f3ecd6'],
        [66, 90, 14, 13, '#f3ecd6'],
        [82, 90, 14, 13, '#f3ecd6'],
        [-4, 111, 108, 30, '#b27232'],
      ])}</g>`,
  ),
};

const BONE = '#dfe7ee';
const DARK = '#26303a';
const monkey = (x: number, eyes: boolean, tools: readonly Box[]): Box[] => {
  const all: Box[] = [
    [7, 6, 5, 5, '#a04a1c'],
    [-3, 18, 5, 9, '#7d3512'],
    [16, 18, 5, 9, '#7d3512'],
    [-2, 20, 3, 5, '#f0b987'],
    [17, 20, 3, 5, '#f0b987'],
    [1, 34, 16, 4, '#8f3f17'],
    [-2, 38, 22, 14, '#8f3f17'],
    [0, 52, 18, 4, '#8f3f17'],
    [4, 35, 10, 2, '#f7c697'],
    [2, 37, 14, 16, '#f7c697'],
    [0, 11, 18, 23, '#8f3f17'],
    [3, 16, 12, 9, '#f0b987'],
    [1, 23, 16, 9, '#f7c697'],
    [7, 23, 4, 2, '#c9501f'],
  ];
  if (eyes) all.push([4, 17, 3, 5, '#0d0b0d'], [11, 17, 3, 5, '#0d0b0d']);
  return [...all, ...tools].map(([dx, y, w, h, c]): Box => [x + dx, y, w, h, c]);
};
const PICTURE: Readonly<Record<PassId, string>> = {
  dragon: picture(
    64,
    60,
    boxes([
      [17, 4, 22, 17, BONE],
      [3, 11, 20, 11, BONE],
      [21, 9, 5, 6, DARK],
      [30, 7, 5, 6, DARK],
      [5, 13, 3, 3, DARK],
      [4, 22, 3, 5, BONE],
      [10, 22, 3, 5, BONE],
      [16, 22, 3, 5, BONE],
      [6, 35, 22, 5, BONE],
      [7, 31, 3, 4, BONE],
      [13, 31, 3, 4, BONE],
      [23, 20, 6, 20, BONE],
      [28, 18, 10, 30, BONE],
      [30, 45, 26, 11, BONE],
      [48, 17, 9, 32, BONE],
      [53, 9, 8, 11, BONE],
      [38, 53, 18, 3, '#aebccb'],
      [28, 24, 3, 24, '#aebccb'],
    ]),
  ),
  camel: picture(
    64,
    60,
    boxes([
      [28, 14, 22, 8, '#a3a6ac'],
      [24, 21, 32, 10, '#a3a6ac'],
      [18, 29, 42, 13, '#93969d'],
      [16, 22, 9, 18, '#a3a6ac'],
      [58, 30, 4, 14, '#83868d'],
      [20, 42, 6, 15, '#83868d'],
      [29, 42, 6, 15, '#93969d'],
      [44, 42, 6, 15, '#83868d'],
      [53, 42, 6, 15, '#93969d'],
      [2, 4, 32, 17, BONE],
      [6, 21, 8, 5, BONE],
      [21, 21, 8, 5, BONE],
      [6, 9, 9, 7, DARK],
      [21, 9, 9, 7, DARK],
      [15, 17, 6, 2, DARK],
    ]),
  ),
  monkeys: picture(
    76,
    60,
    boxes([
      ...monkey(5, false, [
        [-1, 16, 20, 7, '#f5302b'],
        [-3, 12, 4, 5, '#f5302b'],
        [-5, 9, 3, 4, '#f5302b'],
        [5, 27, 8, 3, '#fff'],
        [-3, 42, 7, 7, '#fff'],
        [8, 44, 7, 7, '#fff'],
      ]),
      ...monkey(29, true, [
        [0, 8, 18, 3, '#20232b'],
        [-2, 10, 3, 7, '#20232b'],
        [17, 10, 3, 7, '#20232b'],
        [-4, 16, 5, 11, '#ffc81f'],
        [17, 16, 5, 11, '#ffc81f'],
        [6, 28, 6, 1, '#7a3216'],
        [5, 27, 1, 1, '#7a3216'],
        [12, 27, 1, 1, '#7a3216'],
        [-2, 44, 7, 7, '#fff'],
        [13, 44, 7, 7, '#fff'],
      ]),
      ...monkey(53, true, [
        [0, 23, 5, 2, '#2f9dff'],
        [13, 23, 5, 2, '#2f9dff'],
        [3.25, 25, 5, 2, '#2f9dff'],
        [9.75, 25, 5, 2, '#2f9dff'],
        [6.5, 27, 5, 2, '#2f9dff'],
        [3.25, 29, 5, 2, '#2f9dff'],
        [9.75, 29, 5, 2, '#2f9dff'],
        [0, 31, 5, 2, '#2f9dff'],
        [13, 31, 5, 2, '#2f9dff'],
        [-4, 37, 7, 7, '#fff'],
        [15, 37, 7, 7, '#fff'],
      ]),
    ]),
  ),
  jensen: picture(
    64,
    60,
    boxes([
      [2, 6, 14, 54, '#2a303b'],
      [4, 10, 4, 3, '#46e07c'],
      [10, 10, 4, 3, '#ffa32b'],
      [4, 18, 4, 3, '#46e07c'],
      [10, 18, 4, 3, '#46e07c'],
      [4, 26, 4, 3, '#ffa32b'],
      [22, 4, 24, 9, '#c9ced6'],
      [20, 8, 5, 9, '#aeb4be'],
      [43, 8, 5, 9, '#aeb4be'],
      [23, 11, 22, 21, '#e8b98f'],
      [24, 17, 9, 6, '#dfeaf2'],
      [35, 17, 9, 6, '#dfeaf2'],
      [33, 19, 2, 1, '#6d737c'],
      [27, 19, 3, 3, DARK],
      [38, 19, 3, 3, DARK],
      [28, 26, 12, 3, '#fff'],
      [16, 33, 36, 27, '#15171c'],
      [20, 34, 5, 12, '#3a3f49'],
      [43, 34, 5, 12, '#3a3f49'],
      [30, 33, 8, 27, '#24272e'],
      [33, 36, 1, 24, '#aeb4be'],
      [44, 34, 19, 12, '#1d2229'],
      [44, 34, 19, 2, '#7bd13a'],
      [46, 38, 6, 6, '#59606c'],
      [55, 38, 6, 6, '#59606c'],
    ]),
  ),
  beast: picture(
    64,
    60,
    boxes([
      [3, 44, 18, 6, '#4fae62'],
      [3, 51, 18, 6, '#3f9a53'],
      [6, 37, 13, 6, '#5cc071'],
      [44, 44, 18, 6, '#4fae62'],
      [44, 51, 18, 6, '#3f9a53'],
      [46, 37, 13, 6, '#5cc071'],
      [48, 30, 10, 6, '#4fae62'],
      [10, 37, 3, 20, '#fff3d0'],
      [51, 30, 3, 27, '#fff3d0'],
      [20, 3, 24, 9, '#6b4427'],
      [18, 7, 8, 7, '#6b4427'],
      [21, 9, 22, 23, '#f0c09a'],
      [24, 15, 6, 6, '#fff'],
      [34, 15, 6, 6, '#fff'],
      [26, 16, 3, 4, '#2b5f8f'],
      [35, 16, 3, 4, '#2b5f8f'],
      [21, 24, 22, 9, '#7a5030'],
      [25, 24, 14, 6, '#fff'],
      [27, 28, 10, 3, '#a33b3b'],
      [17, 33, 30, 27, '#53b7ee'],
      [17, 43, 30, 5, '#ff6fae'],
      [27, 33, 10, 4, '#3d9bd0'],
    ]),
  ),
  moai: picture(
    64,
    60,
    boxes([
      [8, 22, 48, 36, '#31588f'],
      [18, 2, 28, 46, '#8d9195'],
      [18, 2, 28, 6, '#a4a8ab'],
      [16, 14, 32, 7, '#767a7f'],
      [20, 21, 9, 4, '#33373b'],
      [35, 21, 9, 4, '#33373b'],
      [28, 18, 8, 17, '#a4a8ab'],
      [24, 39, 16, 3, '#54585c'],
      [14, 20, 5, 18, '#7d8185'],
      [45, 20, 5, 18, '#7d8185'],
      [8, 48, 48, 5, '#d9dde1'],
      [28, 46, 9, 9, '#e8b437'],
    ]),
  ),
};

/** The wall of the police photos: a line for each 10 cm. */
const WALL: readonly Box[] = [
  [0, 0, 60, 76, '#cdd6d0'],
  ...[8, 20, 32, 44, 56, 68].map((y, i): Box => [0, y, i % 2 ? 5 : 60, 1, '#9fada4']),
];
const NIGHT = '#14131b';
const PALE = '#eaded6';
const COAT = '#262330';
const GOLD = '#d2a43c';
/** The two police photos: the man with his number, and his hand luggage. */
const MUGS = {
  man: picture(
    60,
    76,
    boxes([
      ...WALL,
      [17, 11, 26, 8, NIGHT],
      [15, 15, 30, 25, NIGHT],
      [14, 21, 3, 20, NIGHT],
      [43, 21, 3, 18, NIGHT],
      [13, 14, 2, 2, NIGHT],
      [45, 16, 2, 2, NIGHT],
      [20, 20, 20, 18, PALE],
      [20, 19, 20, 4, NIGHT],
      [20, 23, 4, 4, NIGHT],
      [28, 21, 3, 12, NIGHT],
      [37, 23, 3, 6, NIGHT],
      [22, 27, 6, 4, '#000'],
      [32, 27, 6, 4, '#000'],
      [22, 32, 6, 1, '#b9978f'],
      [32, 32, 6, 1, '#b9978f'],
      [27, 35, 6, 1, '#8a5a58'],
      [26, 38, 8, 4, PALE],
      [6, 44, 48, 32, COAT],
      [11, 41, 38, 4, COAT],
      [25, 41, 10, 20, '#e6e1d4'],
      [23, 40, 2, 24, '#4a4458'],
      [35, 40, 2, 24, '#4a4458'],
      // He holds the plate with his number.
      [12, 55, 36, 15, '#fbfaf3'],
      [12, 55, 36, 2, '#5b6660'],
      [9, 59, 5, 7, PALE],
      [46, 59, 5, 7, PALE],
    ]) +
      `<text x="30" y="68" text-anchor="middle" font-size="11" font-weight="800" fill="${NIGHT}">${INMATE.number}</text>`,
  ),
  sword: picture(
    60,
    76,
    boxes([
      ...WALL,
      [27, 3, 6, 3, '#8d8468'],
      [27, 6, 6, 16, NIGHT],
      [29, 8, 2, 2, GOLD],
      [29, 12, 2, 2, GOLD],
      [29, 16, 2, 2, GOLD],
      [20, 22, 20, 3, GOLD],
      [17, 23, 26, 1, GOLD],
      [22, 21, 16, 5, GOLD],
      [23, 23, 3, 1, '#7d5f1c'],
      [34, 23, 3, 1, '#7d5f1c'],
      [27, 26, 6, 38, '#2a1418'],
      [28, 26, 1, 38, '#5a2c30'],
      [27, 30, 6, 2, '#4a4458'],
      [27, 64, 6, 3, '#b88f2e'],
      // The luggage label.
      [33, 34, 6, 1, '#6f756f'],
      [38, 32, 17, 12, '#fbfaf3'],
      [38, 32, 17, 3, '#1f63c4'],
      [41, 38, 11, 1, '#5b6660'],
      [41, 41, 7, 1, '#5b6660'],
    ]),
  ),
};

const EAGLE = picture(
  24,
  20,
  boxes([
    [4, 2, 13, 13, '#fff'],
    [16, 7, 7, 5, '#ffb02e'],
    [11, 6, 3, 3, '#1b2a44'],
    [2, 13, 13, 5, '#fff'],
  ]),
  'ya-eagle',
);
const PLANE = picture(
  56,
  26,
  boxes([
    [8, 9, 38, 9, '#2f76d8'],
    [46, 11, 5, 6, '#2f76d8'],
    [8, 16, 38, 2, '#174a94'],
    [4, 1, 8, 13, '#f0a21c'],
    [1, 11, 10, 3, '#f0a21c'],
    [41, 10, 6, 3, '#d6ecff'],
    [17, 11, 3, 3, '#d6ecff'],
    [23, 11, 3, 3, '#d6ecff'],
    [29, 11, 3, 3, '#d6ecff'],
    [35, 11, 3, 3, '#d6ecff'],
    [19, 16, 15, 4, '#f0a21c'],
    [16, 20, 12, 4, '#f0a21c'],
  ]),
  'ya-route-plane',
);
/** The dead wear the tag on a grey toe. */
const TOE = picture(
  120,
  74,
  `${boxes([
    [35, 0, 50, 26, '#6f757c'],
    [30, 18, 60, 20, '#7d838a'],
    [30, 36, 18, 16, '#868c93'],
    [50, 36, 9, 12, '#7d838a'],
    [61, 36, 8, 11, '#7d838a'],
    [71, 36, 8, 9, '#7d838a'],
    [81, 36, 8, 7, '#7d838a'],
    [33, 45, 12, 6, '#a4aab0'],
  ])}<path d="M29 42h20M39 43 60 74" fill="none" stroke="#d8c08a" stroke-width="2.5"/>`,
  'ya-toe',
);

/** The same bars for the same name each time. They stand for nothing. */
function barcode(name: string): string {
  let seed = 7;
  for (const c of name) seed = (seed * 31 + (c.codePointAt(0) ?? 0)) % 99_991;
  const out: Box[] = [];
  for (let x = 0; x < 116;) {
    seed = (seed * 137 + 41) % 99_991;
    const w = 1 + (seed % 4);
    out.push([x, 0, w, 40, '#20242c']);
    x += w + 1 + ((seed >> 3) % 3);
  }
  return `<svg class="ya-barcode" viewBox="0 0 120 40" preserveAspectRatio="none" aria-hidden="true">${boxes(out)}</svg>`;
}

const slot = (name: string, tag = 'div'): string => `<${tag} data-slot="${name}"></${tag}>`;

function licenseHTML(id: LeadId): string {
  return `<article class="ya-license">
    <header class="ya-id">
      <div class="ya-id-band">${EAGLE}<b>YALDAIR</b><span>· PILOT LICENSE</span></div>
      <div class="ya-id-photo">${PHOTO[id]}</div>
      <dl>
        <div class="ya-id-name"><dt>Name</dt><dd>${LEAD_NAME[id]}</dd></div>
        <div class="ya-id-flies"><dt>Flies:</dt>${slot('flies', 'dd')}</div>
        <div class="ya-id-can"><dt>Can do</dt><dd><i class="ya-yes">Takeoff</i><i class="ya-yes">Snacks</i><i class="ya-no">Landing</i></dd></div>
      </dl>
      <div class="ya-suspended">SUSPENDED</div>
      <p class="ya-about">${LEAD_ABOUT[id]}</p>
    </header>
    <div class="ya-log">
      <p class="ya-news" data-slot="news"></p>
      ${slot('state')}${slot('job')}${slot('progress')}${slot('gates')}${slot('tiles')}${slot('stamps')}
      <details class="ya-more"><summary>More dials</summary>${slot('more')}</details>
    </div>
  </article>`;
}

function passHTML(id: PassId): string {
  const p = PASSES[id];
  const port = ([code, place]: readonly [string, string]): string =>
    `<div><b>${code}</b><small>${place}</small></div>`;
  return `<article class="ya-pass">
    <div class="ya-pass-main">
      <header>${EAGLE}<b>YaldAir</b><span>BOARDING PASS</span></header>
      <div class="ya-pass-who">${PICTURE[id]}<div><span>Passenger</span><b>${p.name}</b></div></div>
      <p class="ya-about">${p.about}</p>
      <div class="ya-pass-route">${port(p.from)}${PLANE}${port(p.to)}</div>
      <dl><div><dt>Seat</dt><dd>${p.seat}</dd></div><div><dt>Gate</dt><dd>${p.gate}</dd></div></dl>
      <p class="ya-news" data-slot="news"></p>
      <div class="ya-pass-body" data-slot="body"></div>
      <p class="ya-quip">${p.joke}</p>
    </div>
    <aside class="ya-stub" aria-hidden="true"><b>${p.from[0]}</b><i>to</i><b>${p.to[0]}</b><div>${barcode(p.name)}</div><span>${p.name}</span></aside>
  </article>`;
}

function inmateHTML(): string {
  const { name, nameJa, number, about, facts, charges, more } = INMATE;
  // A reader hears the English. The Japanese says the same.
  const ja = (text: string): string => `<i lang="ja" aria-hidden="true">${text}</i>`;
  const words = ([a, b]: Both): string => `${ja(a)} ${b}`;
  const mug = (art: string, title: Both): string =>
    `<figure>${art}<figcaption>${words(title)}</figcaption></figure>`;
  return `<article class="ya-inmate">
    <div class="ya-inmate-spine" lang="ja" aria-hidden="true">被収容者身分証</div>
    <div class="ya-inmate-main">
      <header><b>PRISONER ID</b><span>${words(['空港留置場', 'Airport jail'])}</span></header>
      <div class="ya-inmate-who">
        ${mug(MUGS.man, ['本人', 'Him'])}${mug(MUGS.sword, ['手荷物', 'Bag'])}
        <dl>
          <div><dt>${words(['氏名', 'Name'])}</dt><dd>${name}${ja(nameJa)}</dd></div>
          <div><dt>${words(['番号', 'Prisoner no.'])}</dt><dd>${number}</dd></div>
        </dl>
        <div class="ya-inmate-stamp" data-slot="stamp"></div>
      </div>
      <p class="ya-about">${about}</p>
      <p class="ya-news" data-slot="news"></p>
      <div class="ya-pass-body" data-slot="body"></div>
      <h4>${words(['罪名', 'Charges'])}</h4>
      <ol>${charges.map((c) => `<li>${c}</li>`).join('')}</ol>
      <p class="ya-quip">${words(more)}</p>
      <dl class="ya-inmate-facts">${facts.map(([what, value]) => `<div><dt>${words(what)}</dt><dd>${value}</dd></div>`).join('')}</dl>
    </div>
  </article>`;
}

function tagHTML(id: keyof typeof TAGS): string {
  const g = TAGS[id];
  return `<article class="ya-toetag">${TOE}<div class="ya-tag"><i class="ya-hole" aria-hidden="true"></i>
    <span class="ya-tag-firm">YaldAir luggage</span><b class="ya-tag-code">${g.code}</b>
    <h3>${g.name}</h3><p class="ya-about">${g.was}</p><p><span>Final destination</span>${g.to}</p><p class="ya-tag-joke">${g.joke}</p>${barcode(g.name)}</div></article>`;
}

/** Makes the card in host. It is hidden until show(). */
export function createCard(host: HTMLElement, opts: { onClose(): void }): Card {
  const root = document.createElement('section');
  root.className = 'ya-cardbox';
  root.setAttribute('role', 'dialog');
  root.tabIndex = -1;
  root.hidden = true;
  root.innerHTML =
    '<button class="ya-card-x" type="button" aria-label="Close">✕</button><div class="ya-cardbox-in"></div>';
  host.append(root);
  const inner = root.querySelector<HTMLElement>('.ya-cardbox-in');
  const close = root.querySelector<HTMLElement>('.ya-card-x');
  if (!inner || !close) throw new Error('The card has no frame.');

  let subject: Subject | null = null;
  let places: { el: HTMLElement; name: string; html: string | null }[] = [];
  let ctx: HudContext | null = null;
  let drill = false;
  let shown: {
    model: Model | null;
    second: number;
    minute: number;
    old: boolean;
    drill: boolean;
  } | null = null;
  let box: ReturnType<Card['measure']> = null;
  let before: Element | null = null;

  // The card's own place, without the turn of its entry. It is read only when the size changes.
  const read = (): void => {
    box = root.hidden
      ? null
      : {
          left: root.offsetLeft,
          top: root.offsetTop,
          width: root.offsetWidth,
          height: root.offsetHeight,
        };
  };
  const sizes = new ResizeObserver(read);
  sizes.observe(root);
  sizes.observe(host);

  function write(): void {
    if (!subject) return;
    const next = {
      model: ctx?.model ?? null,
      second: Math.floor((ctx?.view.t ?? 0) / 1000),
      minute: Math.floor((ctx?.nowMs ?? 0) / 60_000),
      old: ctx?.old != null,
      drill,
    };
    if (
      shown &&
      shown.model === next.model &&
      shown.second === next.second &&
      shown.minute === next.minute &&
      shown.old === next.old &&
      shown.drill === next.drill
    ) {
      return;
    }
    shown = next;
    const parts = cardParts(subject, ctx, drill);
    for (const p of places) {
      const html = parts[p.name] ?? '';
      if (html === p.html) continue;
      p.html = html;
      p.el.innerHTML = html;
    }
  }

  function hide(): void {
    if (root.hidden) return;
    const inside = root.contains(document.activeElement);
    root.hidden = true;
    subject = null;
    box = null;
    document.removeEventListener('keydown', onKey);
    if (inside && before instanceof HTMLElement) {
      // The name tags are off during a visit. They come back with the next frame.
      const back = before;
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (root.hidden && document.activeElement === document.body) {
            back.focus({ preventScroll: true });
          }
        }),
      );
    }
    before = null;
  }
  function dismiss(): void {
    hide();
    opts.onClose();
  }
  function onKey(ev: KeyboardEvent): void {
    // Another view of the page can be on top, and an open panel takes the key first.
    if (ev.key !== 'Escape' || ev.defaultPrevented || host.dataset.active === 'false') return;
    ev.preventDefault();
    dismiss();
  }
  close.addEventListener('click', dismiss);

  return {
    root,
    show(next) {
      if (root.hidden) before = document.activeElement;
      subject = next;
      shown = null;
      root.hidden = false;
      const [kind, label, html] = isLead(next)
        ? ['license', `Pilot license of ${LEAD_NAME[next]}`, licenseHTML(next)]
        : isPass(next)
          ? ['pass', `Boarding pass of ${PASSES[next].name}`, passHTML(next)]
          : isTag(next)
            ? ['tag', `Luggage tag of ${TAGS[next].name}`, tagHTML(next)]
            : ['inmate', `Prisoner ID of ${INMATE.name}`, inmateHTML()];
      root.dataset.kind = kind;
      root.setAttribute('aria-label', label);
      // New content starts the entry motion again.
      inner.innerHTML = html;
      inner.scrollTop = 0;
      places = [...inner.querySelectorAll<HTMLElement>('[data-slot]')].map((el) => ({
        el,
        name: el.dataset.slot ?? '',
        html: null,
      }));
      write();
      read();
      document.addEventListener('keydown', onKey);
      root.focus({ preventScroll: true });
    },
    update(next, isDrill = false) {
      ctx = next;
      drill = isDrill;
      if (!root.hidden) write();
    },
    measure: () => box,
    hide,
  };
}
