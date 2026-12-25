// Puddle, the dog at the server racks. A shaggy sheepdog sits in a paddling pool with an ice bag
// on his head and drinks from a coconut. The hotter the racks get, the longer his tongue is.
// Next to him, cockpit dials hang on a broken stand.
import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  type Group,
  InstancedMesh,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
} from 'three';
import { type Vec3, clamp01, kit, smooth, unitBox, unitCyl } from '../../lib/box-kit';
import type { Model } from '../scene/types';

export interface Dog extends Model {
  readonly update: (dt: number, t: number) => void;
  /** The heat of the machines, 0 to 1. null: not known, and the lights are grey. */
  setHeat(k: number | null): void;
  /** The load of the machines, 0 to 1. null: not known. */
  setLoad(k: number | null): void;
  /** The needles of the dials, from the left. A share is 0 to 1. Null is no value. */
  setDials(values: { share: number | null }[]): void;
}

const FUR = '#f08a35';
const FUR_DARK = '#c9641c';
const MUZZLE = '#fff4dc';
const RACK = '#39414f';
/** The middle of the pool. */
const POOL: Vec3 = [0.3, 0, 0.3];
/** The middle of each dial in the space of its board. */
const DIALS: readonly (readonly [number, number])[] = [
  [-0.24, 0.24],
  [0.24, 0.24],
  [0, 0.66],
];
const LED_ROWS = 6;
const LED_COLS = 3;
const DROPS = 6;
/** The seconds from one sip to the next. */
const SIP = 13;

/** A soft round spot of light. */
function glowTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  if (x) {
    const g = x.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#000000');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
  }
  return new CanvasTexture(c);
}

export function buildDog(): Dog {
  const k = kit();
  // Small moving parts that cast no shadow.
  const d = kit(k.paint, false);

  // The racks lean away from each other and frame the dog.
  const racks: Group[] = [];
  for (const s of [-1, 1]) {
    const r = k.sub([0.24 + s * 0.46, 0, -0.62]);
    r.rotation.set(-0.04, s * -0.08, s * -0.045);
    k.box([0.62, 1.75, 0.5], [0, 0.875, 0], RACK, null, r);
    k.box([0.5, 1.6, 0.02], [0, 0.88, 0.255], '#1a1f29', null, r);
    for (let i = 0; i < LED_ROWS; i++)
      k.box([0.46, 0.17, 0.02], [0, 0.42 + i * 0.215, 0.27], '#2b3240', null, r);
    racks.push(r);
  }

  // The pool: a ring of fat blocks with water in it.
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const p: Vec3 = [POOL[0] + Math.sin(a) * 0.53, 0.1, POOL[2] + Math.cos(a) * 0.53];
    // Every second block is a little smaller, so no two faces lie in one plane.
    if (i % 2) k.box([0.31, 0.2, 0.14], p, '#ff6fae', [0, a, 0]);
    else k.box([0.3, 0.185, 0.12], p, '#ffffff', [0, a, 0]);
  }
  k.cyl(0.51, 0.14, [POOL[0], 0.07, POOL[2]], '#49c9f2');

  // The dog sits in the water with his feet over the edge.
  const [px, , pz] = POOL;
  k.box([0.54, 0.5, 0.42], [px, 0.36, pz - 0.1], FUR);
  for (const s of [-1, 1]) {
    k.box([0.17, 0.17, 0.44], [px + s * 0.2, 0.22, pz + 0.36], FUR);
    k.box([0.23, 0.25, 0.1], [px + s * 0.2, 0.25, pz + 0.6], MUZZLE);
    k.box([0.11, 0.1, 0.02], [px + s * 0.2, 0.23, pz + 0.656], '#ff9db0');
  }

  // The head is the biggest part of him, with half-shut eyes and a wide smile.
  const head = k.sub([px, 0.6, pz + 0.04]);
  k.box([0.98, 0.66, 0.54], [0, 0.35, 0], FUR, null, head);
  for (const s of [-1, 1]) {
    k.box([0.15, 0.56, 0.3], [s * 0.56, 0.32, -0.02], FUR_DARK, [0, 0, s * 0.16], head);
    k.box([0.32, 0.3, 0.04], [s * 0.24, 0.47, 0.275], '#ffffff', null, head);
    k.box([0.15, 0.17, 0.02], [s * 0.21, 0.42, 0.3], '#1c1a1e', null, head);
    k.box([0.05, 0.05, 0.02], [s * 0.21 + 0.03, 0.46, 0.312], '#ffffff', null, head);
    k.box([0.35, 0.11, 0.07], [s * 0.24, 0.585, 0.285], FUR_DARK, null, head);
    // The ends of the smile go up.
    k.box([0.05, 0.12, 0.02], [s * 0.3, 0.18, 0.4], '#6b1f2a', [0, 0, s * -0.35], head);
  }
  k.box([0.76, 0.27, 0.14], [0, 0.155, 0.325], MUZZLE, null, head);
  k.box([0.58, 0.055, 0.02], [0, 0.125, 0.4], '#6b1f2a', null, head);
  k.box([0.22, 0.12, 0.12], [0, 0.29, 0.38], '#22201f', null, head);
  // The ice bag, far back on his head.
  k.cyl(0.25, 0.11, [0.05, 0.72, -0.08], '#4f9df0', [0, 0, -0.1], head);
  k.cyl(0.16, 0.08, [0.06, 0.8, -0.08], '#9fd2ff', [0, 0, -0.1], head);
  k.cyl(0.08, 0.06, [0.07, 0.86, -0.08], '#ffffff', [0, 0, -0.1], head);

  const tongue = d.sub([0.12, 0.12, 0.41], head);
  d.box([0.17, 0.2, 0.05], [0, -0.1, 0], '#ff5f86', null, tongue);
  d.box([0.03, 0.18, 0.02], [0, -0.09, 0.03], '#d93f68', null, tongue);

  // The right arm of the picture holds the coconut.
  const arm = k.sub([px + 0.46, 0.42, pz + 0.04]);
  k.box([0.16, 0.16, 0.5], [0.02, -0.04, 0.12], FUR, null, arm);
  k.cyl(0.15, 0.22, [0, 0.03, 0.42], '#7a4a2a', null, arm);
  k.cyl(0.13, 0.03, [0, 0.145, 0.42], '#ffffff', null, arm);
  k.beam([0, 0.1, 0.42], [-0.05, 0.36, 0.38], 0.035, '#ff4d4d', arm);
  k.box([0.16, 0.02, 0.16], [0.09, 0.25, 0.42], '#ffd23f', [0, 0, -0.35], arm);

  // The dials on their broken stand.
  const stand = k.sub([-0.86, 0, 0.42]);
  k.beam([0.1, 0, -0.1], [0, 0.5, -0.04], 0.07, '#8b8f98', stand);
  k.beam([-0.28, 0, -0.2], [0, 0.42, -0.06], 0.05, '#6f737c', stand);
  k.box([0.34, 0.05, 0.26], [0.1, 0.025, -0.08], '#6f737c', [0, 0.3, 0], stand);
  const board = k.sub([0, 0.32, 0], stand);
  board.rotation.set(-0.3, 0, 0.13);
  k.box([0.96, 0.46, 0.07], [0, 0.24, -0.05], '#59606e', null, board);
  k.box([0.5, 0.42, 0.07], [0, 0.66, -0.05], '#59606e', null, board);
  for (const [x, y] of DIALS) {
    k.cyl(0.215, 0.06, [x, y, 0], '#e9edf2', [Math.PI / 2, 0, 0], board);
    k.cyl(0.18, 0.02, [x, y, 0.03], '#12161f', [Math.PI / 2, 0, 0], board);
    for (let i = 0; i <= 6; i++) {
      const a = dialAngle(i / 6);
      const c = i > 4 ? '#ff4538' : i > 3 ? '#ffb52e' : '#5fe08a';
      const at: Vec3 = [x - Math.sin(a) * 0.145, y + Math.cos(a) * 0.145, 0.044];
      k.box([0.035, 0.055, 0.01], at, c, [0, 0, a], board);
    }
    // The grey rest pin.
    k.box([0.045, 0.045, 0.02], [x, y - 0.14, 0.045], '#8a8f99', null, board);
  }

  if (racks[0]) k.box([0.07, 0.3, 0.07], [0, 1.86, 0], '#6f7a8c', null, racks[0]);

  k.fuse();
  d.fuse();

  // The lights on the racks. Each rack has its own set, so they lean with it.
  const place = new Object3D();
  const color = new Color();
  const ledMat = new MeshBasicMaterial();
  const leds = racks.map((r) => {
    const m = new InstancedMesh(unitBox, ledMat, LED_ROWS * LED_COLS);
    for (let i = 0; i < LED_ROWS * LED_COLS; i++) {
      place.position.set(
        -0.15 + (i % LED_COLS) * 0.15,
        0.42 + Math.floor(i / LED_COLS) * 0.215,
        0.285,
      );
      place.scale.set(0.1, 0.075, 0.02);
      place.updateMatrix();
      m.setMatrixAt(i, place.matrix);
      m.setColorAt(i, color.set('#46e07c'));
    }
    r.add(m);
    return m;
  });

  // The fan on top of the left rack.
  const fan = d.sub([0, 1.98, 0.08], racks[0]);
  const blades = new Mesh(unitBox, k.paint('#cfd6e2'));
  blades.scale.set(0.4, 0.07, 0.02);
  const blades2 = new Mesh(unitBox, k.paint('#cfd6e2'));
  blades2.scale.set(0.07, 0.4, 0.02);
  fan.add(blades, blades2);

  const needles = new InstancedMesh(unitBox, new MeshBasicMaterial(), DIALS.length);
  board.add(needles);
  const dials = DIALS.map(() => ({ a: Math.PI, to: Math.PI, live: false }));

  const drops = new InstancedMesh(
    unitCyl,
    new MeshLambertMaterial({ color: '#58c4ff', emissive: '#1b5f93' }),
    DROPS,
  );
  drops.frustumCulled = false;
  drops.visible = false;
  head.add(drops);

  const glowMat = new MeshBasicMaterial({
    map: glowTexture(),
    color: '#000000',
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const glow = new Mesh(new PlaneGeometry(3.4, 2.8), glowMat);
  glow.rotation.x = -Math.PI / 2;
  glow.position.set(0, 0.03, 0.1);
  k.g.add(glow);

  const COOL = new Color('#46e07c');
  const WARM = new Color('#ffa32b');
  const HOT = new Color('#ff3b2a');
  const DULL = new Color('#6b7484');
  const heatColor = new Color();
  let heat = 0;
  let heatTo = 0;
  let known = false;
  let load = 0;
  let loadTo = 0;
  // The blink of the lights runs on its own clock, so a new load does not make it jump.
  let blink = 0;

  function update(dt: number, t: number): void {
    heat = MathUtils.damp(heat, heatTo, 2.5, dt);
    load = MathUtils.damp(load, loadTo, 2.5, dt);
    if (!known) heatColor.copy(DULL);
    else if (heat < 0.5) heatColor.lerpColors(COOL, WARM, heat * 2);
    else heatColor.lerpColors(WARM, HOT, heat * 2 - 1);

    blink += dt * (0.7 + load * 7);
    leds.forEach((m, n) => {
      for (let i = 0; i < LED_ROWS * LED_COLS; i++) {
        const on = Math.sin(blink * (1 + ((i * 7) % 5) * 0.23) + i * 2.1 + n) > -0.35;
        m.setColorAt(i, color.copy(heatColor).multiplyScalar(on ? 1 : 0.22));
      }
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
    fan.rotation.z -= dt * (0.8 + load * 16);
    glowMat.color.copy(heatColor).multiplyScalar(known ? 0.12 + heat * 0.6 : 0.04);

    // He pants: slowly when it is cool, quickly when it is hot.
    const pant = Math.sin(t * (2 + Math.round(heatTo * 3) * 2));
    const sip = t % SIP;
    const drink = smooth((sip - 8) / 0.9) * (1 - smooth((sip - 11) / 0.9));
    head.rotation.x = 0.02 * pant + drink * 0.1;
    head.rotation.z = Math.sin(t * 0.5) * 0.04;
    tongue.scale.y = (0.7 + heat * 1.3 + pant * 0.05) * (1 - drink * 0.75);
    // The coconut goes around the head, to the front of the mouth.
    arm.rotation.set(-0.1 * drink, -0.6 * drink, 0);
    arm.position.z = POOL[2] + 0.04 + drink * 0.34;

    const sweat = clamp01((heat - 0.35) / 0.5);
    drops.visible = sweat > 0;
    if (drops.visible) {
      for (let i = 0; i < DROPS; i++) {
        const f = (t * 0.55 + i * 0.37) % 1;
        const side = i % 2 ? 1 : -1;
        const size = sweat * Math.sin(Math.PI * f) ** 0.5;
        place.position.set(
          side * (0.44 + (i % 3) * 0.08),
          0.66 - f * f * 0.62,
          0.34 - (i % 3) * 0.04,
        );
        place.scale.set(0.05 * size + 1e-4, 0.12 * size + 1e-4, 0.05 * size + 1e-4);
        place.updateMatrix();
        drops.setMatrixAt(i, place.matrix);
      }
      drops.instanceMatrix.needsUpdate = true;
    }

    dials.forEach((n, i) => {
      const at = DIALS[i];
      if (!at) return;
      n.a = MathUtils.damp(n.a, n.to, 4, dt);
      const a = n.a + (n.live ? Math.sin(t * 5 + i * 2) * 0.02 : 0);
      place.position.set(at[0] - Math.sin(a) * 0.05, at[1] + Math.cos(a) * 0.05, 0.058);
      place.rotation.set(0, 0, a);
      place.scale.set(0.035, 0.17, 0.012);
      place.updateMatrix();
      needles.setMatrixAt(i, place.matrix);
      needles.setColorAt(i, color.set(n.live ? '#ffffff' : '#7b808a'));
    });
    place.rotation.set(0, 0, 0);
    needles.instanceMatrix.needsUpdate = true;
    if (needles.instanceColor) needles.instanceColor.needsUpdate = true;
  }
  update(0, 0);

  return {
    root: k.g,
    height: 2.1,
    update,
    setHeat(v) {
      known = v !== null;
      heatTo = clamp01(v ?? 0);
    },
    setLoad(v) {
      loadTo = clamp01(v ?? 0);
    },
    setDials(values) {
      dials.forEach((n, i) => {
        const share = values[i]?.share ?? null;
        n.live = share !== null;
        n.to = share === null ? Math.PI : dialAngle(share);
      });
    },
  };
}

/** The turn of a needle: 0 is at the lower left, 1 at the lower right. */
function dialAngle(share: number): number {
  return (0.5 - clamp01(share)) * Math.PI * 1.5;
}
