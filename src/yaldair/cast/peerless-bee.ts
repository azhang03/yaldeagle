// The bee, an aura of the idle. Five flat black rings lie on an egg that you cannot see, around
// him and his blade. The egg stands upright and each ring is level, so they go straight down, all
// the time. A dry brush paints them. A small bee, a drawing in black and bone white, circles him.
// It cuts a black hole in one circle on the ground, and the rubble turns down into it as water
// down a drain. He sits over the hole until the rubble comes back.
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  type CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Euler,
  Group,
  IcosahedronGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  Quaternion,
  RepeatWrapping,
  SphereGeometry,
  Vector3,
} from 'three';
import { clamp01, ease, smooth, texture, type Vec3 } from '../../lib/box-kit';
import { mergeParts, type Part } from '../../lib/fuse';
import { createRandom } from '../../lib/rng';
import { SHOW } from './peerless-cycle';
import { INK, inkOnGround, type Aura, type AuraContext } from './peerless-kit';

const TAU = Math.PI * 2;
/** The pale parts of the bee. */
const BONE = '#f3eee2';

// The rings.

/** The egg that the rings lie on: its half width, its half height, and the height of its middle. */
const EGG = { r: 0.9, h: 1.2, y: 1.11 } as const;
/** Half the width of the tape at the middle of the egg. */
const TAPE = 0.085;
const RINGS = 5;
/** The straight pieces of one ring. */
const PIECES = 80;
/** The turn of the tape about the long axis, in radians for each second. */
const SPIN = -0.5;
/** The seconds of the show when the first ring comes in, and when the last ring has its turn. */
const RINGS_IN = 1.3;
const RINGS_OUT = 12.3;
/** The part of the egg that a ring goes down in one second. */
const FLOW = 1 / 6.5;

/**
 * How far the flow of the rings is. Ring number i is at the part `flow - i / 5` of its way: 0 is
 * the top of the egg, 1 is the bottom. The first rings come in fast, and the last ones go fast.
 */
function flowAt(s: number): number {
  const u = Math.max(0, s - RINGS_IN);
  const out = clamp01((s - RINGS_OUT) / 1.9);
  return FLOW * u + 0.86 * ease(u / 1.7) + 0.8 * out * out;
}
const LAST = Math.floor(flowAt(RINGS_OUT) * RINGS);

/** The part of the way of the ring in this slot, or -1 when the slot has no ring. */
function ringAt(slot: number, flow: number): number {
  const way = flow - slot / RINGS;
  const part = way - Math.floor(way);
  const ring = Math.round((flow - part) * RINGS);
  return ring < 0 || ring > LAST || part <= 0 ? -1 : part;
}

/** Half the angle that the tape covers on the egg. It is less than `polar`, so no ring turns over. */
function tapeAngle(polar: number): number {
  const sin = Math.sin(polar);
  const along = Math.hypot(EGG.r * Math.cos(polar), EGG.h * sin);
  return (TAPE * sin * (2 - sin)) / along;
}

/** The rings around the middle of the egg. `pose` puts them at a second of the show. */
function buildRings(): { mesh: Mesh; pose(s: number): void } {
  const row = PIECES + 1;
  const position = new BufferAttribute(new Float32Array(RINGS * row * 2 * 3), 3);
  position.setUsage(DynamicDrawUsage);
  const uv = new Float32Array(RINGS * row * 2 * 2);
  const index: number[] = [];
  const cos = new Float32Array(row);
  const sin = new Float32Array(row);
  // The width of the tape: 1 is full. The brush presses a little harder at three places. They are
  // even around the ring and turn with the tape, so no side of a ring looks heavier.
  const wide = new Float32Array(row);
  for (let i = 0; i < row; i++) {
    const a = (i / PIECES) * TAU;
    cos[i] = Math.cos(a);
    sin[i] = Math.sin(a);
    wide[i] = 0.88 + 0.12 * Math.cos(a * 3);
  }
  for (let ring = 0; ring < RINGS; ring++) {
    for (let i = 0; i < row; i++) {
      const v = (ring * row + i) * 2;
      const u = i / PIECES + ring * 0.37;
      uv.set([u, 1, u, 0], v * 2);
      if (i < PIECES) index.push(v, v + 1, v + 2, v + 2, v + 1, v + 3);
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', position);
  shape.setAttribute('uv', new BufferAttribute(uv, 2));
  shape.setIndex(index);
  const mesh = new Mesh(
    shape,
    new MeshBasicMaterial({ map: brushPicture(), side: DoubleSide, alphaTest: 0.5 }),
  );
  // The points move in each frame, so the bounds of the shape are not correct.
  mesh.frustumCulled = false;
  return {
    mesh,
    pose(s) {
      const flow = flowAt(s);
      const cs = Math.cos(s * SPIN);
      const sn = Math.sin(s * SPIN);
      let v = 0;
      for (let slot = 0; slot < RINGS; slot++) {
        const part = ringAt(slot, flow);
        // A slot with no ring lies on the top point of the egg and has no area.
        const polar = Math.max(0, part) * Math.PI;
        const half = part < 0 ? 0 : tapeAngle(polar);
        for (let i = 0; i < row; i++) {
          const c = cos[i] ?? 0;
          const n = sin[i] ?? 0;
          const x = c * cs - n * sn;
          const z = n * cs + c * sn;
          const reach = half * (wide[i] ?? 1);
          for (let side = -1; side <= 1; side += 2) {
            const a = polar + side * reach;
            const r = EGG.r * Math.sin(a);
            position.setXYZ(v++, x * r, EGG.h * Math.cos(a), z * r);
          }
        }
      }
      position.needsUpdate = true;
    },
  };
}

// The pictures of the tape and of the wings.

function picture(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d');
  if (x) draw(x);
  return texture(c);
}

/**
 * Tape from a dry brush: ragged edges, and pale scratches along it. It goes along a ring once and
 * has no seam.
 */
function brushPicture(): CanvasTexture {
  const w = 2048;
  const h = 96;
  const random = createRandom(77);
  const map = picture(w, h, (x) => {
    x.lineCap = 'round';
    // Each stroke has a second copy one turn away, so it can go over the seam.
    const stroke = (from: number, y: number, long: number, wide: number, color: string): void => {
      x.strokeStyle = color;
      x.lineWidth = wide;
      const bend = (random() - 0.5) * 5;
      for (const turn of [0, -w]) {
        x.beginPath();
        x.moveTo(from + turn, y);
        x.quadraticCurveTo(from + long / 2 + turn, y + bend, from + long + turn, y);
        x.stroke();
      }
    };
    x.fillStyle = INK;
    x.fillRect(0, 19, w, h - 38);
    for (let i = 0; i < 84; i++) {
      const y = 4 + random() * 17;
      stroke(random() * w, i % 2 ? y : h - y, 120 + random() * 420, 3 + random() * 3, INK);
    }
    // A long scratch near each edge, with breaks. It keeps a ring apart from the hole behind it.
    for (let from = 0; from < w; from += 256) {
      for (const y of [23, h - 23])
        stroke(from + random() * 60, y, 200 + random() * 60, 3, '#5d5774');
    }
    // The other scratches come in groups.
    for (let group = 0; group < 12; group++) {
      const from = random() * w;
      const edge = random() < 0.5 ? 1 : -1;
      const middle = h / 2 + edge * random() * 30;
      for (let i = 0; i < 7; i++) {
        const y = middle + (random() - 0.5) * 22;
        if (y < 12 || y > h - 12) continue;
        const tone = random() < 0.25 ? '#8f899f' : '#4f4a62';
        stroke(from + random() * 90, y, 50 + random() * 200, 1 + random() * 1.4, tone);
      }
    }
  });
  map.wrapS = RepeatWrapping;
  return map;
}

/**
 * The wings of one side: a long one and a short one, with veins. The root is at the left edge of
 * the picture, at the middle of its height.
 */
function wingPicture(): CanvasTexture {
  return picture(256, 256, (x) => {
    x.lineJoin = 'round';
    x.lineCap = 'round';
    x.strokeStyle = INK;
    x.fillStyle = BONE;
    const wing = (edge: () => void, veins: readonly (readonly number[])[]): void => {
      x.beginPath();
      edge();
      x.closePath();
      x.fill();
      x.lineWidth = 6;
      for (const vein of veins) {
        x.beginPath();
        for (let i = 0; i < vein.length; i += 2) x.lineTo(vein[i] ?? 0, vein[i + 1] ?? 0);
        x.stroke();
      }
      x.lineWidth = 12;
      x.beginPath();
      edge();
      x.closePath();
      x.stroke();
    };
    // The short one is behind. The front of the bee is at the top of the picture.
    wing(() => {
      x.moveTo(8, 132);
      x.bezierCurveTo(60, 130, 150, 160, 158, 200);
      x.bezierCurveTo(158, 236, 110, 246, 84, 222);
      x.bezierCurveTo(50, 194, 24, 160, 8, 132);
    }, [
      [8, 132, 84, 176, 150, 200],
      [84, 176, 88, 224],
      [112, 187, 134, 156],
    ]);
    wing(() => {
      x.moveTo(8, 128);
      x.bezierCurveTo(60, 60, 170, 8, 238, 14);
      x.bezierCurveTo(258, 40, 238, 104, 196, 128);
      x.bezierCurveTo(140, 152, 60, 146, 8, 128);
    }, [
      [8, 128, 90, 88, 170, 62, 244, 44],
      [8, 128, 100, 118, 180, 100, 238, 78],
      [90, 88, 100, 118, 108, 146],
      [140, 72, 150, 108, 166, 140],
      [196, 56, 196, 94, 214, 112],
      [120, 78, 130, 38],
      [186, 58, 184, 18],
    ]);
  });
}

// The insect.

/**
 * The bee as an insect. It faces +z, and its origin is the middle of its chest. Each wing turns
 * about its own origin: first the one on +x, then the one on -x.
 */
function buildInsect(): { root: Group; wings: readonly [Mesh, Mesh] } {
  const root = new Group();
  const parts: Part[] = [];
  const none: Vec3 = [0, 0, 0];
  const add = (
    geometry: BufferGeometry,
    color: string,
    p: Vec3,
    r: Vec3 = none,
    s: Vec3 = [1, 1, 1],
  ): void => {
    const matrix = new Matrix4().compose(
      new Vector3(...p),
      new Quaternion().setFromEuler(new Euler(...r)),
      new Vector3(...s),
    );
    parts.push({ geometry, matrix, color: new Color(color) });
  };

  // The chest is a ball of rough hair, and the head is a smaller one.
  const hair = new IcosahedronGeometry(0.056, 1);
  const p = hair.getAttribute('position');
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // The same corner of two faces gets the same push.
    v.multiplyScalar(1 + 0.14 * Math.sin(v.x * 210 + v.y * 330 + v.z * 170));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  add(hair, INK, none);
  add(new SphereGeometry(0.036, 10, 8), INK, [0, -0.008, 0.07], none, [1.15, 1, 0.9]);
  // The eyes and the feelers.
  for (const side of [-1, 1]) {
    add(new SphereGeometry(0.014, 8, 6), BONE, [side * 0.032, 0.004, 0.084]);
    add(
      new CylinderGeometry(0.004, 0.006, 0.07, 5),
      INK,
      [side * 0.022, 0.04, 0.1],
      [0.7, 0, -side * 0.35],
    );
  }

  // The abdomen: slices of an egg, pale and dark in turn. It hangs from the chest, and the sting
  // is at its end.
  const tilt = Math.PI / 2 - 0.75;
  const below = (down: number): Vec3 => [0, -down * Math.cos(tilt), -down * Math.sin(tilt)];
  const radius = (u: number): number => 0.066 * Math.sin(Math.PI * (0.16 + 0.72 * u)) ** 0.8;
  const slices = 6;
  const slice = 0.027;
  const waist = 0.05;
  const sting = 0.13;
  for (let i = 0; i < slices; i++) {
    add(
      new CylinderGeometry(radius(i / slices), radius((i + 1) / slices), slice, 14),
      i % 2 === 0 ? BONE : INK,
      below(waist + (i + 0.5) * slice),
      [tilt, 0, 0],
    );
  }
  add(new ConeGeometry(0.015, sting, 8), INK, below(waist + slices * slice + sting / 2 - 0.004), [
    tilt + Math.PI,
    0,
    0,
  ]);
  root.add(new Mesh(mergeParts(parts, true), new MeshBasicMaterial({ vertexColors: true })));

  const paper = new MeshBasicMaterial({ map: wingPicture(), side: DoubleSide, alphaTest: 0.5 });
  const wing = (side: 1 | -1): Mesh => {
    const x = side * 0.2;
    const z = 0.1;
    const shape = new BufferGeometry();
    const corners = new Float32Array([0, 0, z, x, 0, z, 0, 0, -z, x, 0, -z]);
    shape.setAttribute('position', new BufferAttribute(corners, 3));
    shape.setAttribute('uv', new BufferAttribute(new Float32Array([0, 1, 1, 1, 0, 0, 1, 0]), 2));
    shape.setIndex([0, 1, 2, 2, 1, 3]);
    const mesh = new Mesh(shape, paper);
    mesh.position.set(side * 0.03, 0.04, 0);
    root.add(mesh);
    return mesh;
  };
  return { root, wings: [wing(1), wing(-1)] };
}

// The path of the bee.

/** The angle of the bee when the show starts: in front of him, to the left of the picture. */
const START = 2.2;
/** The seconds of the show when the bee starts to cut the hole, and when the circle is complete. */
const CUT = [0.15, 1.35] as const;
/** The circle around him: above the pommel and outside the small rings. */
const ORBIT = { r: 0.78, y: 1.91, seconds: 3.6 } as const;
/** The size of the bee: about 0.3 long with its sting. */
const SMALL = 0.8;

/** The angle of the bee around him. It flies fast while it cuts. */
function angleAt(s: number): number {
  return START + (s / ORBIT.seconds) * TAU + 4.6 * smooth((s - CUT[0]) / (CUT[1] - CUT[0]));
}

// The hole and the rubble.

/** The radius of the hole. */
const HOLE = 0.98;
/** The pieces of the hole around its circle. */
const FAN = 144;

/** A black disc with radius 1, as a fan from the angle START. Its draw range shows a part of it. */
function buildHole(): Mesh {
  const points = new Float32Array((FAN + 2) * 3);
  const index: number[] = [];
  for (let i = 0; i <= FAN; i++) {
    const a = START + (i / FAN) * TAU;
    points.set([Math.cos(a), 0, Math.sin(a)], (i + 1) * 3);
    if (i < FAN) index.push(0, i + 2, i + 1);
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(points, 3));
  shape.setIndex(index);
  return new Mesh(shape, inkOnGround());
}

/**
 * Moves the rubble. gone: 0 (all of it is there, as before) to 1 (it is in the hole). It turns
 * and gets small on its way down.
 */
function drain(seat: Object3D): (gone: number) => void {
  const deep = new Box3().setFromObject(seat).max.y + 0.12;
  const from = seat.position.clone();
  const scale = seat.scale.clone();
  const turn = seat.rotation.y;
  return (gone) => {
    const wide = 1 - gone * 0.75;
    seat.position.y = from.y - deep * gone * gone;
    seat.scale.set(scale.x * wide, scale.y, scale.z * wide);
    seat.rotation.y = turn + gone * gone * 2.6;
    seat.visible = gone < 1;
  };
}

// The show.

export function buildBee(c: AuraContext): Aura {
  const root = new Group();
  const rings = buildRings();
  const hole = buildHole();
  const insect = buildInsect();
  root.add(hole, rings.mesh, insect.root);
  const sink = drain(c.seat);

  // The egg and the hole are a little toward the blade, so the sheath stays inside the rings.
  const [bladeX, , bladeZ] = c.marks.sword;
  const center = new Vector3(bladeX * 0.15, EGG.y, bladeZ * 0.15);
  // Above the pool of light of his place (0.012) and under the web and the centipede.
  hole.position.set(center.x, 0.014, center.z);

  const low = new Vector3();
  function fly(s: number, out: Vector3): void {
    const a = angleAt(s);
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    out.set(
      center.x + cos * ORBIT.r,
      ORBIT.y + Math.sin(s * 5.2) * 0.035,
      center.z + sin * ORBIT.r,
    );
    // It starts low on the edge of the hole, and at the end it goes down into the hole.
    const up = smooth((s - CUT[1] + 0.1) / 1.2);
    const back = smooth((s - 12.9) / 1.4);
    if (up < 1) out.lerp(low.set(cos * HOLE * 0.97, 0.2, sin * HOLE * 0.97), 1 - up);
    else if (back > 0) out.lerp(low.set(cos * 0.6, -0.5, sin * 0.6), back);
  }
  const here = new Vector3();
  const next = new Vector3();

  return {
    root,
    length: SHOW.bee,
    pose(s, t, k) {
      // As k falls, the rings and the bee go into the hole, the rubble rises, and the hole shuts.
      const pull = smooth(k);
      const there = pull > 0.001 && s > 0 && s < SHOW.bee;

      // The hole follows the bee around the first circle. At the end it shuts under the rubble.
      const lap = clamp01((angleAt(s) - START) / TAU);
      const wide = HOLE * (1 - smooth((s - 14.2) / 0.75)) * smooth(k * 1.4);
      hole.visible = there && wide > 0.001;
      hole.scale.set(wide, 1, wide);
      hole.geometry.setDrawRange(0, 3 * Math.ceil(FAN * lap));

      const gone = Math.min(clamp01((s - 1.05) / 1.1), 1 - clamp01((s - 13.1) / 1.2));
      sink(there ? smooth(gone) * smooth((k - 0.3) / 0.7) : 0);

      rings.mesh.visible = there && s > RINGS_IN;
      if (rings.mesh.visible) {
        rings.mesh.position.copy(center).multiplyScalar(pull);
        rings.mesh.scale.setScalar(pull);
        rings.pose(s);
      }

      const size = pull * smooth((s - 0.02) / 0.25);
      insect.root.visible = there && size > 0.01 && s < 14.3;
      if (!insect.root.visible) return;
      fly(s, here);
      fly(s + 0.04, next);
      next.sub(here);
      insect.root.position.copy(here).multiplyScalar(pull);
      insect.root.scale.setScalar(size * SMALL);
      // It looks where it flies, and it leans into the turn.
      const pitch = -Math.atan2(next.y, Math.hypot(next.x, next.z)) * 0.7;
      insect.root.rotation.set(pitch, Math.atan2(next.x, next.z), -0.22, 'YXZ');
      const beat = 0.25 + Math.sin(t * 74) * 0.6;
      insect.wings[0].rotation.z = beat;
      insect.wings[1].rotation.z = -beat;
    },
  };
}
