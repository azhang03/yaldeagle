// The figures of the first four arms: the Pythia (R), the acolyte (R20), Tiresias
// (A-nosearch), and Hermes (A-headline).
import { Mesh, MeshLambertMaterial, MeshBasicMaterial, Quaternion, type Group } from 'three';
import { easeInOutCubic, smoothstep } from '../../../lib/ease';
import { unitBox } from '../../../yaldaq/scene/kit';
import { bump, env, ramp } from '../../../yaldaq/scene/cast/core';
import type { FigureInfo, Rig } from './core';
import { GOLD, GOLD_DARK, PERSON, WOOD, draft, person, wreath, type ModelSpec } from './spec';

const TAU = Math.PI * 2;
const _q = new Quaternion();

/** Turns a held prop so that it stays upright in the root's space, whatever the arm does. */
export function keepUpright(prop: Group, body: Group, arm: Group): void {
  prop.quaternion.copy(_q.copy(body.quaternion).multiply(arm.quaternion).invert());
}

/** A square ripple of four thin boxes on the floor: an effect that grows and fades. */
export function ripple(
  r: Rig,
  color: string,
): { root: Group; show(u: number, size: number): void } {
  const mat = r.own(new MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
  const root = r.fx(r.kit.sub([0, 0.02, 0], r.group));
  const sides: Mesh[] = [];
  for (let k = 0; k < 4; k++) {
    const m = new Mesh(unitBox, mat);
    root.add(m);
    sides.push(m);
  }
  root.visible = false;
  return {
    root,
    show(u, size) {
      root.visible = u > 0 && u < 1;
      if (!root.visible) return;
      const s = 0.1 + u * size;
      mat.opacity = 0.85 * (1 - u);
      for (let k = 0; k < 4; k++) {
        const m = sides[k]!;
        const alongX = k < 2;
        const sign = k % 2 ? 1 : -1;
        m.scale.set(alongX ? s * 2 : 0.04, 0.012, alongX ? 0.04 : s * 2);
        m.position.set(alongX ? 0 : sign * s, 0, alongX ? sign * s : 0);
      }
    },
  };
}

// R: the Pythia on the gold tripod, with a laurel, a violet robe, and the vapour from below.
function pythiaSpec(): ModelSpec {
  const m = draft();
  m.part('tripod', null, [0, 0, 0]);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * TAU + 0.5;
    m.box(
      'tripod',
      [0.09, 1.32, 0.09],
      [0.42 * Math.cos(a), 0.64, -0.42 * Math.sin(a)],
      GOLD_DARK,
      {
        rot: [0, a, 0.24],
      },
    );
  }
  m.box('tripod', [0.7, 0.12, 0.7], [0, 1.24, 0], GOLD_DARK);
  m.box('tripod', [0.96, 0.1, 0.96], [0, 1.35, 0], GOLD);
  person(m, { robe: '#7a3cc8', trim: GOLD, hair: '#3a2416', at: [0, 1.42, 0] });
  wreath(m, 'head', '#3f9a3a', 8, 0.49, [0.13, 0.08, 0.07]);
  m.box('head', [0.58, 0.6, 0.08], [0, 0.21, -0.3], '#efe4ff');
  m.part('branch', 'armR', [0, PERSON.hand, 0]);
  m.box('branch', [0.05, 0.05, 0.36], [0, 0, 0.2], '#5a7d2a');
  m.box('branch', [0.18, 0.12, 0.16], [0, 0, 0.42], '#4fae3c');
  m.box('branch', [0.12, 0.1, 0.12], [0.06, 0.08, 0.34], '#6cc24a');
  return m.spec;
}

const VAPOUR = 8;

export const PYTHIA: FigureInfo = {
  id: 'pythia',
  name: 'Pythia',
  line: "Apollo's priestess on the tripod at Delphi. She is the researcher, the main arm, and the trial tests her.",
  spec: pythiaSpec(),
  sealAt: [0.3, 0.6],
  glow: '#d9a6ff',
  behave(r) {
    const vapour: { m: Mesh; mat: MeshLambertMaterial }[] = [];
    for (let k = 0; k < VAPOUR; k++) {
      const mat = r.own(
        new MeshLambertMaterial({
          color: '#f3e9ff',
          emissive: '#c7aef0',
          emissiveIntensity: 0.4,
          transparent: true,
          depthWrite: false,
        }),
      );
      const m = r.fx(new Mesh(unitBox, mat));
      r.inner.add(m);
      vapour.push({ m, mat });
    }
    let vt = 0;
    return {
      idle(p, t) {
        p.hz = Math.sin(t * 0.7) * 0.06;
        p.hx = Math.sin(t * 0.5) * 0.1;
        p.lz = 0.15 + Math.sin(t * 0.9) * 0.08;
        p.rx = -0.7 + Math.sin(t * 0.8) * 0.05;
        p.bs = 1 + Math.sin(t * 2.1) * 0.012;
      },
      apply(p, dt) {
        const swell = p.a;
        vt += dt * 0.22 * (1 + 1.6 * swell);
        for (let k = 0; k < VAPOUR; k++) {
          const u = (vt + k / VAPOUR) % 1;
          const v = vapour[k]!;
          // The vapour rises behind her and to the sides, so her face stays clear.
          const spread = 0.2 * (1 + 1.2 * swell);
          v.m.position.set(
            Math.sin(u * 9 + k) * (spread + u * 0.35),
            0.1 + u * 3.4,
            -0.32 - u * 0.2 + Math.cos(u * 7 + k) * spread * 0.6,
          );
          v.m.scale.setScalar((0.12 + u * 0.4) * (1 + 0.9 * swell));
          v.m.rotation.set(u * 2, u * 4, 0);
          v.mat.opacity = 0.62 * (1 - u) * Math.min(1, u * 8) * (1 + 0.4 * swell);
        }
      },
      acts: {
        speak: {
          dur: 2.6,
          tick(u, p) {
            const e = env(u, 0, 0.22, 0.72, 1);
            p.a += e;
            p.lz += 2.25 * e;
            p.rz -= 2.25 * e;
            p.rx += 0.6 * e;
            p.hx -= 0.4 * e;
            p.by += 0.05 * e;
            p.bs += 0.05 * bump(u, 0.02, 0.3) - 0.04 * bump(u, 0.72, 0.95);
          },
        },
        order: {
          dur: 1.3,
          tick(u, p) {
            const b = bump(u, 0.05, 0.65);
            p.rx -= 0.55 * b;
            p.hx += 0.24 * bump(u, 0.1, 0.45);
            p.lz += 0.25 * b;
            p.a += 0.5 * bump(u, 0, 1);
          },
        },
      },
    };
  },
};

// R20: a small acolyte with a purse and two stacks of ten coins.
const STACK_A: readonly [number, number] = [-0.44, 0.26];
const STACK_B: readonly [number, number] = [-0.64, 0.04];
const COIN_H = 0.034;

function acolyteSpec(): ModelSpec {
  const m = draft();
  person(m, {
    robe: '#f3642a',
    trim: '#ffd06a',
    hair: '#6b3a1e',
    short: true,
    at: [0.12, 0, 0],
    scale: 0.8,
  });
  m.box('head', [0.14, 0.18, 0.14], [0, 0.34, -0.33], '#6b3a1e');
  m.part('purse', 'armL', [0, PERSON.hand, 0]);
  m.box('purse', [0.2, 0.22, 0.16], [0, -0.14, 0.02], '#8a4a22');
  m.box('purse', [0.22, 0.04, 0.18], [0, -0.06, 0.02], GOLD);
  m.part('coins', null, [0, 0, 0]);
  for (let k = 0; k < 20; k++) {
    const [x, z] = k < 10 ? STACK_A : STACK_B;
    const i = k % 10;
    m.box(
      'coins',
      [0.16, COIN_H, 0.16],
      [x, COIN_H / 2 + i * COIN_H, z],
      i % 2 ? '#f6c94a' : GOLD,
      {
        rot: [0, k * 0.4, 0],
        ...(k === 9 ? { id: 'topA' } : {}),
      },
    );
  }
  return m.spec;
}

export const ACOLYTE: FigureInfo = {
  id: 'acolyte',
  name: 'Acolyte',
  line: "A young helper with a purse of 20 coins. She buys only the Pythia's 20 top names, $50 each: a book that a real account can copy.",
  spec: acolyteSpec(),
  sealAt: [0.42, 0.4],
  behave(r) {
    const coin = (): Mesh => {
      const c = r.fx(r.kit.box([0.15, 0.03, 0.15], [0, 0, 0], '#ffd34d', null, r.inner));
      c.visible = false;
      return c;
    };
    const lay = coin();
    const toss = coin();
    const top = r.mesh('topA');
    const topY = top.position.y;
    return {
      idle(p, t) {
        p.roll = Math.sin(t * 1.1) * 0.03;
        p.hy = -0.15 + Math.sin(t * 0.45) * 0.15;
        p.lz = 0.3 + Math.sin(t * 1.3) * 0.04;
        p.rx = -0.15;
        p.bs = 1 + Math.sin(t * 2.4) * 0.015;
      },
      acts: {
        order: {
          dur: 1.5,
          hold: true,
          tick(u, p) {
            const e = env(u, 0.05, 0.3, 0.6, 0.9);
            p.lean += 0.14 * e;
            p.rz -= 0.35 * e;
            p.rx -= 0.3 * e;
            p.hy -= p.hy * e;
            p.hx += 0.12 * e;
            const k = smoothstep(ramp(u, 0.2, 0.62));
            lay.visible = u > 0.12 && u < 0.62;
            lay.position.set(
              -0.14 + (STACK_A[0] + 0.14) * k,
              0.62 + (10 * COIN_H + 0.015 - 0.62) * k + Math.sin(Math.PI * k) * 0.14,
              0.24 + (STACK_A[1] - 0.24) * k,
            );
            lay.rotation.set(0, k * 3, 0);
            top.position.y = topY + bump(u, 0.62, 0.78) * 0.035;
          },
          end() {
            lay.visible = false;
            top.position.y = topY;
          },
        },
        coins: {
          dur: 1.3,
          hold: true,
          tick(u, p) {
            const lin = Math.min(1, Math.max(0, (u - 0.1) / 0.75));
            const up = 4 * lin * (1 - lin);
            p.rx -= 0.6 * bump(u, 0, 0.22) + 0.25 * bump(u, 0.78, 1);
            p.hx -= 0.35 * up;
            p.hy -= p.hy * env(u, 0, 0.15, 0.85, 1);
            p.by += 0.04 * bump(u, 0.85, 1);
            toss.visible = u > 0.08 && u < 0.92;
            toss.position.set(-0.18, 0.66 + up * 0.8, 0.32);
            toss.rotation.set(lin * 14, 0, 0);
          },
          end() {
            toss.visible = false;
          },
        },
      },
    };
  },
};

// A-nosearch: Tiresias, the blind seer, with a blindfold, a white beard, and a tall staff.
function tiresiasSpec(): ModelSpec {
  const m = draft();
  person(m, { robe: '#93304c', trim: '#f0c55a', skin: '#e8bd94', hair: '#f6f3ec', eyes: false });
  m.box('head', [0.58, 0.11, 0.58], [0, 0.26, 0], '#25212b');
  m.box('head', [0.08, 0.16, 0.05], [0.06, 0.18, -0.305], '#25212b', { rot: [0, 0, 0.3] });
  m.box('head', [0.42, 0.2, 0.12], [0, 0.08, 0.27], '#f6f3ec');
  m.box('head', [0.3, 0.32, 0.1], [0, -0.12, 0.27], '#f6f3ec');
  m.part('staff', 'armR', [-0.06, PERSON.hand, 0.06]);
  m.box('staff', [0.07, 2.02, 0.07], [0, 0.33, 0], WOOD);
  m.box('staff', [0.13, 0.13, 0.13], [0, 1.36, 0], GOLD);
  return m.spec;
}

/** Where the foot of the staff meets the floor, in the root's space. */
const STAFF_FOOT: readonly [number, number] = [-0.49, 0.1];

export const TIRESIAS: FigureInfo = {
  id: 'tiresias',
  name: 'Tiresias',
  line: 'The blind seer of Thebes. He sees with no eyes; here he does the same task with no web tools.',
  spec: tiresiasSpec(),
  sealAt: [0.34, 0.55],
  behave(r) {
    const staff = r.part('staff');
    const body = r.part('body');
    const arm = r.part('armR');
    const staffY = staff.position.y;
    const rings = [ripple(r, '#fff3c8'), ripple(r, '#fff3c8')];
    for (const g of rings) g.root.position.set(STAFF_FOOT[0], 0.02, STAFF_FOOT[1]);
    return {
      idle(p, t) {
        p.lean = 0.07;
        p.hy = Math.sin(t * 0.45) * 0.45;
        p.hx = -0.12 + Math.sin(t * 0.3) * 0.05;
        p.rz = -0.12;
        p.rx = -0.1;
        p.lx = -0.2;
        p.lz = 0.1;
        p.bs = 1 + Math.sin(t * 1.9) * 0.01;
      },
      apply(p) {
        keepUpright(staff, body, arm);
        staff.position.y = staffY + p.a;
      },
      acts: {
        order: {
          dur: 1.7,
          tick(u, p) {
            const hold = env(u, 0, 0.15, 0.8, 1);
            p.a += 0.15 * (bump(u, 0.06, 0.36) + bump(u, 0.42, 0.72));
            p.rx -= 0.2 * hold;
            p.hz += 0.22 * hold;
            p.hy -= p.hy * hold;
            p.hx += 0.1 * hold;
            p.bs -= 0.03 * (bump(u, 0.34, 0.44) + bump(u, 0.7, 0.8));
            rings[0]!.show((u - 0.36) / 0.45, 0.7);
            rings[1]!.show((u - 0.72) / 0.28, 0.7);
          },
          end() {
            for (const g of rings) g.show(1, 0);
          },
        },
      },
    };
  },
};

// A-headline: Hermes, who hovers, with a winged hat, winged sandals, and a scroll.
function hermesSpec(): ModelSpec {
  const m = draft();
  person(m, { robe: '#2b8fe8', trim: '#ffd84a', hair: '#e09432', short: true });
  m.box('head', [0.76, 0.06, 0.72], [0, 0.6, 0], '#e9b23a');
  m.box('head', [0.44, 0.18, 0.42], [0, 0.72, 0], '#e9b23a');
  for (const [name, s] of [
    ['wingHL', 1],
    ['wingHR', -1],
  ] as const) {
    m.part(name, 'head', [s * 0.24, 0.72, -0.02]);
    m.box(name, [0.04, 0.22, 0.34], [s * 0.03, 0.08, -0.1], '#ffffff', { rot: [0.4, 0, 0] });
    m.box(name, [0.03, 0.15, 0.22], [s * 0.03, 0.2, -0.16], '#eef4ff', { rot: [0.6, 0, 0] });
  }
  for (const [name, s] of [
    ['wingFL', 1],
    ['wingFR', -1],
  ] as const) {
    m.part(name, 'body', [s * 0.27, 0.1, -0.02]);
    m.box(name, [0.04, 0.12, 0.24], [s * 0.02, 0.04, -0.08], '#ffffff', { rot: [0.4, 0, 0] });
  }
  m.part('scroll', 'armL', [0, PERSON.hand, 0]);
  m.box('scroll', [0.14, 0.14, 0.44], [0, 0, 0.2], '#fff3d6');
  m.box('scroll', [0.17, 0.17, 0.06], [0, 0, 0.22], '#d1352c');
  return m.spec;
}

export const HERMES: FigureInfo = {
  id: 'hermes',
  name: 'Hermes',
  line: 'The messenger of the gods, quick with the news. Here a prompt scores the headlines in place of the research.',
  spec: hermesSpec(),
  sealAt: [-0.3, 0.42],
  behave(r) {
    const wings = ['wingHL', 'wingHR', 'wingFL', 'wingFR'].map((n) => r.part(n));
    let flap = 0;
    return {
      idle(p, t) {
        p.y = 0.42 + Math.sin(t * 2) * 0.09;
        p.lean = 0.08;
        p.lx = -0.85;
        p.rx = Math.sin(t * 2) * 0.2;
        p.rz = -0.15;
        p.hy = Math.sin(t * 0.6) * 0.2;
      },
      apply(p, dt) {
        flap += dt * (9 + 9 * p.b);
        const w = Math.sin(flap) * (0.35 + 0.2 * p.b);
        for (let k = 0; k < 4; k++) wings[k]!.rotation.y = (k % 2 ? -1 : 1) * w;
      },
      acts: {
        order: {
          dur: 2.4,
          hold: true,
          tick(u, p) {
            const s = easeInOutCubic(ramp(u, 0.08, 0.92));
            const lift = Math.sin(Math.PI * s);
            const phi = TAU * s;
            const R = 0.9;
            p.x += R - R * Math.cos(phi);
            p.z += R * Math.sin(phi);
            p.yaw += phi;
            p.y += 0.55 * lift - 0.08 * bump(u, 0, 0.1) - 0.06 * bump(u, 0.9, 1);
            p.roll -= 0.4 * lift;
            p.lean += 0.35 * lift;
            p.b += lift;
          },
        },
      },
    };
  },
};
