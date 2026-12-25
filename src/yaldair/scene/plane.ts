// The toy airliner of YaldAir: the front of the body with its open door, the yellow slide, the
// open cargo hatch, the landing lights, and the engine that came off.
//
// In the space of the plane, x runs from the tip of the nose to the torn end, y is up, and +z is
// the side that the viewer sees. An angle on the body starts at +z and turns up: 0 is the side,
// 90 is the top.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  Vector3,
} from 'three';
import { type Vec3, clamp, deg, kit, texture } from '../../lib/box-kit';
import type { Layout } from './layout';
import { bake, between, paint, sheet } from './wreck-kit';

/** The radius of the body. */
export const RADIUS = 1.25;
/** The height of the middle of the body over the floor at the nose. The belly sits in the floor. */
const LIFT = 1.02;
/** The nose points down by this angle. */
const PITCH = deg(1.8);
const SIDES = 16;
const FACET = 360 / SIDES;
/** The distance from the middle to the flat of a side. */
const FLAT = RADIUS * Math.cos(deg(FACET / 2));

const WHITE = '#f1efe9';
const BELLY = '#b9bcc2';
const NAVY = '#223a78';
const CORAL = '#ee5f3b';
const GLASS = '#17203a';

/** The door, from the tip of the nose. It goes from the side up the round of the body. */
const DOOR = { x0: 2.22, x1: 3.04, a0: -FACET / 2, a1: 2.5 * FACET };
/** The width of the cargo hatch and its angles. */
const HATCH = { w: 1.15, a0: -1.5 * FACET, a1: FACET / 2 };

/** One ring of a round body: its place on x, its radius, and the height of its middle. */
type Ring = readonly [x: number, r: number, y: number];
type Point = [number, number, number];

/** Flat triangles from quads. Each quad gives its corners against the clock, seen from outside. */
function quads(list: readonly (readonly [Point, Point, Point, Point])[]): BufferGeometry {
  const pos = new Float32Array(list.length * 18);
  let o = 0;
  for (const [a, b, c, d] of list)
    for (const p of [a, b, c, a, c, d]) {
      pos.set(p, o);
      o += 3;
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** The skin of the body: a point for each place and angle, on the flat sides. */
function skin(rings: readonly Ring[]): {
  corners: Point[][];
  /** A point on the skin, `off` over it. */
  on(x: number, a: number, off?: number): Point;
  /** A sheet that lies on the skin. The left and right edges can slant: x at a0 and at a1. */
  sheet(
    left: [number, number],
    right: [number, number],
    a0: number,
    a1: number,
    off: number,
  ): BufferGeometry;
} {
  const corners = rings.map(([x, r, y], i): Point[] =>
    Array.from({ length: SIDES }, (_, k) => {
      const a = deg((k - 0.5) * FACET);
      // The nose is crumpled like a can: its first rings are uneven.
      const dent = i > 0 && i < 5 ? 1 + between(-0.05, 0.05) : 1;
      const slip = i > 0 && i < 5 ? between(-0.035, 0.035) : 0;
      return [x + slip, y + r * dent * Math.sin(a), r * dent * Math.cos(a)];
    }),
  );
  const mix = (p: Point, q: Point, t: number): Point => [
    p[0] + (q[0] - p[0]) * t,
    p[1] + (q[1] - p[1]) * t,
    p[2] + (q[2] - p[2]) * t,
  ];
  const on = (x: number, a: number, off = 0): Point => {
    let i = 0;
    while (i < rings.length - 2 && x > (rings[i + 1]?.[0] ?? 0)) i++;
    const x0 = rings[i]?.[0] ?? 0;
    const x1 = rings[i + 1]?.[0] ?? 1;
    const t = clamp((x - x0) / (x1 - x0), 0, 1);
    const f = a / FACET + 0.5;
    const k = Math.floor(f);
    const at = (ring: number, side: number): Point =>
      corners[ring]?.[((side % SIDES) + SIDES) % SIDES] ?? [0, 0, 0];
    const p = mix(
      mix(at(i, k), at(i, k + 1), f - k),
      mix(at(i + 1, k), at(i + 1, k + 1), f - k),
      t,
    );
    return [p[0], p[1] + off * Math.sin(deg(a)), p[2] + off * Math.cos(deg(a))];
  };
  return {
    corners,
    on,
    sheet(left, right, a0, a1, off) {
      // Cut at each edge of the body, so the sheet lies flat on each side.
      const cuts = [a0];
      for (let k = Math.ceil(a0 / FACET - 0.5) + 0.5; k * FACET < a1 - 0.01; k++)
        if (k * FACET > a0 + 0.01) cuts.push(k * FACET);
      cuts.push(a1);
      const list: [Point, Point, Point, Point][] = [];
      const uv: number[] = [];
      const N = Math.max(1, Math.ceil((Math.max(...right) - Math.min(...left)) / 0.35));
      const edge = (e: [number, number], a: number): number =>
        e[0] + ((e[1] - e[0]) * (a - a0)) / (a1 - a0);
      for (let j = 1; j < cuts.length; j++) {
        const lo = cuts[j - 1] ?? a0;
        const hi = cuts[j] ?? a1;
        for (let n = 0; n < N; n++) {
          const point = (s: number, a: number): Point => {
            const l = edge(left, a);
            return on(l + (edge(right, a) - l) * s, a, off);
          };
          const s0 = n / N;
          const s1 = (n + 1) / N;
          list.push([point(s0, lo), point(s1, lo), point(s1, hi), point(s0, hi)]);
          const v0 = (lo - a0) / (a1 - a0);
          const v1 = (hi - a0) / (a1 - a0);
          uv.push(s0, v0, s1, v0, s1, v1, s0, v0, s1, v1, s0, v1);
        }
      }
      const g = quads(list);
      g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
      return g;
    },
  };
}

/** The name on the side: a badge with a blocky eagle, then "Yald" and "Air" in two colors. */
function livery(w: number, h: number): Mesh['material'] {
  const H = 256;
  const W = Math.round((H * w) / h);
  const [cv, x] = sheet(W, H);
  x.fillStyle = WHITE;
  x.fillRect(0, 0, W, H);
  // The eagle: a white head, a brown back, and a yellow beak that points the way of the plane.
  const s = H / 16;
  const block = (c: string, bx: number, by: number, bw: number, bh: number): void => {
    x.fillStyle = c;
    x.fillRect(bx * s, by * s, bw * s, bh * s);
  };
  block(NAVY, 0.6, 1.2, 13.6, 13.6);
  block(CORAL, 0.6, 13, 13.6, 1.8);
  block('#ffffff', 4.2, 3, 6.6, 5.6);
  block('#ffffff', 5.4, 2.2, 4.2, 1);
  block('#6b4326', 5.4, 8.6, 6.4, 4.4);
  block('#8a5a34', 9, 7.6, 3.6, 4.2);
  block('#ffc32b', 1.8, 5.2, 2.8, 1.7);
  block('#e59a12', 1.8, 6.6, 1.4, 1.3);
  block('#17203a', 5.4, 4.6, 1.4, 1.5);
  block('#6b4326', 5, 3.8, 2.4, 0.7);
  const left = 15.6 * s;
  const room = W - left - 0.6 * s;
  let px = H * 0.98;
  const font = (): string =>
    `italic 900 ${px}px "Arial Black", "Helvetica Neue", system-ui, sans-serif`;
  x.font = font();
  const full = x.measureText('YaldAir').width;
  if (full > room) {
    px *= room / full;
    x.font = font();
  }
  x.textBaseline = 'alphabetic';
  const base = H * 0.5 + px * 0.34;
  x.fillStyle = NAVY;
  x.fillText('Yald', left, base);
  x.fillStyle = CORAL;
  x.fillText('Air', left + x.measureText('Yald').width, base);
  const map = texture(cv);
  map.anisotropy = 8;
  return paint('#ffffff', map);
}

export interface Plane {
  root: Group;
  /** A place on the cockpit window. +z points out of the glass, y runs up along it. */
  windshield: Group;
  /** The middle of the cargo hatch sill, the door sill, and the landing lights, in room space. */
  hatch: Vector3;
  door: Vector3;
  lights: Vector3[];
  /** The point of the middle line of the plane at x from the nose, on the floor. */
  floorAt(x: number): Vector3;
}

/** Builds the plane at its place in the room. */
export function buildPlane(layout: Layout): Plane {
  const { nose, yaw, tail } = layout.plane;
  const root = new Group();
  root.position.set(nose[0], 0, nose[1]);
  root.rotation.y = yaw;
  const body = new Group();
  body.position.y = LIFT;
  body.rotation.z = PITCH;
  root.add(body);

  // The hatch lies at the stop of the walk.
  const along = (u: number, v: number): number =>
    (u - nose[0]) * Math.cos(yaw) - (v - nose[1]) * Math.sin(yaw);
  const hx = along(layout.walk.hatch[0], layout.walk.hatch[1]);
  const h0 = hx - HATCH.w / 2;
  const h1 = hx + HATCH.w / 2;

  const rings: Ring[] = [
    [0, 0.26, -0.36],
    [0.07, 0.5, -0.34],
    [0.17, 0.46, -0.31],
    [0.27, 0.72, -0.27],
    [0.38, 0.67, -0.24],
    [0.52, 0.9, -0.18],
    [0.85, 1.05, -0.1],
    [1.25, 1.17, -0.04],
    [1.7, 1.235, -0.01],
    [DOOR.x0, RADIUS, 0],
    [DOOR.x1, RADIUS, 0],
    [h0, RADIUS, 0],
    [h1, RADIUS, 0],
    [tail, RADIUS, 0],
  ];
  const { corners, on, sheet: lay } = skin(rings);
  const part = (g: BufferGeometry, c: string, cast = false): void => {
    const m = new Mesh(g, paint(c));
    m.castShadow = cast;
    shell.add(m);
  };
  const shell = new Group();

  // The skin. The door and the hatch are holes in it.
  const white: [Point, Point, Point, Point][] = [];
  const grey: [Point, Point, Point, Point][] = [];
  const crushed: [Point, Point, Point, Point][] = [];
  for (let i = 0; i < rings.length - 1; i++) {
    const x0 = rings[i]?.[0] ?? 0;
    for (let k = 0; k < SIDES; k++) {
      const a = k * FACET > 180 ? k * FACET - 360 : k * FACET;
      if (x0 === DOOR.x0 && a > DOOR.a0 && a < DOOR.a1) continue;
      if (x0 === h0 && a > HATCH.a0 && a < HATCH.a1) continue;
      const n = (k + 1) % SIDES;
      const p = corners[i]?.[k];
      const q = corners[i + 1]?.[k];
      const r = corners[i + 1]?.[n];
      const s = corners[i]?.[n];
      if (!p || !q || !r || !s) continue;
      const dull = a < -40 && a > -140;
      (i === 1 || i === 3 ? crushed : dull ? grey : white).push([p, q, r, s]);
    }
  }
  part(quads(white), WHITE, true);
  part(quads(grey), BELLY, true);
  part(quads(crushed), '#cfcdc8', true);
  // The tip of the nose: a black cap, a little flat.
  const tip = corners[0] ?? [];
  part(
    quads(
      tip.map((p, i): [Point, Point, Point, Point] => {
        const n = tip[(i + 1) % tip.length] ?? p;
        const c: Point = [-0.05, -0.36, 0];
        return [c, p, n, c];
      }),
    ),
    '#3a3f49',
  );
  // The torn end: teeth of skin, a dark ring, and bent ribs.
  const last = corners.at(-1) ?? [];
  part(
    quads(
      last.flatMap((p, i): [Point, Point, Point, Point][] => {
        const n = last[(i + 1) % last.length] ?? p;
        const long = i % 2 ? between(0.05, 0.16) : between(0.2, 0.42);
        const m: Point = [p[0] + long, ((p[1] + n[1]) / 2) * 1.04, ((p[2] + n[2]) / 2) * 1.04];
        return [
          [p, m, m, n],
          [n, m, m, p],
        ];
      }),
    ),
    '#d5d3cd',
  );

  // The stripe: a wide navy line with a coral line under it. It stops at the door and the hatch.
  const stripe = (x0: number, x1: number): void => {
    if (x1 - x0 < 0.1) return;
    part(lay([x0, x0], [x1, x1], -4, FACET / 2 - 0.4, 0.008), NAVY);
    part(lay([x0, x0], [x1, x1], -FACET / 2 + 0.4, -4, 0.008), CORAL);
  };
  stripe(0.98, DOOR.x0 - 0.04);
  stripe(DOOR.x1 + 0.04, h0 - 0.04);
  stripe(h1 + 0.04, tail - 0.05);

  // The cockpit glass: a side window, and two front windows that meet at the top.
  for (const side of [1, -1]) {
    const glass = (
      left: [number, number],
      right: [number, number],
      a0: number,
      a1: number,
      c: string,
      off: number,
    ): void => {
      if (side > 0) part(lay(left, right, a0, a1, off), c);
      else part(lay([left[1], left[0]], [right[1], right[0]], 180 - a1, 180 - a0, off), c);
    };
    glass([0.88, 1.02], [1.62, 1.44], 21, 58, '#dadde2', 0.006);
    glass([0.95, 1.06], [1.54, 1.4], 24, 55, GLASS, 0.014);
    glass([0.5, 0.62], [0.86, 1.0], 24, 88.6, '#dadde2', 0.006);
    glass([0.55, 0.67], [0.82, 0.96], 28, 87, GLASS, 0.014);
  }

  const k = kit(paint, false);
  /** A box on a flat side of the body, `off` over it. */
  const plate = (x: number, a: number, w: number, h: number, t: number, c: string, off = 0): void =>
    k.box(
      [w, h, t],
      [x, Math.sin(deg(a)) * (FLAT + off + t / 2), Math.cos(deg(a)) * (FLAT + off + t / 2)],
      c,
      [-deg(a), 0, 0],
    );
  const disc = (x: number, a: number, r: number, t: number, c: string, off = 0): void =>
    k.cyl(
      r,
      t,
      [x, Math.sin(deg(a)) * (FLAT + off + t / 2), Math.cos(deg(a)) * (FLAT + off + t / 2)],
      c,
      [Math.PI / 2 - deg(a), 0, 0],
    );

  // The cabin windows, in the row over the stripe. Some are still lit.
  let i = 0;
  for (let x = DOOR.x1 + 0.42; x < tail - 0.3; x += 0.46, i++) {
    disc(x, FACET, 0.165, 0.012, '#c3c6cc');
    disc(x, FACET, 0.125, 0.018, i % 5 === 1 || i % 5 === 2 || i % 7 === 6 ? '*#ffd58c' : GLASS);
  }

  // The name, on the two sides over the windows, where the camera looks at it straight.
  const nameX0 = DOOR.x1 + 0.28;
  const inside = along(layout.bounds.u1, nose[1]) - 0.35;
  const nameW = Math.min(inside - nameX0, 5.3);
  const nameH = 2 * FACET * deg(1) * RADIUS;
  const name = new Mesh(
    lay(
      [nameX0, nameX0],
      [nameX0 + nameW, nameX0 + nameW],
      1.5 * FACET + 0.5,
      3.5 * FACET - 0.5,
      0.008,
    ),
    livery(nameW, nameH),
  );
  shell.add(name);

  // The door frame and the warm cabin behind it.
  const mid = (DOOR.x0 + DOOR.x1) / 2;
  const width = DOOR.x1 - DOOR.x0;
  const sill = Math.sin(deg(DOOR.a0)) * RADIUS;
  const head = Math.sin(deg(DOOR.a1)) * RADIUS;
  for (const a of [0, FACET, 2 * FACET])
    for (const s of [-1, 1]) plate(mid + s * (width / 2 + 0.035), a, 0.07, 0.5, 0.03, '#8d939d');
  plate(mid, DOOR.a1 + 2, width + 0.14, 0.07, 0.035, '#8d939d');
  k.box([width, 0.05, 1.1], [mid, sill - 0.02, FLAT - 0.56], '*#8a5a30');
  k.box([width, head - sill + 0.16, 0.04], [mid, (head + sill) / 2, 0.12], '*#5b3519');
  const bend = Math.sin(deg(1.5 * FACET)) * RADIUS;
  for (const s of [-1, 1]) {
    const x = mid + s * (width / 2 + 0.01);
    k.box([0.03, bend - sill, 0.9], [x, (bend + sill) / 2, 0.58], '*#744621');
    k.box([0.03, head - bend, 0.56], [x, (head + bend) / 2, 0.4], '*#744621');
  }
  k.box([width * 0.7, 0.07, 0.03], [mid, 0.62, 0.16], '*#ffe2ab');
  // Two seats look out of the door.
  for (const s of [-1, 1]) {
    k.box([0.28, 0.46, 0.1], [mid + s * 0.19, sill + 0.3, 0.3], '*#2c4486');
    k.box([0.22, 0.12, 0.11], [mid + s * 0.19, sill + 0.56, 0.3], '*#d9cdb8');
  }

  // The hatch: a dark hold with bags, and its cover folded down to the floor as a ramp.
  const hy = Math.sin(deg(HATCH.a0)) * RADIUS;
  k.box([HATCH.w, 0.04, 1.0], [hx, hy - 0.01, 0.5], '#3b3a3d');
  k.box([HATCH.w, 1.2, 0.04], [hx, hy + 0.55, 0.02], '*#241d1b');
  for (const s of [-1, 1]) {
    k.box([0.03, 1.1, 1.0], [hx + s * (HATCH.w / 2 + 0.01), hy + 0.5, 0.5], '*#2e2624');
    plate(hx + s * (HATCH.w / 2 + 0.03), 0, 0.06, 0.5, 0.03, '#8d939d');
    plate(hx + s * (HATCH.w / 2 + 0.03), -FACET, 0.06, 0.5, 0.03, '#8d939d');
  }
  plate(hx, HATCH.a1 + 1.5, HATCH.w + 0.12, 0.06, 0.035, '#8d939d');
  const bag = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    c: string,
    turn = 0,
  ): void => {
    const g = k.sub([x, y, z]);
    g.rotation.y = turn;
    k.box([w, h, 0.22], [0, h / 2, 0], c, null, g);
    k.box([0.03, h + 0.004, 0.226], [-w * 0.27, h / 2, 0], '#2f2a28', null, g);
    k.box([0.03, h + 0.004, 0.226], [w * 0.27, h / 2, 0], '#2f2a28', null, g);
    k.box([w * 0.34, 0.035, 0.05], [0, h + 0.03, 0], '#2f2a28', null, g);
  };
  bag(hx - 0.33, hy + 0.01, 0.82, 0.42, 0.34, '#9a5b3d', 0.1);
  bag(hx + 0.14, hy + 0.01, 0.78, 0.36, 0.46, '#4d7a78', -0.15);
  bag(hx + 0.4, hy + 0.01, 0.5, 0.36, 0.56, '#a88a43', 0.05);
  bag(hx - 0.3, hy + 0.36, 0.7, 0.36, 0.26, '#6d5a86', -0.1);

  // The door leaf, folded forward along the skin. It hangs a little open.
  const leaf = kit(paint, true);
  leaf.g.position.set(DOOR.x0 - 0.06, 0, 0);
  for (const a of [0, FACET, 2 * FACET]) {
    const d = FLAT + 0.17;
    const at: Vec3 = [-width / 2, Math.sin(deg(a)) * d, Math.cos(deg(a)) * d];
    leaf.box([width - 0.04, 0.5, 0.07], at, '#e6e4de', [-deg(a), 0, 0]);
  }
  const eye = FLAT + 0.215;
  leaf.cyl(
    0.11,
    0.02,
    [-width / 2, Math.sin(deg(2 * FACET)) * eye, Math.cos(deg(2 * FACET)) * eye],
    GLASS,
    [Math.PI / 2 - deg(2 * FACET), 0, 0],
  );
  leaf.box([0.24, 0.06, 0.05], [-width / 2, 0.02, eye], CORAL);
  leaf.g.rotation.y = -0.09;
  shell.add(leaf.g);

  // The landing lights: two at the side of the nose, one under the windows behind the door.
  const lamps: Vec3[] = [];
  const lamp = (x: number, a: number, r: number): void => {
    const p = on(x, a, 0.02);
    const q = on(x, a, 0.07);
    const turn: Vec3 = [Math.PI / 2 - deg(a), 0, 0];
    k.cyl(r + 0.045, 0.1, p, '#5a606b', turn);
    k.cyl(r, 0.03, q, '*#fff6d8', turn);
    lamps.push(on(x, a, 0.1));
  };
  lamp(0.78, -8, 0.13);
  lamp(1.12, -24, 0.13);
  lamp(DOOR.x1 + 0.62, -FACET, 0.13);

  // Scars of the crash: tape over a dent, and scratches along the nose.
  plate(DOOR.x1 + 0.3, 4 * FACET, 0.9, 0.05, 0.004, '#bdbab3');
  plate(DOOR.x1 + 0.7, 4 * FACET, 1.3, 0.04, 0.004, '#c9c6bf');
  plate(5.6, 5 * FACET, 1.6, 0.05, 0.004, '#bdbab3');
  shell.add(k.g);
  body.add(bake(shell));

  // The place for a flat guest on the cockpit glass.
  const windshield = new Group();
  const wx = 0.98;
  const wa = 58;
  windshield.position.set(...on(wx, wa, 0.03));
  const right = new Vector3(...on(wx + 0.3, wa)).sub(new Vector3(...on(wx - 0.3, wa))).normalize();
  const up = new Vector3(...on(wx, wa + 10)).sub(new Vector3(...on(wx, wa - 10))).normalize();
  const out = new Vector3().crossVectors(right, up).normalize();
  up.crossVectors(out, right);
  windshield.matrix.makeBasis(right, up, out);
  windshield.quaternion.setFromRotationMatrix(windshield.matrix);
  body.add(windshield);

  root.updateMatrixWorld(true);
  const room = (x: number, y: number, z: number): Vector3 =>
    body.localToWorld(new Vector3(x, y, z));
  return {
    root,
    windshield,
    hatch: room(hx, hy, FLAT),
    door: room(mid, sill, FLAT),
    lights: lamps.map((p) => room(...p)),
    floorAt: (x) => root.localToWorld(new Vector3(x, 0, 0)),
  };
}

const YELLOW = '#ffd21c';
const YELLOW2 = '#f0b400';
/** The yellow slide from the door sill to its foot on the floor. Both points are in room space. */
export function buildSlide(from: Vector3, foot: readonly [number, number]): Group {
  const k = kit(paint, true);
  const run = Math.hypot(foot[0] - from.x, foot[1] - from.z);
  k.g.position.set(from.x, 0, from.z);
  k.g.rotation.y = Math.atan2(foot[0] - from.x, foot[1] - from.z);
  const top = from.y - 0.06;
  const N = 9;
  // It drops fast at the door and runs out flat at the foot.
  const at = (i: number): [number, number] => {
    const s = i / N;
    return [0.03 + s * (run + 0.04), 0.1 + (top - 0.1) * (1 - s) ** 1.45];
  };
  const W = 0.37;
  for (let i = 0; i < N; i++) {
    const [z0, y0] = at(i);
    const [z1, y1] = at(i + 1);
    const len = Math.hypot(z1 - z0, y1 - y0) + 0.03;
    const tilt = Math.atan2(y0 - y1, z1 - z0);
    const y = (y0 + y1) / 2;
    const z = (z0 + z1) / 2;
    k.box([W * 2, 0.1, len], [0, y - 0.04, z], i % 2 ? YELLOW : '#ffdc45', [tilt, 0, 0]);
    for (const s of [-1, 1])
      k.cyl(0.115, len, [s * W, y + 0.06, z], i % 2 ? YELLOW2 : YELLOW, [Math.PI / 2 + tilt, 0, 0]);
  }
  // The roll at the foot, and two arrows down the middle.
  const [zf, yf] = at(N);
  k.cyl(0.12, W * 2 + 0.2, [0, yf + 0.02, zf + 0.02], YELLOW2, [0, 0, Math.PI / 2]);
  for (const s of [0.36, 0.64]) {
    const i = s * N;
    const [z0, y0] = at(i);
    const [z1, y1] = at(i + 0.5);
    const tilt = Math.atan2(y0 - y1, z1 - z0);
    for (const d of [-1, 1])
      k.box([0.26, 0.02, 0.07], [d * 0.09, y0 + 0.025, z0], '#e2572b', [tilt, d * 0.7, 0]);
  }
  // The merged slide stands at the door.
  const slide = bake(k.g);
  slide.position.copy(k.g.position);
  slide.rotation.copy(k.g.rotation);
  return slide;
}

/** A soft beam from a lamp to a round place on the floor. */
export function lightBeam(
  from: Vector3,
  to: readonly [number, number],
  ru: number,
  rv: number,
  strength: number,
): BufferGeometry {
  const N = 20;
  const pos = new Float32Array(N * 18);
  const col = new Float32Array(N * 18);
  let o = 0;
  // Black adds nothing, so the beam fades out toward the floor and toward its lower side.
  const put = (p: readonly number[], c: number): void => {
    pos.set(p, o);
    col.set([c, c * 0.88, c * 0.62], o);
    o += 3;
  };
  const rim = (i: number, r: number): number[] => {
    const a = (i / N) * Math.PI * 2;
    return [
      from.x + (to[0] + Math.cos(a) * ru - from.x) * r,
      from.y * (1 - r) + 0.03 * r,
      from.z + (to[1] + Math.sin(a) * rv - from.z) * r,
    ];
  };
  for (let i = 0; i < N; i++) {
    const a0 = rim(i, 0.03);
    const b0 = rim(i + 1, 0.03);
    const a1 = rim(i, 0.96);
    const b1 = rim(i + 1, 0.96);
    put(a0, strength);
    put(b1, 0);
    put(a1, 0);
    put(a0, strength);
    put(b0, strength);
    put(b1, 0);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('color', new BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
export const beamMaterial = new MeshBasicMaterial({
  vertexColors: true,
  transparent: true,
  blending: AdditiveBlending,
  depthWrite: false,
});

export interface Engine {
  root: Group;
  fan: Group;
}
/** The engine that came off. Its fan faces +z. */
export function buildEngine(): Engine {
  const N = 14;
  const rings: Ring[] = [
    [0, 0.56, 0],
    [0.05, 0.64, 0],
    [0.16, 0.68, 0],
    [0.62, 0.67, 0],
    [1.0, 0.52, 0],
    [1.3, 0.34, 0],
  ];
  const root = new Group();
  const cowl = new Group();
  // The rings run back along -z from the front lip.
  const point = (
    i: number,
    s: number,
    r = rings[i]?.[1] ?? 0,
    z = -(rings[i]?.[0] ?? 0),
  ): Point => {
    const a = ((s + 0.5) / N) * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r, z];
  };
  const colors = ['#c9ced6', '#aeb4bd', WHITE, NAVY, '#8b9099'];
  for (let i = 0; i < rings.length - 1; i++) {
    const m = new Mesh(
      quads(
        Array.from({ length: N }, (_, s): [Point, Point, Point, Point] => [
          point(i, s),
          point(i + 1, s),
          point(i + 1, s + 1),
          point(i, s + 1),
        ]),
      ),
      paint(colors[i] ?? WHITE),
    );
    m.castShadow = true;
    cowl.add(m);
  }
  // The inside of the lip, and the dark back of the duct.
  cowl.add(
    new Mesh(
      quads(
        Array.from({ length: N }, (_, s): [Point, Point, Point, Point] => [
          point(0, s),
          point(0, s + 1),
          point(0, s + 1, 0.54, -0.3),
          point(0, s, 0.54, -0.3),
        ]),
      ),
      paint('#444a55'),
    ),
  );
  const k = kit(paint, false);
  k.cyl(0.55, 0.02, [0, 0, -0.29], '#14171d', [Math.PI / 2, 0, 0]);
  // The broken pylon that held it to the wing.
  k.box([0.16, 0.34, 0.6], [0.05, 0.78, -0.5], '#aeb4bd', [0.2, 0, 0.15]);
  k.box([0.05, 0.3, 0.05], [0.05, 1.0, -0.3], '#6d737d', [0.5, 0, 0.5]);
  cowl.add(k.g);
  root.add(bake(cowl));
  const f = kit(paint, false);
  for (let b = 0; b < 12; b++) {
    const a = (b / 12) * Math.PI * 2;
    f.box(
      [0.15, 0.4, 0.02],
      [Math.cos(a) * 0.32, Math.sin(a) * 0.32, 0],
      b % 2 ? '#c3c9d2' : '#9aa2ad',
      [0, 0, a - Math.PI / 2 + 0.25],
    );
  }
  f.cyl(0.15, 0.1, [0, 0, 0.04], '#2b2f38', [Math.PI / 2, 0, 0]);
  f.box([0.2, 0.08, 0.02], [0.04, 0.03, 0.1], '#f4f1ea', [0, 0, 0.6]);
  const fan = f.g;
  f.fuse();
  fan.position.z = -0.14;
  root.add(fan);
  return { root, fan };
}
