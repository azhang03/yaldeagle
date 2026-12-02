// The runtime of a figure: it builds the boxes of a model spec, runs the idle motion and the
// acts, and owns the effects that every figure has (the glow, the rest pose, the arrival puff,
// and the sealed scroll). The figure files give the spec and the behaviour.
import {
  type BufferGeometry,
  Color,
  DataTexture,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  type Object3D,
  PlaneGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three';
import { bump, easeOutBack, easeOutCubic, ramp, smoothstep } from '../../../lib/ease';
import { fuseSiblings } from '../../../lib/fuse';
import { kit, painter, unitBox, type Kit } from '../../../yaldaq/scene/kit';
import { CREAM, ROOT, type ModelSpec } from './spec';
import type { Figure, FigureId } from './index';

/** The options of an act. */
export type Opts = Readonly<Record<string, unknown>>;
const NO_OPTS: Opts = Object.freeze({});

/**
 * The joint values of a figure. The idle writes them, the acts add to them, and the result goes
 * through a short smoothing, so a new act never makes a joint jump. x, y, z, yaw, and sy move
 * the whole figure with its props; by (a lift) and bs (a squash) move the body only. a, b, c,
 * and d are free for each figure.
 */
const CHANNELS = [
  'x',
  'y',
  'z',
  'yaw',
  'sy',
  'by',
  'bs',
  'lean',
  'roll',
  'hx',
  'hy',
  'hz',
  'lx',
  'ly',
  'lz',
  'rx',
  'ry',
  'rz',
  'a',
  'b',
  'c',
  'd',
] as const;
export type Channel = (typeof CHANNELS)[number];
export type Pose = Record<Channel, number>;

/** The rest value of a channel: 1 for the squash channels, 0 for the others. */
const restOf = (c: Channel): number => (c === 'sy' || c === 'bs' ? 1 : 0);

const newPose = (): Pose => {
  const p = {} as Pose;
  for (const c of CHANNELS) p[c] = restOf(c);
  return p;
};

/** One-shot act. u goes from 0 to 1 over dur seconds. */
export interface ActDef {
  readonly dur: number;
  /** A new play of this act while it runs does nothing. */
  readonly hold?: boolean;
  /** The acts that this act stops when it starts. */
  readonly stops?: readonly string[];
  /** Runs when the act starts. It can give a new duration. */
  start?(o: Opts): number | void;
  /** Adds the act's motion to the pose. */
  tick?(u: number, p: Pose, o: Opts): void;
  /** Runs when the act ends or stops. It puts the props back. */
  end?(o: Opts): void;
}

/** The live values that a behaviour can read. */
export interface FigureState {
  /** The glow, 0 to 1, eased. */
  glow: number;
  /** The rest, 0 to 1, eased. */
  rest: number;
  /** The growth of the arrival, 1 when the figure is whole. */
  grow: number;
}

export interface Rig {
  /** The group that the set places. Acts never move it. */
  readonly group: Group;
  /** The root part. Acts move it. */
  readonly inner: Group;
  part(name: string): Group;
  mesh(id: string): Mesh;
  /** Box tools with the figure's own painter. New parts go on `inner` by default. */
  readonly kit: Kit;
  /** Keeps a material or a geometry, so dispose frees it. */
  own<T extends Material | BufferGeometry>(x: T): T;
  /** Marks an object as an effect: the clash check and the footprint skip it. */
  fx<T extends Object3D>(o: T): T;
  readonly state: Readonly<FigureState>;
}

export interface Behaviour {
  /** Writes the idle pose for the idle time t into p. p starts at rest (all 0, sy 1). */
  idle(p: Pose, t: number): void;
  /** Puts the free channels on the parts and moves the small props. Runs after the joints. */
  apply?(p: Pose, dt: number, t: number): void;
  readonly acts: Readonly<Record<string, ActDef>>;
  /** Merges the still boxes that the behaviour made outside the kit. The figure's `fuse` calls it. */
  fuse?(): void;
}

export interface FigureInfo {
  readonly id: FigureId;
  readonly name: string;
  readonly line: string;
  readonly spec: ModelSpec;
  /** Where the sealed scroll lands, on the floor of the figure (x, z). */
  readonly sealAt: readonly [number, number];
  readonly behave: (r: Rig) => Behaviour;
  /** The color of the glow. */
  readonly glow?: string;
}

// The soft round spot of the glow: one small texture, made in code, shared by all figures.
let spotTex: DataTexture | null = null;
function spot(): DataTexture {
  if (spotTex) return spotTex;
  const n = 64;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const r = Math.min(1, Math.hypot(x - n / 2 + 0.5, y - n / 2 + 0.5) / (n / 2));
      const i = (y * n + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(255 * (1 - smoothstep(r)) ** 1.1);
    }
  }
  spotTex = new DataTexture(data, n, n);
  spotTex.needsUpdate = true;
  return spotTex;
}

/** How fast the joints follow their targets (1/s). */
const SNAP = 24;
const GLOW_RATE = 3.2;
const REST_RATE = 1.6;
const GLOW_COLOR = '#ffbf3f';
/** The emissive lift at full glow. */
const GLOW_LIFT = 0.05;
const MOTES = 7;
const PUFFS = 9;
const SCROLL_REST_Y = 0.066;

interface Slot {
  readonly name: string;
  readonly def: ActDef;
  on: boolean;
  t: number;
  dur: number;
  o: Opts;
}

/** A small hash of a string, 0 to 1. */
export function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

const _v = new Vector3();

export function makeFigure(info: FigureInfo, arm: string | null): Figure {
  const paint = painter();
  const K = kit(paint);
  const group = new Group();
  group.name = `figure-${info.id}`;
  const inner = K.g;
  inner.userData.part = ROOT;
  group.add(inner);

  const parts = new Map<string, Group>([[ROOT, inner]]);
  for (const ps of info.spec.parts) {
    if (ps.name === ROOT) continue;
    const g = new Group();
    g.name = ps.name;
    g.userData.part = ps.name;
    g.position.set(...ps.pos);
    if (ps.rot) g.rotation.set(...ps.rot);
    if (ps.scale) g.scale.setScalar(ps.scale);
    const parent = parts.get(ps.parent ?? ROOT);
    if (!parent) throw new Error(`${info.id}: no part ${ps.parent}`);
    parent.add(g);
    parts.set(ps.name, g);
  }
  const meshes = new Map<string, Mesh>();
  // The spec boxes with no id. A behaviour does not read them, so `fuse` merges them.
  const plain: Mesh[] = [];
  for (const b of info.spec.boxes) {
    const parent = parts.get(b.part);
    if (!parent) throw new Error(`${info.id}: no part ${b.part}`);
    const m = K.boxRef(b.size, b.pos, b.color, b.rot ?? null, parent);
    if (b.id) {
      m.name = b.id;
      meshes.set(b.id, m);
    } else plain.push(m);
    if (b.joined) m.userData.joined = b.joined;
  }
  const head = parts.get('head');
  if (head) head.rotation.order = 'YXZ';

  const owned: (Material | BufferGeometry)[] = [];
  const state: FigureState = { glow: 0, rest: 0, grow: 1 };
  const rig: Rig = {
    group,
    inner,
    part(name) {
      const g = parts.get(name);
      if (!g) throw new Error(`${info.id}: no part ${name}`);
      return g;
    },
    mesh(id) {
      const m = meshes.get(id);
      if (!m) throw new Error(`${info.id}: no box ${id}`);
      return m;
    },
    kit: K,
    own(x) {
      owned.push(x);
      return x;
    },
    fx(o) {
      o.userData.fx = true;
      return o;
    },
    state,
  };

  const beh = info.behave(rig);

  // The glow: a warm spot behind the figure, a pool of light on its floor, motes that rise,
  // and a small emissive lift of its own colors.
  const glowColor = new Color(info.glow ?? GLOW_COLOR);
  const haloMat = rig.own(
    new SpriteMaterial({ map: spot(), color: glowColor, transparent: true, depthWrite: false }),
  );
  const halo = rig.fx(new Sprite(haloMat));
  inner.add(halo);
  const poolGeo = rig.own(new PlaneGeometry(1, 1));
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = rig.own(
    new MeshBasicMaterial({ map: spot(), color: glowColor, transparent: true, depthWrite: false }),
  );
  const pool = rig.fx(new Mesh(poolGeo, poolMat));
  pool.position.y = 0.012;
  pool.renderOrder = 1;
  group.add(pool);
  const moteMat = rig.own(
    new MeshBasicMaterial({ color: '#ffc53d', transparent: true, depthWrite: false }),
  );
  const motes: Mesh[] = [];
  const moteRoot = rig.fx(K.sub([0, 0, 0], inner));
  for (let k = 0; k < MOTES; k++) {
    const m = new Mesh(unitBox, moteMat);
    moteRoot.add(m);
    motes.push(m);
  }
  // A gold ring above the head, the sign of a god that the eye finds at once on a bright floor.
  const ringMat = rig.own(
    new MeshBasicMaterial({ color: '#ffc93a', transparent: true, depthWrite: false }),
  );
  const crown = rig.fx(new Group());
  for (let k = 0; k < 4; k++) {
    const m = new Mesh(unitBox, ringMat);
    const alongX = k < 2;
    const sign = k % 2 ? 1 : -1;
    m.scale.set(alongX ? 0.5 : 0.06, 0.05, alongX ? 0.06 : 0.5);
    m.position.set(alongX ? 0 : sign * 0.22, 0, alongX ? sign * 0.22 : 0);
    crown.add(m);
  }

  // The arrival puff: small cloud boxes that bloom and fade.
  const puffMat = rig.own(
    new MeshLambertMaterial({
      color: '#ffffff',
      emissive: '#fff1de',
      emissiveIntensity: 0.55,
      transparent: true,
      depthWrite: false,
    }),
  );
  const puffRoot = rig.fx(K.sub([0, 0, 0], group));
  puffRoot.visible = false;
  const puffs: Mesh[] = [];
  for (let k = 0; k < PUFFS; k++) {
    const m = new Mesh(unitBox, puffMat);
    puffRoot.add(m);
    puffs.push(m);
  }

  // The sealed scroll: it lies on the floor of the figure. A late one has a broken seal. Its
  // boxes stay single: merged, they would take the solid material of the figure, and glow.
  const scroll = K.sub([info.sealAt[0], SCROLL_REST_Y, info.sealAt[1]], group);
  scroll.userData.part = 'seal-scroll';
  scroll.visible = false;
  K.boxRef([0.34, 0.13, 0.13], [0, 0, 0], CREAM, null, scroll);
  for (const s of [-1, 1]) K.boxRef([0.04, 0.16, 0.16], [s * 0.18, 0, 0], '#9a6a3a', null, scroll);
  const whole = K.sub([0, 0, 0], scroll);
  whole.userData.part = 'seal-whole';
  K.boxRef([0.11, 0.11, 0.03], [0, 0, 0.07], '#c8241c', null, whole);
  const broken = K.sub([0, 0, 0], scroll);
  broken.userData.part = 'seal-broken';
  K.boxRef([0.05, 0.11, 0.03], [-0.04, -0.005, 0.07], '#8f1c16', [0, 0, 0.18], broken);
  K.boxRef([0.05, 0.09, 0.03], [0.045, 0.01, 0.07], '#8f1c16', [0, 0, -0.25], broken);

  // Small boxes (eyes, trims, coins) cast no shadow: their shadows do not show, and each caster
  // costs a draw in the shadow map.
  inner.traverse((o) => {
    const s = o.scale;
    if ((o as Mesh).isMesh && (Math.max(s.x, s.y, s.z) < 0.22 || s.x * s.y * s.z < 0.003))
      o.castShadow = false;
  });
  // The materials of the figure's own boxes, for the emissive lift.
  const lit: MeshLambertMaterial[] = [];
  function collectLit(): void {
    lit.length = 0;
    inner.traverse((o) => {
      const m = (o as Mesh).material;
      if (m instanceof MeshLambertMaterial && !lit.includes(m) && !hasFx(o)) lit.push(m);
    });
  }
  collectLit();

  const common: Record<string, ActDef> = {
    arrive: {
      dur: 1.15,
      hold: true,
      start() {
        state.grow = 0;
        puffRoot.visible = true;
      },
      tick(u, p) {
        const g = ramp(u, 0.12, 0.7);
        state.grow = g <= 0 ? 0.001 : easeOutBack(g);
        p.y += (1 - easeOutCubic(ramp(u, 0.12, 0.55))) * 0.45;
        for (let k = 0; k < PUFFS; k++) {
          const a = (k / PUFFS) * Math.PI * 2 + k * 0.7;
          const e = easeOutCubic(Math.min(1, u * 1.4));
          const r = (0.25 + e * 0.75) * radius;
          const m = puffs[k]!;
          m.position.set(Math.cos(a) * r, 0.18 + e * (0.25 + (k % 3) * 0.12), Math.sin(a) * r);
          m.scale.setScalar(
            (0.2 + 0.35 * bump(Math.min(1, u * 1.2), 0, 1)) * (0.8 + (k % 4) * 0.12),
          );
          m.rotation.set(k, a + u * 2, 0);
        }
        puffMat.opacity = 0.95 * (1 - ramp(u, 0.45, 1));
      },
      end() {
        state.grow = 1;
        puffRoot.visible = false;
      },
    },
    seal: {
      dur: 0.95,
      stops: ['unseal'],
      start(o) {
        const late = o.late === true;
        whole.visible = !late;
        broken.visible = late;
        scroll.visible = true;
        scroll.scale.setScalar(1);
      },
      tick(u) {
        // A fall with gravity, one small bounce, and a squash that settles.
        const fall = Math.min(1, u / 0.5);
        const bounce = bump(u, 0.5, 0.78) * 0.16 + bump(u, 0.78, 0.92) * 0.04;
        scroll.position.y = SCROLL_REST_Y + (1 - fall * fall) * 0.85 + bounce;
        scroll.rotation.z = Math.sin(fall * 6) * (1 - fall) * 0.35;
        const squash = bump(u, 0.48, 0.62) * 0.25;
        scroll.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);
      },
      end() {
        scroll.position.y = SCROLL_REST_Y;
        scroll.rotation.z = 0;
        scroll.scale.setScalar(1);
      },
    },
    unseal: {
      dur: 0.6,
      stops: ['seal'],
      tick(u) {
        if (!scroll.visible) return;
        scroll.position.y = SCROLL_REST_Y + bump(u, 0, 1) * 0.35 + u * 0.2;
        scroll.rotation.y = easeOutCubic(u) * 3;
        scroll.scale.setScalar(Math.max(0.001, 1 - ramp(u, 0.3, 1)));
      },
      end() {
        scroll.visible = false;
        scroll.position.y = SCROLL_REST_Y;
        scroll.rotation.y = 0;
        scroll.scale.setScalar(1);
      },
    },
  };

  const slots: Slot[] = [];
  const byName = new Map<string, Slot>();
  for (const [name, def] of [...Object.entries(common), ...Object.entries(beh.acts)]) {
    if (byName.has(name)) continue;
    const s: Slot = { name, def, on: false, t: 0, dur: def.dur, o: NO_OPTS };
    slots.push(s);
    byName.set(name, s);
  }
  const stop = (s: Slot): void => {
    if (!s.on) return;
    s.on = false;
    s.def.end?.(s.o);
  };

  const target = newPose();
  const cur = newPose();
  const body = parts.get('body');
  const bodyY = body?.position.y ?? 0;
  const bodyScale = body?.scale.y ?? 1;
  const parts3 = {
    head,
    armL: parts.get('armL'),
    armR: parts.get('armR'),
  };
  let first = true;
  let crownY = 0;
  let radius = 0;
  let height = 0;
  let glowOn = false;
  let fused = false;
  let restOn = false;
  let idleT = hash01(info.id) * 20;

  function update(dt: number, t: number): void {
    dt = Math.min(Math.max(dt, 0), 0.1);
    state.glow += ((glowOn ? 1 : 0) - state.glow) * (1 - Math.exp(-dt * GLOW_RATE));
    state.rest += ((restOn ? 1 : 0) - state.rest) * (1 - Math.exp(-dt * REST_RATE));
    idleT += dt * (1 - 0.65 * state.rest);

    for (const c of CHANNELS) target[c] = restOf(c);
    beh.idle(target, idleT);
    target.hx += 0.3 * state.rest;
    target.lean += 0.06 * state.rest;
    target.sy -= 0.02 * state.rest;
    for (const s of slots) {
      if (!s.on) continue;
      s.t += dt;
      if (s.t >= s.dur) {
        stop(s);
        continue;
      }
      s.def.tick?.(s.t / s.dur, target, s.o);
    }
    const k = first ? 1 : 1 - Math.exp(-dt * SNAP);
    first = false;
    for (const c of CHANNELS) {
      // The turn follows the short way, so a full lap ends with no spin back.
      const d = target[c] - cur[c];
      cur[c] += (c === 'yaw' ? Math.atan2(Math.sin(d), Math.cos(d)) : d) * k;
    }

    const g = state.grow;
    const wide = 1 / Math.sqrt(Math.max(0.2, cur.sy));
    inner.position.set(cur.x, cur.y, cur.z);
    inner.rotation.y = cur.yaw;
    inner.scale.set(wide * g, cur.sy * g, wide * g);
    if (body) {
      const bw = bodyScale / Math.sqrt(Math.max(0.2, cur.bs));
      body.rotation.set(cur.lean, 0, cur.roll);
      body.position.y = bodyY + cur.by;
      body.scale.set(bw, bodyScale * cur.bs, bw);
    }
    parts3.head?.rotation.set(cur.hx, cur.hy, cur.hz);
    parts3.armL?.rotation.set(cur.lx, cur.ly, cur.lz);
    parts3.armR?.rotation.set(cur.rx, cur.ry, cur.rz);
    beh.apply?.(cur, dt, idleT);
    updateGlow(t);
  }

  function updateGlow(t: number): void {
    const gl = state.glow;
    const on = gl > 0.004;
    halo.visible = pool.visible = moteRoot.visible = crown.visible = on;
    for (const m of lit) m.emissive.copy(glowColor).multiplyScalar(GLOW_LIFT * gl);
    if (!on) return;
    const pulse = 0.9 + 0.1 * Math.sin(t * 2.1);
    haloMat.opacity = 0.55 * gl * pulse;
    poolMat.opacity = 0.9 * gl;
    moteMat.opacity = 0.9 * gl;
    ringMat.opacity = Math.min(1, gl * 1.3);
    crown.scale.setScalar(Math.max(0.001, easeOutBack(Math.min(1, gl * 1.25))));
    crown.position.y = crownY + Math.sin(t * 1.6) * 0.03;
    crown.rotation.y = t * 0.5;
    for (let k = 0; k < MOTES; k++) {
      const u = (t * 0.22 + k / MOTES) % 1;
      const a = k * 2.4 + t * 0.4;
      const r = radius * (0.55 + 0.25 * Math.sin(k * 1.7));
      const m = motes[k]!;
      m.position.set(Math.cos(a) * r, 0.2 + u * height * 0.95, Math.sin(a) * r);
      m.scale.setScalar(0.09 * Math.max(0.01, bump(u, 0, 1)));
      m.rotation.set(u * 5, u * 3, 0);
    }
  }

  // The footprint and the height, from the rest pose.
  update(0, 0);
  group.updateMatrixWorld(true);
  inner.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || hasFx(m) || m.geometry.type !== 'BoxGeometry') return;
    for (let c = 0; c < 8; c++) {
      _v.set(c & 1 ? 0.5 : -0.5, c & 2 ? 0.5 : -0.5, c & 4 ? 0.5 : -0.5).applyMatrix4(
        m.matrixWorld,
      );
      radius = Math.max(radius, Math.hypot(_v.x, _v.z));
      height = Math.max(height, _v.y);
    }
  });
  // The ring sits on the head part, above its highest box, so it follows a bow.
  let headPart: Object3D = inner;
  inner.traverse((o) => {
    if (o.userData.part === 'head') headPart = o;
  });
  let headTop = -Infinity;
  headPart.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || hasFx(m) || m.geometry.type !== 'BoxGeometry') return;
    for (let c = 0; c < 8; c++) {
      _v.set(c & 1 ? 0.5 : -0.5, c & 2 ? 0.5 : -0.5, c & 4 ? 0.5 : -0.5).applyMatrix4(
        m.matrixWorld,
      );
      headTop = Math.max(headTop, _v.y);
    }
  });
  headPart.getWorldPosition(_v);
  _v.y = (headTop > -Infinity ? headTop : height) + 0.2;
  headPart.worldToLocal(_v);
  crown.position.set(_v.x, _v.y, _v.z);
  crownY = _v.y;
  headPart.add(crown);
  halo.scale.set(radius * 2.8, height * 1.35, 1);
  halo.position.set(0, height * 0.5, 0);
  pool.scale.set(radius * 1.9, 1, radius * 1.9);

  return {
    id: info.id,
    arm,
    name: info.name,
    line: info.line,
    group,
    // Above the head, the props, and the ring of the glow.
    tagY: Math.max(height, headTop + 0.25) + 0.25,
    radius,
    update,
    setGlow(on) {
      glowOn = on;
    },
    setRest(on) {
      restOn = on;
    },
    fuse() {
      if (fused) return;
      fused = true;
      const before = materialsOf(group);
      for (const m of [...fuseSiblings(plain, paint.solid), ...K.fuse()]) owned.push(m.geometry);
      beh.fuse?.();
      collectLit();
      // Free the materials of the boxes that merged away. No mesh uses them now.
      const after = materialsOf(group);
      for (const m of before) if (!after.has(m)) m.dispose();
    },
    play(act, opts) {
      const s = byName.get(act);
      if (!s) return;
      if (s.on && s.def.hold) return;
      for (const name of s.def.stops ?? []) {
        const other = byName.get(name);
        if (other) stop(other);
      }
      stop(s);
      s.o = opts ?? NO_OPTS;
      s.t = 0;
      s.dur = s.def.start?.(s.o) ?? s.def.dur;
      // `instant`: the act's end state at once, with no motion (a jump of the clock).
      if (s.o.instant === true) s.def.end?.(s.o);
      else s.on = true;
    },
    dispose() {
      for (const s of slots) stop(s);
      group.removeFromParent();
      group.traverse((o) => {
        const m = (o as Mesh).material;
        if (m instanceof MeshLambertMaterial || m instanceof MeshBasicMaterial) m.dispose();
      });
      for (const x of owned) x.dispose();
    },
  };
}

function hasFx(o: Object3D): boolean {
  for (let p: Object3D | null = o; p; p = p.parent) if (p.userData.fx) return true;
  return false;
}

/** The materials of the meshes under o. */
function materialsOf(o: Object3D): Set<Material> {
  const out = new Set<Material>();
  o.traverse((c) => {
    const m = (c as Mesh).material;
    if (m && !Array.isArray(m)) out.add(m);
  });
  return out;
}
