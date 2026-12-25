// The furniture of the old firm, after the crash. Each builder adds boxes to kit k around the
// origin of a piece. +z faces the viewer. `drop` in wreck-kit.ts topples a piece.
import { Mesh, PlaneGeometry } from 'three';
import type { Kit, Vec3 } from '../../lib/box-kit';
import { PAL, between, paint, pickOf, rnd, screenTex } from './wreck-kit';

export type ScreenKind = 'chart' | 'crash' | 'lost' | 'off';

/** A black monitor. A dead one has a cracked grey face. */
export function monitor(k: Kit, p: Vec3, turn: number, kind: ScreenKind, w = 0.5, h = 0.32): void {
  const s = k.sub(p);
  s.rotation.y = turn;
  k.box([0.2, 0.02, 0.14], [0, 0.01, 0], PAL.black, null, s);
  k.box([0.04, 0.12, 0.04], [0, 0.07, -0.02], PAL.black, null, s);
  const y = 0.13 + h / 2;
  k.box([w + 0.04, h + 0.04, 0.03], [0, y, 0], PAL.black, null, s);
  if (kind === 'off') {
    k.box([w, h, 0.004], [0, y, 0.016], '#2b303b', null, s);
    k.box([0.012, h * 0.9, 0.004], [-w * 0.1, y, 0.02], '#8b93a3', [0, 0, 0.5], s);
    k.box([0.01, h * 0.6, 0.004], [w * 0.12, y + 0.02, 0.02], '#8b93a3', [0, 0, -0.9], s);
    k.box([0.01, h * 0.45, 0.004], [-w * 0.2, y - 0.03, 0.02], '#8b93a3', [0, 0, 1.3], s);
    return;
  }
  const face = new Mesh(new PlaneGeometry(w, h), paint('*#ffffff', screenTex(kind)));
  face.position.set(0, y, 0.018);
  s.add(face);
}

/** A desk. modesty: the side of the front panel (+1 the viewer side, -1 the back). */
export function desk(
  k: Kit,
  w: number,
  d: number,
  {
    h = 0.55,
    modesty = 1,
    top = PAL.walnutTop,
    body = PAL.walnut,
  }: {
    h?: number;
    modesty?: number;
    top?: string;
    body?: string;
  } = {},
): void {
  k.box([w, 0.05, d], [0, h - 0.025, 0], top);
  for (const s of [-1, 1])
    k.box([0.05, h - 0.05, d - 0.04], [s * (w / 2 - 0.03), (h - 0.05) / 2, 0], body);
  k.box([w - 0.1, h * 0.5, 0.03], [0, h * 0.55, modesty * (d / 2 - 0.04)], body);
}

export function chair(k: Kit): void {
  k.box([0.36, 0.06, 0.36], [0, 0.33, 0], '#2f333a');
  k.box([0.36, 0.38, 0.05], [0, 0.6, -0.17], '#2f333a');
  k.cyl(0.025, 0.28, [0, 0.17, 0], '#8a8f98');
  k.box([0.42, 0.03, 0.05], [0, 0.03, 0], '#3f434b');
  k.box([0.05, 0.03, 0.42], [0, 0.029, 0], '#3f434b');
}

const GREENS = ['#4a7a4c', '#5d8a52', '#3a6544'] as const;
export function plant(k: Kit, s = 1): void {
  k.cyl(0.15 * s, 0.3 * s, [0, 0.15 * s, 0], '#c3b9ab');
  k.cyl(0.13 * s, 0.02, [0, 0.3 * s, 0], '#4a3626');
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rnd() * 0.4;
    const tall = (0.35 + rnd() * 0.3) * s;
    const lean = 0.35 + rnd() * 0.25;
    k.box(
      [0.06 * s, tall, 0.18 * s],
      [Math.cos(a) * 0.08 * s, 0.3 * s + tall / 2, Math.sin(a) * 0.08 * s],
      GREENS[i % 3] ?? GREENS[0],
      [Math.sin(a) * lean, -a, Math.cos(a) * lean],
    );
  }
}

export function floorLamp(k: Kit, on: boolean): void {
  k.cyl(0.14, 0.03, [0, 0.015, 0], PAL.black);
  k.cyl(0.02, 1.32, [0, 0.68, 0], '#9a7f54');
  k.cyl(0.17, 0.22, [0, 1.42, 0], on ? PAL.lampGlow : PAL.lampOff, on ? null : [0.3, 0, 0.35]);
}

const BOOKS = [
  '#7d3d33',
  '#34506a',
  '#ad8d34',
  '#44694f',
  '#c3b9ab',
  '#614a6c',
  '#935230',
  '#2a3444',
] as const;
export const bookColor = (): string => pickOf(BOOKS);

/** A bookshelf that lost most of its books. */
export function bookshelf(k: Kit, w: number, h: number): void {
  const d = 0.34;
  k.box([w, h, 0.03], [0, h / 2, -d / 2 + 0.015], PAL.walnutDark);
  for (const s of [-1, 1]) k.box([0.05, h, d], [s * (w / 2 - 0.025), h / 2, 0], PAL.walnut);
  const n = Math.max(2, Math.round(h / 0.42));
  for (let i = 0; i <= n; i++) {
    const y = 0.02 + (i * (h - 0.04)) / n;
    const slip = i === 2 ? 0.16 : 0;
    k.box([w - 0.1, 0.03, d - 0.02], [0, y - slip / 2, 0], PAL.walnut, [0, 0, slip]);
    if (i === n) break;
    // The books that stay lean against one side.
    let x = i % 2 ? -w / 2 + 0.07 : w / 2 - 0.5;
    const end = x + between(0.3, 0.44);
    while (x < end) {
      const bw = between(0.05, 0.09);
      const bh = between(0.22, 0.31);
      k.box([bw - 0.008, bh, 0.2], [x + bw / 2, y - slip / 2 + 0.02 + bh / 2, 0.01], bookColor(), [
        0,
        0,
        i % 2 ? 0.08 : -0.08,
      ]);
      x += bw;
    }
  }
}

/** A coffee corner. The machine lies on its side and one door hangs. */
export function coffee(k: Kit, w: number): void {
  k.box([w, 0.8, 0.5], [0, 0.4, 0], PAL.walnut);
  k.box([w + 0.04, 0.04, 0.54], [0, 0.82, 0], '#d3cdc3');
  for (let i = 0; i < 3; i++)
    k.box(
      [w / 3 - 0.04, 0.68, 0.02],
      [-w / 3 + (i * w) / 3 + (i === 1 ? 0.03 : 0), 0.42 - (i === 1 ? 0.04 : 0), 0.262],
      PAL.walnutTop,
      i === 1 ? [0, 0, -0.14] : null,
    );
  k.box([0.4, 0.3, 0.3], [-w / 2 + 0.32, 0.99, -0.02], PAL.black, [0, 0.25, 0]);
  k.box([0.08, 0.22, 0.1], [-w / 2 + 0.38, 1.0, 0.16], '#9aa1ab', [0, 0.25, 0]);
  for (const [x, c] of [
    [0.12, '#d6d2ca'],
    [0.27, '#a86a52'],
  ] as const)
    k.cyl(0.04, 0.09, [x, 0.88, 0.1], c, [Math.PI / 2, 0, x * 6]);
  // The spill runs over the edge.
  k.box([0.3, 0.006, 0.2], [0.14, 0.845, 0.16], '#3a241a');
  k.box([0.1, 0.4, 0.006], [0.16, 0.62, 0.278], '#3a241a');
}

/** A steel archive. Some drawers hang out. */
export function archive(k: Kit, w: number): void {
  const h = 1.7;
  k.box([w, h, 0.4], [0, h / 2, 0], '#353b44');
  const n = Math.max(2, Math.round(w / 0.32));
  const bw = w / n;
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < n; c++) {
      const x = -w / 2 + bw / 2 + c * bw;
      const y = 0.25 + r * 0.4;
      const out = (r * 3 + c * 5) % 4 === 1 ? 0.26 : 0;
      k.box([bw - 0.04, 0.32, 0.02 + out], [x, y, 0.205 + out / 2], r % 2 ? '#59616c' : '#4f5761');
      k.box([0.08, 0.04, 0.012], [x, y + 0.05, 0.22 + out], '#b9bec4');
      if (out) k.box([bw - 0.1, 0.1, 0.18], [x, y + 0.17, 0.3], PAL.paper, [0.1, 0, 0.12]);
    }
}

/** A server rack. A dead one shows no lights. */
export function rack(k: Kit, on: boolean): void {
  const h = 1.45;
  k.box([0.6, h, 0.6], [0, h / 2, 0], PAL.black);
  k.box([0.54, h - 0.08, 0.01], [0, h / 2, 0.301], '#22262d');
  for (let i = 0; i < 7; i++) {
    const y = 0.16 + i * 0.185;
    const slip = i === 3 ? 0.05 : 0;
    k.box([0.48, 0.13, 0.012 + slip * 3], [slip, y, 0.31 + slip], '#343a44', [0, 0, slip * 2]);
    if (!on) continue;
    k.box(
      [0.05, 0.03, 0.01],
      [-0.18 + slip, y, 0.33 + slip * 3],
      i % 3 === 1 ? '*#ff7a5c' : '*#58e0a0',
    );
    k.box([0.05, 0.03, 0.01], [-0.1 + slip, y, 0.33 + slip * 3], '*#58e0a0');
  }
}

export function armchair(k: Kit): void {
  const c = '#7b543d';
  k.box([0.62, 0.22, 0.6], [0, 0.21, 0], c);
  k.box([0.42, 0.06, 0.44], [0, 0.35, 0.04], '#8d644a');
  k.box([0.62, 0.42, 0.14], [0, 0.52, -0.24], c);
  for (const s of [-1, 1]) k.box([0.1, 0.22, 0.56], [s * 0.281, 0.4, 0.01], c);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) k.box([0.05, 0.11, 0.05], [sx * 0.25, 0.05, sz * 0.24], PAL.black);
}

/** The columns of the glass lockers: a steel frame, cubbies with a light, and doors that hang open. */
export function lockers(k: Kit, cols: number, seedDoor: number): void {
  const IW = 0.688;
  const IH = 0.464;
  const px = IW + 0.08;
  const py = IH + 0.12;
  const W = cols * px + 0.08;
  const D = 0.52;
  const top = 0.16 + 2 * py + IH + 0.06;
  const frame = '#4a525d';
  k.box([W, 0.1, D], [0, 0.05, 0], frame);
  k.box([W, 0.1, D], [0, top, 0], frame);
  k.box([W, top, 0.04], [0, top / 2 + 0.03, -D / 2 + 0.02], '#2a3038');
  for (let c = 0; c <= cols; c++)
    k.box([0.08, top - 0.02, D - 0.01], [(c - cols / 2) * px, top / 2 + 0.02, 0], frame);
  for (const r of [1, 2]) k.box([W - 0.02, 0.1, D - 0.02], [0, 0.1 + r * py, 0], frame);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c + seedDoor;
      const x = (c - (cols - 1) / 2) * px;
      const y = 0.16 + r * py + IH / 2;
      k.box([IW, IH, 0.01], [x, y, -D / 2 + 0.05], i % 3 === 0 ? '*#d9a862' : '#3a4656');
      // The glass door turns on its left edge. Some lost their upper hinge and sag.
      const hinge = k.sub([x - IW / 2, y, D / 2]);
      hinge.rotation.set(0, -([1.5, 0.5, 2.1, 1.1][i % 4] ?? 1), 0);
      const leaf = k.sub([0, 0, 0], hinge);
      if (i % 2) leaf.rotation.z = -0.2;
      k.box([IW, IH, 0.012], [IW / 2, 0, 0], PAL.glass, null, leaf);
      for (const s of [-1, 1]) {
        k.box([IW, 0.03, 0.024], [IW / 2, s * (IH / 2 - 0.012), 0], '#9aa1ab', null, leaf);
        k.box(
          [0.03, IH - 0.05, 0.024],
          [IW / 2 + s * (IW / 2 - 0.014), 0, 0],
          '#9aa1ab',
          null,
          leaf,
        );
      }
    }
}

/** An old brown envelope with a red seal. It lies flat, with its face up. */
export function envelope(k: Kit): void {
  k.box([0.34, 0.02, 0.23], [0, 0.01, 0], '#96734a');
  k.box([0.24, 0.006, 0.02], [-0.07, 0.023, -0.04], '#75583a', [0, -0.65, 0]);
  k.box([0.24, 0.006, 0.02], [0.07, 0.023, -0.04], '#75583a', [0, 0.65, 0]);
  k.cyl(0.042, 0.02, [0, 0.03, 0.025], '#b3322b');
}

/** Sheets of paper that lie on the floor. They are dim, so they do not call the eye. */
export function papers(
  k: Kit,
  n: number,
  place: () => readonly [number, number],
  color: () => string = () => pickOf(['#b5b0a6', '#a29d95', '#928e88']),
): void {
  for (let i = 0; i < n; i++) {
    const [u, v] = place();
    // Each sheet has its own height, so two sheets on one place do not flicker.
    k.box([0.2, 0.004, 0.145], [u, 0.014 + i * 0.0006, v], color(), [
      between(-0.03, 0.03),
      rnd() * 3.1,
      between(-0.03, 0.03),
    ]);
  }
}

/** A glass partition that lies flat: a bent frame with a few pieces of glass in it. */
export function flatPartition(k: Kit, w: number, h: number): void {
  const n = Math.max(1, Math.round(w / 1.1));
  const c = '#2f343d';
  const t = 0.055;
  for (const s of [-1, 1])
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + ((i + 0.5) * w) / n;
      const kink = (i % 2 ? 1 : -1) * 0.07 * s;
      k.box([w / n + 0.05, t, t], [x, 0.04, (s * h) / 2 + kink * 0.4], c, [
        0,
        kink,
        i === 1 ? 0.05 : 0,
      ]);
    }
  for (let i = 0; i <= n; i++) {
    const x = -w / 2 + (i * w) / n;
    k.box([t, t * 0.95, h * (i === 1 ? 0.7 : 1)], [x, 0.041, i === 1 ? -h * 0.15 : 0], c, [
      0,
      i % 2 ? 0.12 : -0.04,
      0,
    ]);
  }
  for (let i = 0; i < n * 3; i++) {
    const s = between(0.14, 0.34);
    k.box(
      [s, 0.012, s * between(0.5, 1)],
      [between(-w * 0.44, w * 0.44), 0.022 + i * 0.002, between(-h * 0.36, h * 0.36)],
      PAL.shard,
      [0, rnd() * 3, 0],
    );
  }
}

/** Soil that ran out of a pot. */
export function soil(k: Kit, u: number, v: number): void {
  for (let i = 0; i < 7; i++) {
    const s = between(0.06, 0.2);
    k.box(
      [s, 0.03, s * 0.8],
      [u + between(-0.2, 0.2), 0.012, v + between(-0.12, 0.14)],
      '#3c2b1f',
      [0, rnd() * 3, 0],
    );
  }
}

/** A heap of broken wall. Large blocks go to `big`, which casts a shadow. */
export function rubble(
  big: Kit,
  small: Kit,
  u: number,
  v: number,
  r: number,
  n: number,
  size = 0.3,
): void {
  const colors = [PAL.rubble, PAL.rubble2, PAL.rubble3, PAL.concreteWall] as const;
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * r;
    // The heap is higher in its middle.
    const s = size * between(0.35, 1) * (1 - (0.5 * d) / r);
    const k = s > size * 0.55 ? big : small;
    k.box(
      [s, s * between(0.5, 0.9), s * between(0.6, 1)],
      [u + Math.cos(a) * d, s * 0.25 + (1 - d / r) * size * 0.5 * rnd(), v + Math.sin(a) * d * 0.7],
      pickOf(colors),
      [between(-0.6, 0.6), rnd() * 3, between(-0.6, 0.6)],
    );
  }
}

/** The tall purple door of the old bouncer. It lies flat, with its frame. */
export function clubDoor(k: Kit): void {
  k.box([0.86, 0.07, 1.6], [0, 0.05, 0], '#3a2358');
  k.box([0.72, 0.03, 0.66], [0, 0.09, -0.38], '#59378a');
  k.box([0.72, 0.03, 0.66], [0, 0.09, 0.38], '#59378a');
  for (const x of [-1, 0, 1])
    for (const z of [-0.55, -0.22, 0.22, 0.55])
      k.box([0.05, 0.02, 0.05], [x * 0.22, 0.11, z], '#8a63c4');
  k.cyl(0.05, 0.08, [0.36, 0.12, 0.02], '#b9964a');
  k.box([0.46, 0.05, 0.16], [0, 0.1, -0.72], '#b9964a');
}
