// The rooms of the old firm after the crash: the floors, the walls with the hole, the back
// windows, and the furniture of each floor plan. Nothing here moves, so all of it merges.
import { Group, Mesh, PlaneGeometry } from 'three';
import { type Kit, type Vec3, deg, kit } from '../../lib/box-kit';
import type { FloorPoint, Layout } from './layout';
import { RADIUS } from './plane';
import { PAL, type DropOptions, between, drop, night, paint, pickOf, rnd } from './wreck-kit';
import {
  archive,
  armchair,
  bookColor,
  bookshelf,
  chair,
  clubDoor,
  coffee,
  desk,
  envelope,
  flatPartition,
  floorLamp,
  lockers,
  monitor,
  papers as scatter,
  plant,
  rubble,
  soil,
} from './wreck-pieces';

const WALL_T = 0.12;
const HIGH = 2.9;

type FloorKind = 'wood' | 'concrete' | 'polished' | 'tiles' | 'carpet' | 'steel';
interface Area {
  floor: FloorKind;
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

/** A floor point of the plane line: `x` from the nose toward the tail, `z` toward the viewer. */
type Line = (x: number, z: number) => FloorPoint;
const lineOf =
  ({ plane: { nose, yaw } }: Layout): Line =>
  (x, z) => [
    nose[0] + x * Math.cos(yaw) + z * Math.sin(yaw),
    nose[1] - x * Math.sin(yaw) + z * Math.cos(yaw),
  ];

function floor(k: Kit, a: Area): void {
  const w = a.u1 - a.u0;
  const d = a.v1 - a.v0;
  const cu = (a.u0 + a.u1) / 2;
  const cv = (a.v0 + a.v1) / 2;
  const slab = (c: string): void => k.box([w, 0.06, d], [cu, -0.03, cv], c);
  const line = (sw: number, sd: number, x: number, z: number, c: string): void =>
    k.box([sw, 0.004, sd], [x, 0.002, z], c);
  const grid = (step: number, t: number, c: string): void => {
    for (let x = a.u0 + step; x < a.u1 - 0.1; x += step) line(t, d, x, cv, c);
    for (let z = a.v0 + step; z < a.v1 - 0.1; z += step) line(w, t, cu, z, c);
  };
  if (a.floor === 'wood') {
    slab(PAL.oak);
    for (let z = a.v0 + 0.5; z < a.v1; z += 0.5)
      line(w, Math.min(0.25, a.v1 - z + 0.125), cu, z, PAL.oak2);
  } else if (a.floor === 'concrete') {
    slab(PAL.concrete);
    grid(1.6, 0.02, PAL.concreteSeam);
  } else if (a.floor === 'polished') {
    slab(PAL.polished);
    grid(1.6, 0.02, PAL.polishedSeam);
  } else if (a.floor === 'tiles') {
    slab(PAL.slate);
    grid(0.6, 0.025, PAL.slateLine);
  } else if (a.floor === 'carpet') {
    slab(PAL.carpetEdge);
    line(w - 0.3, d - 0.3, cu, cv, PAL.carpet);
  } else {
    slab(PAL.steel);
    grid(0.9, 0.03, PAL.steelLine);
  }
}

/** The back windows, with a post at each place of `posts`. */
function windows(k: Kit, posts: readonly number[], v: number): void {
  const u0 = posts[0] ?? 0;
  const u1 = posts.at(-1) ?? 1;
  const w = u1 - u0;
  const mid = (u0 + u1) / 2;
  const z = v - WALL_T / 2;
  const glassH = HIGH - 0.75;
  k.box([w, 0.45, WALL_T], [mid, 0.225, z], PAL.plaster);
  k.box([w, 0.3, WALL_T], [mid, HIGH - 0.15, z], PAL.plaster);
  const geo = new PlaneGeometry(w, glassH);
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * w + u0) / 5);
  const pane = new Mesh(geo, paint('*#ffffff', night()));
  pane.position.set(mid, 0.45 + glassH / 2, z);
  k.g.add(pane);
  for (const x of posts) k.box([0.06, glassH, 0.07], [x, 0.45 + glassH / 2, z + 0.02], PAL.frame);
  k.box([w, 0.05, 0.072], [mid, 0.46, z + 0.021], PAL.frame);
  k.box([w, 0.05, 0.072], [mid, 1.95, z + 0.021], PAL.frame);
}

function solidBack(k: Kit, u0: number, u1: number, v: number, concrete: boolean): void {
  const w = u1 - u0;
  const mid = (u0 + u1) / 2;
  k.box(
    [w, HIGH, WALL_T],
    [mid, HIGH / 2, v - WALL_T / 2],
    concrete ? PAL.concreteWall : PAL.plaster,
  );
  if (concrete) {
    for (let x = u0 + 1.4; x < u1 - 0.1; x += 1.4)
      k.box([0.02, HIGH, 0.01], [x, HIGH / 2, v + 0.001], '#6a6e76');
    k.box([w, 0.02, 0.012], [mid, 1.45, v + 0.001], '#6a6e76');
  } else k.box([w, 0.1, 0.03], [mid, 0.05, v + 0.015], PAL.walnutDark);
}

/** A wall along v at u, made of rows of blocks. `cut` gives the v at which a row breaks off. */
function brokenEnd(
  k: Kit,
  u: number,
  v0: number,
  c: string,
  cut: (y: number) => number,
  t = WALL_T,
  high = 2.8,
): void {
  const rows = 10;
  const h = high / rows;
  for (let r = 0; r < rows; r++) {
    const y = (r + 0.5) * h;
    const v1 = cut(y);
    if (v1 > v0 + 0.05) k.box([t, h + 0.002, v1 - v0], [u, y, (v0 + v1) / 2], c);
  }
}

/** The right wall with the hole: a jagged stump around the body, bent rebar, and loose blocks. */
function hole(big: Kit, small: Kit, L: Layout, line: Line): void {
  const u = L.bounds.u1;
  const x = (u - L.plane.nose[0]) / Math.cos(L.plane.yaw);
  const v = line(x, 0)[1];
  const mid = 1.02 + x * Math.sin(deg(1.8));
  const R = RADIUS + 0.24;
  const t = 0.3;
  const rows = 11;
  const h = 2.95 / rows;
  const front = v + R + 0.75;
  const colors = [PAL.concreteWall, '#70747d', '#878b93'] as const;
  for (let r = 0; r < rows; r++) {
    const y = (r + 0.5) * h;
    const reach = Math.sqrt(Math.max(0, R * R - (y - mid) ** 2));
    const back = v - reach - between(0, 0.3);
    big.box(
      [t, h + 0.002, back - L.bounds.v0],
      [u, y, (back + L.bounds.v0) / 2],
      colors[r % 3] ?? colors[0],
    );
    // In front of the body the stump steps down to the low wall.
    const end = front - (r / rows) ** 1.6 * 0.95 - between(0, 0.22);
    const start = v + reach + between(0, 0.2);
    if (r < rows - 1 && end - start > 0.08)
      big.box(
        [t, h + 0.002, end - start],
        [u, y, (start + end) / 2],
        colors[(r + 1) % 3] ?? colors[0],
      );
    // The rebar sticks out of the broken edge.
    if (r % 2 && r < 9) {
      const a: Vec3 = [u - 0.05, y, start + 0.05];
      const b: Vec3 = [u - 0.3, y + between(-0.05, 0.2), start - 0.02];
      const c: Vec3 = [u - 0.5, y + between(0.05, 0.4), start + between(0.05, 0.2)];
      small.beam(a, b, 0.035, '#7a4e38');
      small.beam(b, c, 0.035, '#7a4e38');
    }
  }
  // The wall burst inward: slabs still hang on the edge of the hole and point into the room.
  const slab = (
    y: number,
    z: number,
    long: number,
    tall: number,
    turn: number,
    tilt: number,
  ): void => {
    const g = big.sub([u - 0.1, y, z]);
    g.rotation.set(0, turn, tilt);
    big.box([long, tall, 0.2], [-long / 2, 0, 0], pickOf(colors), null, g);
    big.box([long * 0.82, tall * 0.9, 0.04], [-long * 0.42, 0, 0.11], PAL.plaster, null, g);
    big.box([0.2, tall * 0.55, 0.2], [-long - 0.08, -tall * 0.12, 0], pickOf(colors), null, g);
    small.beam(
      [u - 0.1 - long * 0.8, y + tall * 0.3, z],
      [u - 0.35 - long, y + tall * 0.75, z + 0.1],
      0.035,
      '#8a5a40',
    );
  };
  slab(0.36, v + R + 0.42, 0.72, 0.62, 0.42, 0.04);
  slab(1.0, v + R + 0.36, 0.5, 0.55, 0.5, -0.1);
  slab(1.6, v + R + 0.2, 0.62, 0.5, 0.35, -0.22);
  slab(2.15, v + R - 0.15, 0.36, 0.42, 0.3, -0.35);
  // One slab still hangs over the body.
  big.box([0.26, 0.34, 0.6], [u - 0.04, 2.93, v - 0.75], colors[1], [0.35, 0.1, 0]);
  // The low wall in front of the stump.
  big.box(
    [WALL_T, 0.4, L.bounds.v1 - front + 0.1],
    [u, 0.2, (front - 0.1 + L.bounds.v1) / 2],
    PAL.plasterDark,
  );
  // The blocks fell to both sides of the wall.
  const [ru, rv] = line(x - 0.6, RADIUS + 0.45);
  rubble(big, small, ru, rv, 0.75, 22, 0.36);
  rubble(big, small, u + 0.15, v + RADIUS + 0.5, 0.4, 8, 0.3);
}

/** The trench of the belly: a dark pit, tiles that stand up beside it, and the folded rug. */
function trench(big: Kit, small: Kit, L: Layout, line: Line, tile: string): void {
  const yaw = L.plane.yaw;
  const end = (L.bounds.u1 - L.plane.nose[0]) / Math.cos(yaw) - 0.2;
  const door = line(2.63, 0)[0];
  for (let x = 0.2; x < end; x += 0.36) {
    const out = between(1.02, 1.3) - Math.max(0, 0.9 - x) * 0.5;
    const [u, v] = line(x, out - 0.35);
    small.box(
      [0.38, 0.006, 0.7],
      [u, 0.006 + rnd() * 0.002, v],
      rnd() < 0.75 ? PAL.pit : PAL.dirt,
      [0, yaw, 0],
    );
  }
  const free = (u: number): boolean =>
    Math.abs(u - door) > 0.72 && Math.abs(u - L.walk.hatch[0]) > 0.72;
  for (let x = 0.55; x < end - 0.3; x += 0.47) {
    const [u, v] = line(x, 1.3 + between(-0.05, 0.08));
    if (!free(u)) continue;
    const lean = between(0.5, 1.15);
    big.box(
      [0.46, 0.06, 0.44],
      [u, 0.21 * Math.sin(lean) + 0.02, v],
      pickOf([tile, tile, PAL.rubble3]),
      [lean, yaw + between(-0.18, 0.18), between(-0.12, 0.12)],
    );
  }
  // Behind the nose the tiles stand up too. The rest of that side is out of view.
  for (let x = 0.1; x < 1.7; x += 0.45) {
    const [u, v] = line(x, -1.12 - x * 0.2);
    big.box([0.44, 0.06, 0.46], [u, 0.2, v], tile, [
      -between(0.7, 1.2),
      yaw + between(-0.2, 0.2),
      0,
    ]);
  }
  // The rug in front of the nose folds like an accordion.
  const rug = big.sub([...at3(line(0.16, 0))] as [number, number, number]);
  rug.rotation.y = yaw;
  const folds = L.name === 'wide' ? 5 : 3;
  let x = 0;
  for (let i = 0; i < folds; i++) {
    const h = 0.52 - i * 0.085;
    const w = 0.115;
    const len = Math.hypot(h, w);
    const a = Math.atan2(w, h);
    const c = i % 2 ? '#8a4b3b' : '#7b4132';
    big.box([0.035, len, 1.75 - i * 0.05], [x - w / 2, h / 2, 0.05], c, [0, 0, -a], rug);
    big.box([0.035, len, 1.75 - i * 0.05], [x - w * 1.5, h / 2, 0.05], '#a2614c', [0, 0, a], rug);
    x -= w * 2;
  }
  small.box([0.62, 0.012, 1.55], [x - 0.3, 0.012, 0.05], '#7b4132', null, rug);
  small.box([0.5, 0.014, 1.35], [x - 0.3, 0.013, 0.05], '#8a4b3b', null, rug);
}
const at3 = ([u, v]: FloorPoint): Vec3 => [u, 0, v];

/** The plinth: the firm floats in the night like a diorama. */
function plinth(k: Kit, { bounds: B }: Layout): void {
  const w = B.u1 - B.u0;
  const d = B.v1 - B.v0;
  const mid: Vec3 = [(B.u0 + B.u1) / 2, -0.31, (B.v0 + B.v1) / 2];
  k.box([w + 0.5, 0.5, d + 0.5], mid, PAL.plinth);
  k.box([w + 0.56, 0.05, d + 0.56], [mid[0], -0.085, mid[2]], PAL.plinthEdge);
}

/** A sign that hangs from one corner on the back wall. */
function hungSign(
  root: Group,
  text: string,
  u: number,
  y: number,
  v: number,
  w: number,
  tilt: number,
): void {
  const k = kit(paint, true);
  k.g.position.set(u, y, v + 0.05);
  k.g.rotation.z = tilt;
  // The origin is the corner that still holds.
  const s = tilt < 0 ? 1 : -1;
  k.box([w + 0.06, 0.28, 0.05], [(s * w) / 2, -0.12, 0], PAL.signBg);
  k.label(text, w, 0.22, [(s * w) / 2, -0.12, 0.027], PAL.sign, PAL.signBg);
  k.beam([0, 0, 0], [0.02 * s, 0.14, 0], 0.02, '#8a8f98');
  root.add(k.g);
}

/** The name of a room on the floor at its front. */
function floorSign(root: Group, text: string, u: number, v: number): void {
  const k = kit(paint, false);
  const w = 0.17 * text.length + 0.2;
  const m = k.label(text, w, 0.22, [u + w / 2, 0.012, v], '#e2d6bf', '#00000000');
  m.rotation.x = -Math.PI / 2;
  if (!Array.isArray(m.material)) m.material.transparent = true;
  root.add(k.g);
}

/** Gives the new place of a loose piece from its usual place. null: the piece is not there. */
export type Rearrange = (place: FloorPoint) => FloorPoint | null;

/** Builds everything of the room that stays still. The meshes are not merged yet. */
export function buildRoom(L: Layout, rearrange: Rearrange = (place) => place): Group {
  const root = new Group();
  const big = kit(paint, true);
  const small = kit(paint, false);
  root.add(big.g, small.g);
  const line = lineOf(L);
  const B = L.bounds;
  const put = (u: number, v: number, o: DropOptions, build: (k: Kit) => void): void => {
    const to = rearrange([u, v]);
    if (to) drop(root, to[0], to[1], o, build);
  };
  const papers: typeof scatter = (k, n, place, color) => {
    const moved = (): FloorPoint => {
      const p = place();
      return rearrange([p[0], p[1]]) ?? [p[0], p[1]];
    };
    scatter(k, n, moved, color);
  };
  /** A toppled desk with its two screens on the floor in front of it. */
  const deadDesk = (u: number, v: number, yaw: number, w: number, side: 1 | -1): void => {
    put(u, v, { yaw, rx: side > 0 ? 1.42 : -1.42, y: -0.01 }, (k) =>
      desk(k, w, 0.62, { modesty: -side }),
    );
  };
  const pot = (u: number, v: number, s: number, yaw: number): void => {
    put(u, v, { yaw, rz: 1.5 }, (k) => plant(k, s));
    const to = rearrange([u, v]);
    if (to) soil(small, to[0] + Math.cos(yaw) * 0.1, to[1] + 0.1);
  };

  plinth(small, L);
  hole(big, small, L, line);

  if (L.name === 'wide') {
    const areas: Area[] = [
      { floor: 'wood', u0: -8, u1: -1.2, v0: -5.6, v1: -1 },
      { floor: 'concrete', u0: -1.2, u1: 2.4, v0: -5.6, v1: -1 },
      { floor: 'steel', u0: 2.4, u1: 8, v0: -5.6, v1: -1.8 },
      { floor: 'concrete', u0: 2.4, u1: 8, v0: -1.8, v1: -0.6 },
      { floor: 'tiles', u0: -8, u1: -4.2, v0: -1, v1: 4.4 },
      { floor: 'polished', u0: -4.2, u1: 4.4, v0: -1, v1: 4.4 },
      { floor: 'carpet', u0: 4.4, u1: 8, v0: -0.6, v1: 4.4 },
    ];
    for (const a of areas) floor(small, a);
    solidBack(big, -8, -6.2, B.v0, false);
    windows(big, [-6.2, -5.6, -4.2, -2.7, -1.2, -0.1, 1.15, 2.4], B.v0);
    solidBack(big, 2.4, 8, B.v0, true);
    trench(big, small, L, line, PAL.polished);

    // The side walls. The left one keeps its height at the lab.
    big.box([WALL_T, 2.8, 4.6], [-8, 1.4, -3.3], PAL.plaster);
    big.box([WALL_T, 0.4, 5.4], [-8, 0.2, 1.7], PAL.plasterDark);
    big.box([16, 0.16, WALL_T], [0, 0.08, 4.4], PAL.plasterDark);
    // The wall of the vault broke off where the plane went through.
    brokenEnd(big, 2.4, B.v0, PAL.concreteWall, (y) => -3.1 - y * 0.38 - between(0, 0.35));
    rubble(big, small, 2.5, -3.2, 0.5, 10, 0.3);
    // The glass wall between the lab and the fill desk still stands, but it leans.
    put(-1.2, -4.5, { rz: 0.07 }, (k) => {
      k.box([0.02, 2.1, 2.1], [0, 1.1, 0], PAL.glass);
      for (const z of [-1.06, 0, 1.06]) k.box([0.06, 2.2, 0.05], [0, 1.1, z], PAL.frame);
      k.box([0.055, 0.05, 2.1], [0, 2.18, 0], PAL.frame);
      k.box([0.055, 0.05, 2.1], [0, 0.03, 0], PAL.frame);
    });

    // The research lab.
    put(-7.05, -5.05, { yaw: 0.06, rz: -0.13 }, (k) => bookshelf(k, 1.45, 2.05));
    for (let i = 0; i < 26; i++) {
      const s = i < 14 ? 0.55 : 1;
      small.box(
        [between(0.2, 0.28), between(0.05, 0.08), between(0.16, 0.2)],
        [
          -7.1 + between(-0.85, 1.2) * s,
          0.04 + (i % 3) * 0.045 * (i < 14 ? 1 : 0),
          -3.6 + between(-0.7, 0.45) * s,
        ],
        bookColor(),
        [between(-0.25, 0.25), rnd() * 3, between(-0.25, 0.25)],
      );
    }
    put(-7.3, -2.95, { yaw: 0.35, rz: -1.52 }, (k) => floorLamp(k, true));
    deadDesk(-2.35, -4.55, -0.22, 1.5, 1);
    put(-2.75, -3.95, { yaw: 0.4, rx: -1.35 }, (k) => monitor(k, [0, 0, 0], 0, 'crash'));
    put(-1.85, -3.85, { yaw: -0.5, rz: 1.4 }, (k) => chair(k));
    pot(-6.05, -5.0, 1.25, 2.6);
    pot(-3.6, -1.95, 0.95, 0.5);
    put(-7.45, -1.25, {}, (k) => plant(k, 0.9));
    put(-6.2, -3.75, { yaw: 0.4, rx: 1.5 }, (k) => armchair(k));

    // The fill desk with the coffee corner.
    put(-0.2, -5.25, { rz: 0 }, (k) => coffee(k, 1.3));
    pot(0.95, -4.85, 1.2, -0.35);
    put(1.75, -4.75, { yaw: -0.3, rz: -0.16 }, (k) => {
      k.box([0.4, 0.03, 0.3], [0, 0.015, 0], PAL.black);
      k.box([0.05, 0.9, 0.05], [0, 0.47, -0.03], '#3a3f46');
    });
    put(0.45, -3.95, { yaw: 0.25, rz: 1.45 }, (k) => chair(k));

    // The data vault. The engine sits between the two halves of the lockers.
    put(3.95, -4.45, { rz: 0.1, yaw: 0.16, y: -0.42 }, (k) => lockers(k, 2, 0));
    put(6.55, -4.35, { rz: -0.17, yaw: -0.2, y: -0.5 }, (k) => lockers(k, 2, 1));
    put(3.0, -5.3, {}, (k) => archive(k, 0.9));
    put(7.35, -5.2, { rz: 0.09, yaw: -0.1 }, (k) => archive(k, 0.95));

    // Operations: only its left part is left. The glass wall behind it leans back.
    put(-7.4, -0.98, { rx: -0.16 }, (k) => {
      k.box([1.1, 1.0, 0.02], [0, 0.52, 0], PAL.glass);
      for (const x of [-0.56, 0.56]) k.box([0.05, 1.05, 0.06], [x, 0.52, 0], PAL.frame);
      for (const y of [0.03, 1.03]) k.box([1.16, 0.05, 0.055], [0, y, 0], PAL.frame);
    });
    pot(-7.6, 4.0, 1.0, 0.4);

    // The ring around the clearing. The glass walls lie flat.
    put(-4.75, 2.9, { yaw: 1.2, shadow: false }, (k) => flatPartition(k, 2.6, 0.8));
    put(5.0, 3.55, { yaw: 1.05, shadow: false }, (k) => flatPartition(k, 1.7, 0.85));
    put(-4.35, -0.75, { yaw: 1.05 }, (k) => clubDoor(k));
    deadDesk(3.72, 1.1, -0.14, 1.15, 1);
    put(3.42, 1.62, { yaw: 0.35, rx: -1.35 }, (k) => monitor(k, [0, 0, 0], 0, 'lost'));
    put(4.02, 1.6, { yaw: -0.3, rx: -1.3 }, (k) => monitor(k, [0, 0, 0], 0, 'off'));
    put(-5.35, 4.1, { yaw: 0.5, rz: -1.45 }, (k) => chair(k));
    pot(4.35, 4.12, 0.9, 2.8);
    pot(7.55, 3.75, 1.0, 1.4);
    rubble(big, small, 6.3, 1.0, 0.4, 7, 0.24);
    rubble(big, small, -3.2, 0.75, 0.3, 6, 0.2);

    papers(small, 13, () => [between(-7.6, -1.6), between(-4.6, -1.3)]);
    papers(small, 7, () => [between(-1, 2.1), between(-4.9, -3.6)]);
    papers(small, 9, () => [between(-7.7, -3.7), between(-0.6, 4.2)]);
    papers(small, 7, () => [between(3.8, 7.7), between(0.9, 4.2)]);
    papers(small, 5, () => [between(-3, 3), between(4.0, 4.25)]);
    papers(
      small,
      9,
      () => [between(5.0, 7.7), between(0.7, 1.9)],
      () => pickOf(['#6f8a72', '#5f7a64']),
    );

    hungSign(root, 'RESEARCH LAB', -7.85, 2.78, B.v0, 1.7, -0.16);
    hungSign(root, 'FILL DESK', 2.2, 2.78, B.v0, 1.4, 0.2);
    hungSign(root, 'DATA VAULT', 2.62, 2.55, B.v0, 1.1, -0.42);
    floorSign(root, 'OPERATIONS', -7.8, 3.98);
    floorSign(root, 'TREASURER', 5.75, 3.98);
  } else {
    const areas: Area[] = [
      { floor: 'wood', u0: -3.8, u1: 0.2, v0: -8.6, v1: -3.9 },
      { floor: 'steel', u0: 0.2, u1: 3.8, v0: -8.6, v1: -3.9 },
      { floor: 'polished', u0: -3.8, u1: 3.8, v0: -3.9, v1: 3.95 },
      { floor: 'tiles', u0: -3.8, u1: 3.8, v0: 3.95, v1: 7.4 },
    ];
    for (const a of areas) floor(small, a);
    windows(big, [-3.8, -2.3, -0.9, 0.2], B.v0);
    solidBack(big, 0.2, 3.8, B.v0, true);
    trench(big, small, L, line, PAL.polished);
    big.box([WALL_T, 2.8, 4.7], [-3.8, 1.4, -6.25], PAL.plaster);
    big.box([WALL_T, 0.4, 11.3], [-3.8, 0.2, 1.75], PAL.plasterDark);
    big.box([7.6, 0.16, WALL_T], [0, 0.08, 7.4], PAL.plasterDark);

    // The lab at the back left.
    put(-0.35, -8.25, {}, (k) => coffee(k, 1.0));
    put(-1.75, -7.4, { yaw: 0.3, rz: -1.52 }, (k) => floorLamp(k, true));
    deadDesk(-1.75, -5.0, -0.2, 1.3, 1);
    put(-1.2, -4.45, { yaw: 0.4, rx: -1.35 }, (k) => monitor(k, [0, 0, 0], 0, 'crash'));
    pot(-0.45, -7.3, 1.05, 0.5);

    // The vault. The engine sits in front of the broken lockers.
    put(2.85, -7.1, { rz: -0.13, yaw: -0.12, y: -0.5 }, (k) => lockers(k, 2, 0));
    put(0.95, -7.7, { rz: 0.12, yaw: 0.1 }, (k) => archive(k, 0.9));

    // Operations and the ring around the clearing.
    put(-1.5, 3.98, { yaw: 0.05, shadow: false }, (k) => flatPartition(k, 2.6, 0.75));
    put(2.35, 5.0, { yaw: -0.15, shadow: false }, (k) => flatPartition(k, 1.8, 0.7));
    deadDesk(0.35, 5.35, 0.18, 1.3, 1);
    put(0.0, 5.95, { yaw: 0.35, rx: -1.35 }, (k) => monitor(k, [0, 0, 0], 0, 'lost'));
    put(0.75, 5.9, { yaw: -0.3, rx: -1.3 }, (k) => monitor(k, [0, 0, 0], 0, 'off'));
    put(2.0, 6.95, { yaw: 0.5, rz: -1.45 }, (k) => chair(k));
    pot(3.35, 7.0, 1.0, 0.4);
    pot(-3.4, 1.15, 0.85, 1.6);
    put(-2.92, -0.3, { yaw: 1.4 }, (k) => clubDoor(k));
    rubble(big, small, 3.3, 0.9, 0.35, 7, 0.24);

    papers(small, 8, () => [between(-3.5, 0), between(-7.6, -3.4)]);
    papers(small, 13, () => [between(-3.6, 3.6), between(4.2, 7.2)]);
    papers(small, 6, () => [between(-3.6, -2.9), between(-0.2, 3.4)]);
    papers(small, 6, () => [between(3.0, 3.6), between(1.0, 3.6)]);

    hungSign(root, 'FILL DESK', -3.6, 2.8, B.v0, 1.4, -0.16);
    hungSign(root, 'DATA VAULT', 3.72, 2.82, B.v0, 0.95, 1.2);
    floorSign(root, 'OPERATIONS', -1.9, 7.0);
  }

  // The mail of the old firm lies around the engine.
  const E = engineSpot(L);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3;
    put(
      E[0] + Math.cos(a) * between(0.7, 0.86),
      E[2] + between(-0.1, 0.35),
      {
        yaw: between(-0.8, 0.8),
        rx: between(0.7, 1.3),
        rz: between(-0.6, 0.6),
        y: Math.max(0.02, E[1] + Math.sin(a) * 0.75),
      },
      envelope,
    );
  }
  for (let i = 0; i < 7; i++)
    put(
      E[0] + between(-1.8, 1.8),
      E[2] + between(0.55, 1.1),
      { yaw: between(-1.5, 1.5), y: 0.012 },
      envelope,
    );
  return root;
}

/** The middle of the engine: [u, y, v]. */
export const engineSpot = (L: Layout): Vec3 =>
  L.name === 'wide' ? [5.25, 1.12, -3.75] : [2.2, 0.95, -6.15];
