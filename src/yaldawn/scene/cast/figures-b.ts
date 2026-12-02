// The figures of the other three arms: the oracle of Dodona (A-opus), Momus (A-critic), and
// Hesperus (R-late), and the unknown god for an arm that the page does not know.
import {
  BoxGeometry,
  Color,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  type Group,
} from 'three';
import { bump, env, ramp } from '../../../lib/ease';
import { hash01, type FigureInfo } from './core';
import { keepUpright } from './figures-a';
import { GOLD, INK, PERSON, WOOD, draft, person, wreath, type ModelSpec } from './spec';

// A-opus: the oracle of Dodona under the sacred oak, with a dove on a branch.
const LEAF = '#5cb336';

function dodonaSpec(): ModelSpec {
  const m = draft();
  person(m, { robe: '#1f8f5c', trim: '#f5e3a0', hair: '#2f1d12', at: [-0.26, 0, 0.16] });
  wreath(m, 'head', '#3f8f2a', 6, 0.49, [0.11, 0.07, 0.07]);
  m.part('tree', null, [0.42, 0, -0.32]);
  m.box('tree', [0.26, 2.05, 0.26], [0, 1.025, 0], WOOD);
  m.box('tree', [0.64, 0.12, 0.12], [0.3, 1.2, 0], WOOD, { rot: [0, 0, 0.5] });
  m.part('leaves', 'tree', [0, 2.3, 0]);
  m.box('leaves', [1.1, 0.62, 0.96], [0, 0, 0], LEAF);
  m.box('leaves', [0.74, 0.5, 0.72], [0.28, 0.42, 0.06], '#7cc943');
  m.box('leaves', [0.62, 0.46, 0.66], [-0.36, 0.3, 0.12], '#7cc943');
  m.box('leaves', [0.56, 0.4, 0.56], [0.02, 0.24, -0.36], '#4a9a2c');
  m.part('dove', 'tree', [0.6, 1.4, 0], { scale: 1.5 });
  m.box('dove', [0.16, 0.13, 0.24], [0, 0.065, 0], '#ffffff');
  m.box('dove', [0.11, 0.11, 0.11], [0, 0.17, 0.1], '#ffffff');
  m.box('dove', [0.04, 0.03, 0.06], [0, 0.165, 0.175], '#ff9a4a');
  m.box('dove', [0.1, 0.03, 0.12], [0, 0.09, -0.16], '#dfe6f0');
  for (const s of [-1, 1]) m.box('dove', [0.02, 0.025, 0.025], [s * 0.055, 0.19, 0.13], INK);
  return m.spec;
}

export const DODONA: FigureInfo = {
  id: 'dodona',
  name: 'Dodona',
  line: 'The oracle of a second shrine, who reads the rustle of the sacred oak. Here the same process runs with a different model.',
  spec: dodonaSpec(),
  sealAt: [0.36, 0.55],
  behave(r) {
    const leaves = r.part('leaves');
    const dove = r.part('dove');
    const doveY = dove.position.y;
    const falling: Mesh[] = [];
    for (let k = 0; k < 3; k++) {
      const f = r.fx(r.kit.boxRef([0.09, 0.02, 0.07], [0, 0, 0], '#6cc24a', null, r.inner));
      f.visible = false;
      falling.push(f);
    }
    return {
      idle(p, t) {
        p.hz = 0.12 + Math.sin(t * 0.6) * 0.06;
        p.hy = 0.3;
        p.lx = -0.3;
        p.lz = 0.3 + Math.sin(t * 0.8) * 0.05;
        p.bs = 1 + Math.sin(t * 1.8) * 0.012;
      },
      apply(p, _dt, t) {
        leaves.rotation.z = Math.sin(t * 1.3) * 0.035 + p.a * Math.sin(t * 31) * 0.07;
        leaves.rotation.x = Math.sin(t * 0.9) * 0.025 + p.a * Math.sin(t * 27) * 0.05;
        dove.position.y = doveY + Math.max(0, Math.sin(t * 3)) * 0.05 + p.b;
        dove.rotation.y = Math.sin(t * 0.7) * 0.8;
      },
      acts: {
        order: {
          dur: 1.8,
          tick(u, p) {
            const e = env(u, 0, 0.1, 0.7, 1);
            p.a += e;
            p.b += 0.16 * bump(u, 0.15, 0.45) + 0.1 * bump(u, 0.5, 0.7);
            p.hx -= 0.3 * e;
            p.lx -= 0.6 * e;
            for (let k = 0; k < 3; k++) {
              const f = falling[k]!;
              const s = ramp(u, 0.1 + k * 0.12, 0.85 + k * 0.05);
              f.visible = s > 0 && s < 1;
              f.position.set(
                0.2 + k * 0.25 + Math.sin(s * 9 + k) * 0.12,
                2.05 - s * 1.9,
                -0.05 + k * 0.12,
              );
              f.rotation.set(s * 6 + k, s * 4, Math.sin(s * 10) * 0.6);
            }
          },
          end() {
            for (const f of falling) f.visible = false;
          },
        },
      },
    };
  },
};

// A-critic: Momus in a two-color motley and a jester's hat, with a mask on a stick.
type Verdict = 'keep' | 'cut' | 'veto';

function momusSpec(): ModelSpec {
  const m = draft();
  person(m, { robe: '#ffc61f', robe2: '#e2332b', trim: '#2d2a4a' });
  m.box('head', [0.56, 0.12, 0.54], [0, 0.5, 0], '#2d2a4a');
  for (const s of [-1, 1]) {
    m.box('head', [0.16, 0.36, 0.16], [s * 0.2, 0.68, -0.02], s > 0 ? '#e2332b' : '#ffc61f', {
      rot: [0, 0, -s * 0.5],
    });
    m.box('head', [0.11, 0.11, 0.11], [s * 0.31, 0.86, -0.02], GOLD);
  }
  m.box('head', [0.16, 0.04, 0.04], [0, 0.12, 0.25], '#b3261e');
  m.part('stick', 'armR', [0, PERSON.hand, 0]);
  m.box('stick', [0.04, 0.24, 0.04], [0, -0.12, 0], WOOD);
  m.part('mask', 'stick', [0, -0.42, 0]);
  m.box('mask', [0.34, 0.4, 0.06], [0, 0, 0], '#fdf8ec');
  for (const s of [-1, 1]) {
    m.box('mask', [0.08, 0.05, 0.03], [s * 0.08, 0.06, 0.035], INK);
    m.box('mask', [0.11, 0.03, 0.03], [s * 0.08, 0.13, 0.035], INK, {
      id: s > 0 ? 'browL' : 'browR',
    });
  }
  for (const [id, x] of [
    ['mouthL', 0.09],
    ['mouthM', 0],
    ['mouthR', -0.09],
  ] as const) {
    m.box('mask', [0.08, 0.04, 0.03], [x, -0.08, 0.035], '#b3261e', { id });
  }
  return m.spec;
}

export const MOMUS: FigureInfo = {
  id: 'momus',
  name: 'Momus',
  line: 'The god of blame, who finds a fault in each work of the gods. Here he attacks each pick of the Pythia: keep, cut, or veto.',
  spec: momusSpec(),
  sealAt: [0.32, 0.45],
  behave(r) {
    const body = r.part('body');
    const arm = r.part('armR');
    const mask = r.part('mask');
    const brows = [r.mesh('browL'), r.mesh('browR')];
    const mouth = [r.mesh('mouthL'), r.mesh('mouthM'), r.mesh('mouthR')];
    const browY = brows[0]!.position.y;
    const mouthY = mouth[1]!.position.y;
    /** Sets the face of the mask. null is the plain face. */
    const face = (v: Verdict | null): void => {
      const corner = v === 'keep' ? 0.03 : v === 'cut' ? -0.03 : 0;
      for (const s of [0, 2]) {
        mouth[s]!.position.y = mouthY + corner;
        mouth[s]!.visible = v !== 'veto';
      }
      mouth[1]!.position.y = mouthY + (v === 'keep' ? -0.012 : v === 'cut' ? 0.012 : 0);
      mouth[1]!.scale.y = v === 'veto' ? 0.11 : 0.04;
      const tilt = v === 'veto' ? 0.45 : v === 'cut' ? 0.25 : 0;
      for (let k = 0; k < 2; k++) {
        const b = brows[k]!;
        b.rotation.z = (k === 0 ? 1 : -1) * tilt;
        b.position.y = browY + (v === 'keep' ? 0.025 : v ? -0.01 : 0);
      }
    };
    const verdictOf = (o: Readonly<Record<string, unknown>>): Verdict =>
      o.verdict === 'cut' || o.verdict === 'veto' ? o.verdict : 'keep';
    return {
      idle(p, t) {
        p.hz = Math.sin(t * 1.4) * 0.08;
        p.lz = 0.3 + Math.sin(t * 1.4) * 0.15;
        p.rx = -0.5;
        p.rz = -0.2;
        p.by = Math.abs(Math.sin(t * 1.4)) * 0.02;
        p.bs = 1 + Math.sin(t * 2.8) * 0.012;
      },
      apply(p) {
        keepUpright(mask, body, arm);
        mask.rotateZ(p.c);
      },
      acts: {
        order: {
          dur: 1.4,
          stops: ['verdict'],
          tick(u, p) {
            const b = bump(u, 0.05, 0.7);
            p.rx -= 0.9 * b;
            p.hz += 0.25 * b;
            p.by += 0.08 * bump(u, 0.2, 0.5);
            p.c += 0.3 * Math.sin(u * 20) * b;
          },
        },
        verdict: {
          dur: 2.6,
          stops: ['order'],
          start(o) {
            face(verdictOf(o));
          },
          tick(u, p, o) {
            const e = env(u, 0, 0.15, 0.8, 1);
            const v = verdictOf(o);
            if (v === 'keep') {
              p.rz -= 1.9 * e;
              p.rx += 0.5 * e;
              p.hx += 0.15 * (bump(u, 0.2, 0.4) + bump(u, 0.45, 0.65));
              p.by += 0.07 * bump(u, 0.15, 0.35);
            } else if (v === 'cut') {
              p.rx -= 0.9 * e;
              p.lx += (-2.4 + 1.8 * ramp(u, 0.35, 0.5)) * e;
              p.lean += 0.12 * e;
            } else {
              p.rx -= 1.2 * e;
              p.lz += 1.3 * e;
              p.lx -= 0.6 * e;
              p.hy += 0.35 * Math.sin(u * 6 * Math.PI) * e;
              p.c += 0.1 * Math.sin(u * 18) * e;
            }
          },
          end() {
            face(null);
          },
        },
      },
    };
  },
};

// R-late: Hesperus, the evening star, in dusk blue. He holds up a star.
function hesperusSpec(): ModelSpec {
  const m = draft();
  person(m, { robe: '#2c3b97', trim: '#cdd6ff', hair: '#e4e7f2', skin: '#ecc7a3' });
  m.box('head', [0.58, 0.06, 0.58], [0, 0.42, 0], '#cdd6ff');
  m.box('body', [0.64, 0.9, 0.08], [0, 0.8, -0.27], '#1c2560');
  for (const [x, y] of [
    [0.16, 1.05],
    [-0.12, 0.8],
    [0.08, 0.55],
  ] as const) {
    m.box('body', [0.05, 0.05, 0.03], [x, y, -0.315], '#ffe58a');
  }
  m.part('star', 'armL', [0, PERSON.hand - 0.3, 0]);
  return m.spec;
}

/** A cube that stands on one corner: the blocky star of Hesperus. */
function cornerCube(edge: number): BoxGeometry {
  return new BoxGeometry(edge, edge, edge).rotateX(Math.PI / 4).rotateZ(Math.atan(Math.SQRT1_2));
}

export const HESPERUS: FigureInfo = {
  id: 'hesperus',
  name: 'Hesperus',
  line: 'The evening star, who comes at the end of the day. Here each new buy of the Pythia waits until 15:58 ET.',
  spec: hesperusSpec(),
  sealAt: [0.3, 0.45],
  glow: '#ffd25a',
  behave(r) {
    const holder = r.part('star');
    const body = r.part('body');
    const arm = r.part('armL');
    const starGeo = r.own(cornerCube(0.23));
    const haloGeo = r.own(cornerCube(0.41));
    const starMat = r.own(
      new MeshLambertMaterial({ color: '#ffd84a', emissive: '#ffc933', flatShading: true }),
    );
    const haloMat = r.own(
      new MeshBasicMaterial({ color: '#fff1b8', transparent: true, depthWrite: false }),
    );
    // The star turns in the hand, so the box check skips it, as it skips the halo.
    const star = r.fx(new Mesh(starGeo, starMat));
    star.castShadow = true;
    const halo = r.fx(new Mesh(haloGeo, haloMat));
    holder.add(star, halo);
    let lit = 0;
    let litTarget = 0;
    return {
      idle(p, t) {
        p.lz = 2.7 + Math.sin(t * 0.8) * 0.05;
        p.hx = -0.25;
        p.hy = 0.2;
        p.rz = -0.1;
        p.bs = 1 + Math.sin(t * 1.7) * 0.012;
      },
      apply(p, dt, t) {
        keepUpright(holder, body, arm);
        lit += (litTarget - lit) * (1 - Math.exp(-dt * 4));
        const flare = p.d;
        star.position.y = Math.sin(t * 1.2) * 0.06;
        halo.position.y = star.position.y;
        star.rotation.y = t * 1.2 + flare * 2;
        halo.rotation.y = -t * 0.8;
        star.scale.setScalar(1 + 0.25 * lit + 0.8 * flare);
        halo.scale.setScalar((0.8 + 0.4 * lit + 1.2 * flare) * (1 + Math.sin(t * 3) * 0.12));
        starMat.emissiveIntensity = 0.3 + 0.7 * lit + flare;
        haloMat.opacity = Math.min(0.85, 0.12 + 0.4 * lit + 0.5 * flare);
      },
      acts: {
        order: {
          dur: 1.1,
          tick(u, p) {
            p.d += 1.1 * bump(u, 0, 0.6) + 0.2 * bump(u, 0.6, 1);
            p.lz += 0.2 * bump(u, 0, 0.7);
            p.hx -= 0.2 * bump(u, 0, 1);
          },
        },
        light: {
          dur: 0.9,
          stops: ['dim'],
          start() {
            litTarget = 1;
          },
          tick(u, p) {
            p.d += 0.7 * bump(u, 0, 1);
            p.hx -= 0.15 * bump(u, 0, 1);
          },
        },
        dim: {
          dur: 0.7,
          stops: ['light'],
          start() {
            litTarget = 0;
          },
          tick(u, p) {
            p.lz -= 0.15 * bump(u, 0, 1);
          },
        },
      },
    };
  },
};

// An arm that the page does not know: the unknown god (Athens had an altar to one). A veiled
// figure with no face, in a clear color that a hash of the arm's name picks from a short list.
/** Clear colors, apart from the colors of the known cast. */
const UNKNOWN_TINTS = [
  '#e8664f',
  '#1fa39a',
  '#8a5cd6',
  '#3d8fe0',
  '#d94f8c',
  '#e0a12a',
  '#3fae5a',
  '#5468d4',
] as const;

/** The color of the unknown god of this arm. The tag band and the card use it too. */
export function unknownTint(arm: string): string {
  return UNKNOWN_TINTS[Math.floor(hash01(arm) * UNKNOWN_TINTS.length) % UNKNOWN_TINTS.length]!;
}

const shade = (hex: string, dl: number): string =>
  `#${new Color(hex).offsetHSL(0, 0, dl).getHexString()}`;

function unknownSpec(arm: string): ModelSpec {
  const tint = unknownTint(arm);
  const dark = shade(tint, -0.14);
  const light = shade(tint, 0.2);
  const m = draft();
  m.part('body', null, [0, 0, 0]);
  m.box('body', [0.72, 1.3, 0.54], [0, 0.65, 0], tint);
  m.box('body', [0.78, 0.1, 0.6], [0, 0.06, 0], dark);
  m.box('body', [0.46, 1.0, 0.04], [0, 0.64, 0.28], light);
  m.box('body', [0.82, 0.22, 0.62], [0, 1.2, 0], dark);
  m.part('head', 'body', [0, 1.3, 0]);
  m.box('head', [0.62, 0.6, 0.6], [0, 0.28, 0], dark);
  m.box('head', [0.3, 0.14, 0.3], [0, 0.62, -0.06], dark);
  m.part('veil', 'head', [0, 0.5, 0.31]);
  m.box('veil', [0.44, 0.42, 0.03], [0, -0.19, 0.015], light);
  return m.spec;
}

export function unknownInfo(arm: string): FigureInfo {
  return {
    id: 'unknown',
    name: 'Unknown god',
    line: 'Athens kept an altar to an unknown god. The page does not know this arm yet, so it gets a veiled figure in a color from its name.',
    spec: unknownSpec(arm),
    sealAt: [0.3, 0.48],
    behave(r) {
      const veil: Group = r.part('veil');
      return {
        idle(p, t) {
          p.bs = 1 + Math.sin(t * 1.1) * 0.02;
          p.hy = Math.sin(t * 0.35) * 0.25;
          p.roll = Math.sin(t * 0.6) * 0.02;
        },
        apply(p, _dt, t) {
          const flutter = 0.5 + 0.5 * Math.sin(t * 14);
          // The veil hangs down when the head bows, and it stirs in front of the face.
          veil.rotation.x = -p.hx - (0.05 + 0.03 * (1 + Math.sin(t * 1.7)) + p.a * flutter * 0.35);
        },
        acts: {
          order: {
            dur: 1.5,
            tick(u, p) {
              const e = env(u, 0, 0.15, 0.7, 1);
              p.a += e;
              p.bs += 0.05 * bump(u, 0, 0.4);
              p.roll += 0.06 * Math.sin(u * 12) * e;
            },
          },
        },
      };
    },
  };
}
