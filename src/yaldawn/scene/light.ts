// The light of the sky: four phases (dawn, day, dusk, night) as values that blend. Each phase
// sets the sky gradient, the sun, the lights, the fog, the warm edge on the clouds, and the
// stars. The phase data is plain values, so Vitest can test the blend in Node.
import {
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  type Object3D,
  PointLight,
  type Scene,
  Vector3,
} from 'three';
import { renderProfile } from '../../lib/profile';

export type Phase = 'dawn' | 'day' | 'dusk' | 'night';
export const PHASES: readonly Phase[] = ['dawn', 'day', 'dusk', 'night'];

type Hex = string;
type Dir = readonly [number, number, number];

/** One phase as data. Directions point from the scene to the light. */
export interface PhaseSpec {
  /** The sky from the top down to the horizon. The horizon is also the fog color. */
  skyTop: Hex;
  skyMid: Hex;
  skyLow: Hex;
  horizon: Hex;
  /** The sun (or the moon at night): the light that casts the shadows. */
  sun: Hex;
  sunI: number;
  sunDir: Dir;
  /** The disc in the sky. It sits low, behind the temple, at dawn. */
  disc: Hex;
  discDir: Dir;
  discSize: number;
  /** The glow of the sky around the disc. */
  halo: number;
  hemiSky: Hex;
  hemiGround: Hex;
  hemiI: number;
  /** A soft light from the side of the viewer. It casts no shadow. */
  fill: Hex;
  fillI: number;
  /** The warm edge light on the clouds. */
  rim: Hex;
  rimI: number;
  /** The color of the inside of a cloud (the arrival). */
  mist: Hex;
  /** 0 hides the stars, 1 shows them fully. */
  stars: number;
}

export const PHASE_SPECS: Readonly<Record<Phase, PhaseSpec>> = {
  dawn: {
    skyTop: '#2f3f93',
    skyMid: '#8a72c4',
    skyLow: '#f39a8e',
    horizon: '#ffd3a6',
    sun: '#ffe2bd',
    sunI: 2.7,
    sunDir: [-0.8, 0.5, -0.3],
    disc: '#fff1cf',
    discDir: [-0.3, 0.07, -1],
    discSize: 0.06,
    halo: 0.9,
    hemiSky: '#eeedf9',
    hemiGround: '#fff2e6',
    hemiI: 1.55,
    fill: '#fff0e4',
    fillI: 0.8,
    rim: '#ffb08a',
    rimI: 0.75,
    mist: '#fff3ea',
    stars: 0,
  },
  day: {
    skyTop: '#3f7ee0',
    skyMid: '#79aef0',
    skyLow: '#c4defa',
    horizon: '#eaf3fd',
    sun: '#fff6e6',
    sunI: 2.4,
    sunDir: [-0.7, 0.75, -0.2],
    disc: '#fffdf2',
    discDir: [-0.32, 0.55, -1],
    discSize: 0.05,
    halo: 0.45,
    hemiSky: '#eef3ff',
    hemiGround: '#f6f1ea',
    hemiI: 1.5,
    fill: '#ffffff',
    fillI: 0.55,
    rim: '#fff4e4',
    rimI: 0.2,
    mist: '#f7faff',
    stars: 0,
  },
  dusk: {
    skyTop: '#25235f',
    skyMid: '#874a96',
    skyLow: '#ee7356',
    horizon: '#ffae6c',
    sun: '#ffa66e',
    sunI: 2.5,
    sunDir: [0.8, 0.45, -0.3],
    disc: '#ffd59a',
    discDir: [0.34, 0.05, -1],
    discSize: 0.065,
    halo: 1,
    hemiSky: '#e2d4ea',
    hemiGround: '#ffd8bc',
    hemiI: 1.45,
    fill: '#ffe2d6',
    fillI: 0.65,
    rim: '#ff8c5c',
    rimI: 0.7,
    mist: '#ffe4d6',
    stars: 0.25,
  },
  night: {
    skyTop: '#060a22',
    skyMid: '#111a46',
    skyLow: '#25316a',
    horizon: '#3a4880',
    sun: '#b4c4ff',
    sunI: 1.1,
    sunDir: [-0.4, 0.75, -0.5],
    disc: '#eef2ff',
    discDir: [-0.45, 0.32, -1],
    discSize: 0.035,
    halo: 0.35,
    hemiSky: '#7685c8',
    hemiGround: '#2c3263',
    hemiI: 1.35,
    fill: '#8d9be0',
    fillI: 0.45,
    rim: '#8fa2ff',
    rimI: 0.35,
    mist: '#5a6699',
    stars: 1,
  },
};

/** The look of one moment: the values of a phase, or a blend of two. */
export interface Look {
  skyTop: Color;
  skyMid: Color;
  skyLow: Color;
  horizon: Color;
  sun: Color;
  sunI: number;
  sunDir: Vector3;
  disc: Color;
  discDir: Vector3;
  discSize: number;
  halo: number;
  hemiSky: Color;
  hemiGround: Color;
  hemiI: number;
  fill: Color;
  fillI: number;
  rim: Color;
  rimI: number;
  mist: Color;
  stars: number;
}

export function newLook(): Look {
  return {
    skyTop: new Color(),
    skyMid: new Color(),
    skyLow: new Color(),
    horizon: new Color(),
    sun: new Color(),
    sunI: 0,
    sunDir: new Vector3(0, 1, 0),
    disc: new Color(),
    discDir: new Vector3(0, 0, -1),
    discSize: 0,
    halo: 0,
    hemiSky: new Color(),
    hemiGround: new Color(),
    hemiI: 0,
    fill: new Color(),
    fillI: 0,
    rim: new Color(),
    rimI: 0,
    mist: new Color(),
    stars: 0,
  };
}

const COLORS = [
  'skyTop',
  'skyMid',
  'skyLow',
  'horizon',
  'sun',
  'disc',
  'hemiSky',
  'hemiGround',
  'fill',
  'rim',
  'mist',
] as const;
const NUMBERS = ['sunI', 'discSize', 'halo', 'hemiI', 'fillI', 'rimI', 'stars'] as const;

/** Writes the values of a phase into `out`. */
export function lookOf(spec: PhaseSpec, out: Look = newLook()): Look {
  for (const k of COLORS) out[k].set(spec[k]);
  for (const k of NUMBERS) out[k] = spec[k];
  out.sunDir.set(...spec.sunDir).normalize();
  out.discDir.set(...spec.discDir).normalize();
  return out;
}

/** Writes the blend of a and b into `out`: k = 0 gives a, k = 1 gives b. */
export function mixLooks(a: Look, b: Look, k: number, out: Look): Look {
  for (const c of COLORS) out[c].lerpColors(a[c], b[c], k);
  for (const n of NUMBERS) out[n] = a[n] + (b[n] - a[n]) * k;
  out.sunDir.lerpVectors(a.sunDir, b.sunDir, k).normalize();
  out.discDir.lerpVectors(a.discDir, b.discDir, k).normalize();
  return out;
}

export function copyLook(src: Look, out: Look): Look {
  return mixLooks(src, src, 0, out);
}

/** Slow at both ends. */
const smooth = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** The fog in front of the camera, in units of distance from the camera. */
export interface FogRange {
  near: number;
  far: number;
}

export interface SkyLight {
  /** The look of this frame. Read it; do not write it. */
  readonly look: Look;
  readonly phase: Phase;
  /** Eases to the phase in `seconds`. 0 jumps. */
  setPhase(phase: Phase, seconds: number): void;
  /** The sun clears the temple gable (dawn after the deadline), eased in `seconds`. */
  setRise(on: boolean, seconds: number): void;
  /** The quiet warm sun that stays after a passed read. Eased. */
  setGlory(on: boolean): void;
  /** The full light of a passed read: the sun flares and a warm light floods the scene. It eases back. */
  flare(): void;
  /**
   * Steps the blend and sets the lights and the fog. `veil` is 0 above the clouds and 1 inside
   * them: the fog closes in and takes the color of the inside of a cloud.
   */
  update(dt: number, fog: FogRange, veil: number): void;
  dispose(): void;
}

/** The shadow covers this square around the middle of the set. It stays still, so no shadow swims. */
const SHADOW_HALF = 17;
const SHADOW_MID = new Vector3(0, 0, -1.5);
const SUN_DIST = 40;
/** The warm light of a passed read, and the level of its quiet form. */
const WARM = new Color('#ffe2a8');
const GOLD = new Color('#ffc65a');
const GLORY_QUIET = 0.3;
/** The full light holds this long before it eases back (s). */
const FLARE_HOLD_S = 4;

export function createSkyLight(scene: Scene): SkyLight {
  const hemi = new HemisphereLight();
  const sun = new DirectionalLight();
  sun.castShadow = true;
  const size = renderProfile().shadowMapSize;
  sun.shadow.mapSize.set(size, size);
  Object.assign(sun.shadow.camera, {
    left: -SHADOW_HALF,
    right: SHADOW_HALF,
    top: SHADOW_HALF,
    bottom: -SHADOW_HALF,
    near: 1,
    far: SUN_DIST * 2,
  });
  sun.shadow.camera.updateProjectionMatrix();
  // A soft edge. The normal bias moves the test point off each flat face, so faces that turn
  // away from the sun show no stripes.
  sun.shadow.radius = 4;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.target.position.copy(SHADOW_MID);
  const fill = new DirectionalLight();
  fill.position.set(5, 7, 16);
  // A warm glow in the temple, from the vapour of the tripod: the roof hides the sun there, so
  // without it the Pythia stands in shade. It casts no shadow.
  const temple = new PointLight('#ffd6a0', 7, 7, 1.6);
  temple.position.set(0, 3.4, -3.3);
  const fog = new Fog('#ffffff', 40, 160);
  scene.fog = fog;
  const parts: Object3D[] = [hemi, sun, sun.target, fill, temple];
  scene.add(...parts);

  /** The blend of the phases, before the rise and the glory. */
  const base = newLook();
  const look = newLook();
  const from = newLook();
  const to = newLook();
  let phase: Phase = 'dawn';
  lookOf(PHASE_SPECS.dawn, base);
  copyLook(base, look);
  let blend: { t: number; dur: number } | null = null;
  /** The rise of the sun over the gable, 0 to 1, and where it goes. */
  let rise = 0;
  let riseTo = 0;
  let riseRate = 1;
  /** The warm light, 0 to 1, the quiet level, and the time since a flare (s), -1 with none. */
  let glory = 0;
  let quiet = false;
  let flareT = -1;

  /** Adds the rise and the glory to the blend of the phases. */
  function finish(dt: number): void {
    rise += Math.sign(riseTo - rise) * Math.min(Math.abs(riseTo - rise), dt * riseRate);
    let want = quiet ? GLORY_QUIET : 0;
    if (flareT >= 0) {
      flareT += dt;
      if (flareT < FLARE_HOLD_S) want = 1;
      else flareT = -1;
    }
    // Fast in, slow out.
    glory += (want - glory) * (1 - Math.exp(-dt * (want > glory ? 2.5 : 0.7)));
    copyLook(base, look);
    const r = smooth(rise);
    if (r > 0) {
      look.discDir.y += 0.14 * r;
      look.discDir.normalize();
      look.sunDir.y += 0.12 * r;
      look.sunDir.normalize();
      look.halo += 0.1 * r;
      look.sunI += 0.25 * r;
    }
    const g = glory;
    if (g > 0.001) {
      look.sunI += 1.4 * g;
      look.hemiI += 0.5 * g;
      look.hemiSky.lerp(WARM, 0.45 * g);
      look.fill.lerp(WARM, 0.5 * g);
      look.fillI += 0.35 * g;
      look.sun.lerp(WARM, 0.3 * g);
      look.disc.lerp(GOLD, 0.5 * g);
      look.discSize *= 1 + 0.9 * g;
      look.halo += 0.9 * g;
      look.rim.lerp(GOLD, 0.4 * g);
      look.rimI += 0.5 * g;
    }
  }

  return {
    look,
    get phase() {
      return phase;
    },
    setPhase(next, seconds) {
      phase = next;
      lookOf(PHASE_SPECS[next], to);
      if (seconds <= 0) {
        copyLook(to, base);
        blend = null;
        return;
      }
      copyLook(base, from);
      blend = { t: 0, dur: seconds };
    },
    setRise(on, seconds) {
      riseTo = on ? 1 : 0;
      if (seconds <= 0) rise = riseTo;
      else riseRate = 1 / seconds;
    },
    setGlory(on) {
      quiet = on;
    },
    flare() {
      flareT = 0;
    },
    update(dt, range, veil) {
      if (blend) {
        blend.t += dt;
        const k = smooth(blend.t / blend.dur);
        mixLooks(from, to, k, base);
        if (blend.t >= blend.dur) blend = null;
      }
      finish(dt);
      hemi.color.copy(look.hemiSky);
      hemi.groundColor.copy(look.hemiGround);
      hemi.intensity = look.hemiI;
      sun.color.copy(look.sun);
      sun.intensity = look.sunI;
      sun.position.copy(sun.target.position).addScaledVector(look.sunDir, SUN_DIST);
      fill.color.copy(look.fill);
      fill.intensity = look.fillI;
      // Inside a cloud, the fog closes in and takes the mist color.
      fog.color.copy(look.horizon).lerp(look.mist, veil);
      fog.near = range.near * (1 - veil);
      fog.far = range.far + (7 - range.far) * veil;
    },
    dispose() {
      scene.remove(...parts);
      sun.dispose();
      fill.dispose();
      temple.dispose();
      hemi.dispose();
      if (scene.fog === fog) scene.fog = null;
    },
  };
}
