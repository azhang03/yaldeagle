// Puff, the oxygen mask. He lives in a piece of the cabin ceiling that lies on the rubble. When a
// person is needed, he rises on his hose like a snake from a basket and waves his straps.
import { InstancedMesh, MathUtils, Mesh, MeshBasicMaterial, Object3D, Vector3 } from 'three';
import { UP, clamp01, kit, smooth, unitCyl } from '../../lib/box-kit';
import type { Model } from '../scene/types';

export interface Mask extends Model {
  readonly update: (dt: number, t: number) => void;
  /** Up: he asks for help. Down: he sleeps on his panel. `still`: with no motion. */
  setUp(on: boolean, still?: boolean): void;
}

const YELLOW = '#ffd21f';
const YELLOW_DARK = '#e0a90c';
const PANEL = '#e9e2d3';
/** The number of pieces of the hose. */
const HOSE = 11;
/** Where the hose leaves the panel. */
const ROOT = new Vector3(0, 0.36, -0.12);

export function buildMask(): Mask {
  const k = kit();
  const d = kit(k.paint, false);

  // The rubble, and the ceiling panel on it.
  for (const [x, z, s, r, c] of [
    [-0.42, 0.12, 0.34, 0.4, '#8d857a'],
    [0.4, 0.2, 0.3, 1.1, '#9b9286'],
    [0.1, 0.42, 0.24, 0.2, '#7d766c'],
    [-0.2, 0.44, 0.18, 0.9, '#9b9286'],
    [0.55, -0.12, 0.26, 0.7, '#7d766c'],
    [-0.55, -0.16, 0.22, 0.1, '#9b9286'],
  ] as const)
    k.box([s, s * 0.6, s * 0.9], [x, s * 0.28, z], c, [0.1, r, 0.14]);
  const panel = k.sub([0, 0.2, 0]);
  panel.rotation.set(0.1, 0, -0.06);
  k.box([1.1, 0.12, 0.72], [0, 0.03, 0], PANEL, null, panel);
  k.box([0.5, 0.02, 0.4], [0, 0.095, -0.08], '#3a3f4d', null, panel);
  k.box([0.5, 0.36, 0.04], [0, 0.24, -0.32], PANEL, [-0.35, 0, 0], panel);
  for (const x of [-0.42, 0.42]) {
    k.cyl(0.07, 0.03, [x, 0.1, 0.16], '#9aa1ad', null, panel);
    k.box([0.12, 0.02, 0.06], [x, 0.1, -0.12], '#9aa1ad', null, panel);
  }

  // The head: a cup with its closed end up front, and two eyes on top.
  const head = k.sub();
  const flat: [number, number, number] = [Math.PI / 2, 0, 0];
  k.cyl(0.31, 0.09, [0, 0, -0.06], YELLOW_DARK, flat, head);
  k.cyl(0.27, 0.16, [0, 0, 0.05], YELLOW, flat, head);
  k.cyl(0.2, 0.1, [0, 0, 0.17], YELLOW, flat, head);
  k.box([0.17, 0.07, 0.02], [0, -0.09, 0.225], '#7a4a08', null, head);
  k.box([0.1, 0.03, 0.01], [0, -0.115, 0.238], '#ff7d8e', null, head);
  for (const s of [-1, 1]) {
    k.box([0.24, 0.25, 0.16], [s * 0.15, 0.28, 0.04], '#ffffff', null, head);
    k.box([0.27, 0.06, 0.2], [s * 0.15, 0.425, 0.04], YELLOW_DARK, null, head);
  }
  const eyes = d.sub([0, 0.29, 0.125], head);
  for (const s of [-1, 1]) d.box([0.11, 0.14, 0.02], [s * 0.12, 0, 0], '#1b1b22', null, eyes);
  const lids = d.sub([0, 0.28, 0.125], head);
  for (const s of [-1, 1]) {
    d.box([0.25, 0.26, 0.02], [s * 0.15, 0, 0], YELLOW, null, lids);
    d.box([0.2, 0.03, 0.02], [s * 0.15, -0.07, 0.012], '#7a4a08', null, lids);
  }

  // The air bag under the cup. It fills and empties.
  const bag = k.sub([0, -0.26, 0.02], head);
  k.box([0.26, 0.3, 0.12], [0, -0.16, 0], '#dff3f7', null, bag);
  k.box([0.12, 0.08, 0.1], [0, 0.02, 0], '#4fc48c', null, bag);
  k.box([0.16, 0.03, 0.01], [0, -0.2, 0.065], '#4fc48c', null, bag);

  // The two straps are his arms.
  const straps = [-1, 1].map((s) => {
    const g = k.sub([s * 0.27, 0, 0], head);
    k.beam([0, 0, 0], [s * 0.24, 0.1, 0], 0.05, '#ff8a1f', g);
    k.beam([s * 0.24, 0.09, 0], [s * 0.34, 0.32, 0], 0.05, '#ff8a1f', g);
    k.box([0.12, 0.12, 0.06], [s * 0.36, 0.37, 0], '#ff8a1f', null, g);
    return g;
  });

  k.fuse();
  d.fuse();

  // The call light on the panel.
  const lamp = new MeshBasicMaterial({ color: '#4a3a22' });
  const light = new Mesh(unitCyl, lamp);
  light.scale.set(0.08, 0.05, 0.08);
  light.position.set(0, 0.12, 0.25);
  panel.add(light);
  const off = lamp.color.clone();
  const on = lamp.color.clone().set('#ff9d1f');

  const hose = new InstancedMesh(unitCyl, k.paint('#f4f1e6'), HOSE);
  hose.castShadow = true;
  hose.frustumCulled = false;
  k.g.add(hose);

  const place = new Object3D();
  const end = new Vector3();
  const bend = new Vector3();
  const a = new Vector3();
  const b = new Vector3();
  const curve = (out: Vector3, f: number): Vector3 => {
    const g = 1 - f;
    return out
      .copy(ROOT)
      .multiplyScalar(g * g)
      .addScaledVector(bend, 2 * g * f)
      .addScaledVector(end, f * f);
  };

  let up = false;
  let clock = 9;
  let from = 0;
  let rise = 0;

  function update(dt: number, t: number): void {
    clock += dt;
    // Up on a spring that goes past the end and comes back. Down in a soft fall.
    rise = up
      ? 1 + (from - 1) * Math.exp(-4.2 * clock) * Math.cos(11 * clock)
      : from * (1 - smooth(clock / 0.7));
    const awake = clamp01(rise);

    const sway = Math.sin(t * 1.9) * 0.09 * awake;
    end.set(
      0.12 * (1 - awake) + sway,
      MathUtils.lerp(0.5, 1.12, rise) + Math.sin(t * 3.8) * 0.02 * awake,
      MathUtils.lerp(0.24, 0.06, awake),
    );
    bend.set(-0.34 * (1 - awake) - sway * 1.6, MathUtils.lerp(0.34, 0.72, rise), -0.26);
    head.position.copy(end);
    head.rotation.set(
      MathUtils.lerp(-0.95, -0.12, awake) + Math.sin(t * 1.3) * 0.02,
      sway * 1.5,
      MathUtils.lerp(0.35, 0, awake) - sway * 0.9,
    );

    for (let i = 0; i < HOSE; i++) {
      curve(a, i / HOSE);
      curve(b, (i + 1) / HOSE);
      place.position.copy(a).add(b).multiplyScalar(0.5);
      b.sub(a);
      const r = i % 2 ? 0.05 : 0.068;
      place.scale.set(r, b.length() * 1.08, r);
      place.quaternion.setFromUnitVectors(UP, b.normalize());
      place.updateMatrix();
      hose.setMatrixAt(i, place.matrix);
    }
    hose.instanceMatrix.needsUpdate = true;

    // He blinks when he is awake.
    const open = awake > 0.35 && t % 4.3 > 0.14;
    eyes.visible = open;
    lids.visible = !open;
    eyes.position.x = Math.sin(t * 0.9) * 0.025;
    const breath = Math.sin(t * (up ? 3.2 : 1.4));
    bag.scale.set(1 + breath * 0.12, 0.92 + breath * 0.08, 1 + breath * 0.35);
    bag.rotation.x = (1 - awake) * 0.9;
    straps.forEach((g, i) => {
      const s = i ? 1 : -1;
      // The right one of the picture waves, the other one only swings.
      const wave = i ? Math.sin(t * 8.5) * 0.42 + 0.1 : Math.sin(t * 2.4) * 0.12 - 0.5;
      g.rotation.z = s * MathUtils.lerp(-1.5, wave, awake);
    });
    lamp.color.lerpColors(off, on, awake * (0.72 + 0.28 * Math.sin(t * 4)));
  }
  update(0, 0);

  return {
    root: k.g,
    height: 1.6,
    update,
    setUp(v, still = false) {
      if (v !== up) {
        from = rise;
        up = v;
        clock = 0;
      }
      if (still) clock = 9;
    },
  };
}
