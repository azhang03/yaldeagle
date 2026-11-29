// The two figures with no arm: Themis with the scales of the read, and Tyche with the wheel
// of chance (the random books).
import { easeOutCubic, smoothstep } from '../../../lib/ease';
import { clamp } from '../../../yaldaq/scene/kit';
import { bump, env } from '../../../yaldaq/scene/cast/core';
import type { FigureInfo } from './core';
import { GOLD, GOLD_DARK, draft, person, wreath, type ModelSpec } from './spec';

const TAU = Math.PI * 2;
const COBALT = '#2d6fd6';
/** The color of the Pythia's robe, for the pan that holds her t. */
const PYTHIA_VIOLET = '#7a3cc8';

/** The largest tilt of the beam, in radians. */
const MAX_TILT = 0.32;

function themisSpec(): ModelSpec {
  const m = draft();
  person(m, { robe: '#f7f1e3', trim: COBALT, hair: '#2a1d14', eyes: false, at: [-0.45, 0, 0] });
  m.box('head', [0.58, 0.11, 0.58], [0, 0.26, 0], COBALT);
  m.box('body', [0.66, 1.02, 0.1], [0, 0.76, -0.27], COBALT);
  m.part('scales', null, [0.45, 0, 0]);
  m.box('scales', [0.5, 0.1, 0.5], [0, 0.05, 0], GOLD_DARK);
  m.box('scales', [0.12, 2.86, 0.12], [0, 1.48, 0], GOLD);
  m.part('beam', 'scales', [0, 2.95, 0]);
  m.box('beam', [2.0, 0.08, 0.1], [0, 0, 0], GOLD);
  m.box('beam', [0.17, 0.17, 0.17], [0, 0, 0], GOLD_DARK, { rot: [0, 0, Math.PI / 4] });
  for (const [name, s, weight] of [
    ['panL', -1, PYTHIA_VIOLET],
    ['panR', 1, COBALT],
  ] as const) {
    m.part(name, 'beam', [s * 0.95, 0, 0]);
    m.box(name, [0.025, 0.64, 0.025], [0, -0.32, 0], GOLD_DARK);
    m.box(name, [0.5, 0.06, 0.5], [0, -0.66, 0], GOLD);
    m.box(name, [0.18, 0.18, 0.18], [0, -0.54, 0], weight);
  }
  return m.spec;
}

/** The tilt of the beam for a t against the threshold. The heavier pan goes down. */
export function tiltFor(t: unknown, threshold: unknown): number {
  if (typeof t !== 'number' || typeof threshold !== 'number') return 0;
  return -clamp((threshold - t) * 0.08, -MAX_TILT, MAX_TILT);
}

export const THEMIS: FigureInfo = {
  id: 'themis',
  name: 'Themis',
  line: "The goddess of fair order. Her scales weigh the Pythia's t against the line that the test fixed before the first trade.",
  spec: themisSpec(),
  sealAt: [0, 0.45],
  behave(r) {
    const beam = r.part('beam');
    const pans = [r.part('panL'), r.part('panR')];
    let angle = 0;
    let speed = 0;
    let target = 0;
    return {
      idle(p, t) {
        p.hy = Math.sin(t * 0.3) * 0.15;
        p.lz = 0.55;
        p.rz = -0.2;
        p.bs = 1 + Math.sin(t * 1.6) * 0.01;
      },
      apply(_p, dt, t) {
        // A spring with a little damping: the beam swings past the mark and settles.
        const w = 7;
        speed += (-w * w * (angle - target) - 2 * 0.32 * w * speed) * dt;
        angle = clamp(angle + speed * dt, -MAX_TILT - 0.04, MAX_TILT + 0.04);
        beam.rotation.z = angle + Math.sin(t * 0.9) * 0.02;
        for (const pan of pans) pan.rotation.z = -beam.rotation.z;
      },
      acts: {
        weigh: {
          dur: 1.6,
          start(o) {
            target = tiltFor(o.t, o.threshold);
            speed += (target - angle) * 2.5;
          },
          tick(u, p) {
            const e = env(u, 0, 0.2, 0.75, 1);
            p.hy += 0.35 * e;
            p.hx -= 0.15 * e;
            p.lz += 0.12 * e;
          },
        },
      },
    };
  },
};

// Tyche turns the wheel of chance. The white segment marks the start of a turn.
const RIM = 12;
const RIM_R = 0.66;
const ROSE = '#d8337a';
const STAND_WOOD = '#8a5a2e';

function tycheSpec(): ModelSpec {
  const m = draft();
  person(m, { robe: ROSE, trim: GOLD, hair: '#4a2a1a', at: [0.7, 0, 0] });
  wreath(m, 'head', GOLD, 8, 0.6, [0.1, 0.14, 0.07]);
  m.part('stand', null, [-0.5, 0, 0]);
  m.box('stand', [0.44, 0.1, 0.44], [0, 0.05, 0], STAND_WOOD);
  m.box('stand', [0.12, 2.51, 0.12], [0, 1.305, -0.2], STAND_WOOD);
  m.box('stand', [0.1, 0.1, 0.22], [0, 1.6, -0.07], GOLD_DARK);
  m.box('stand', [0.06, 0.06, 0.4], [0, 2.47, 0], GOLD_DARK);
  m.box('stand', [0.07, 0.12, 0.07], [0, 2.4, 0.14], GOLD);
  m.part('wheel', 'stand', [0, 1.6, 0.05]);
  for (let k = 0; k < RIM; k++) {
    const a = (k / RIM) * TAU;
    const color = k === 3 ? '#fff7e6' : k % 2 ? ROSE : GOLD;
    m.box(
      'wheel',
      [0.32, 0.12, k % 2 ? 0.1 : 0.13],
      [Math.cos(a) * RIM_R, Math.sin(a) * RIM_R, 0],
      color,
      {
        rot: [0, 0, a + Math.PI / 2],
      },
    );
  }
  for (let k = 0; k < 3; k++) {
    m.box('wheel', [RIM_R * 2, 0.06, 0.05 + k * 0.01], [0, 0, 0], STAND_WOOD, {
      rot: [0, 0, (k * Math.PI) / 3],
    });
  }
  m.box('wheel', [0.2, 0.2, 0.17], [0, 0, 0], GOLD_DARK);
  return m.spec;
}

/**
 * The angle where a spin stops: at least `turns` full turns on from `from` (the wheel turns
 * clockwise, so the angle falls), at `share` of a turn past the mark.
 */
export function spinTarget(from: number, share: number, turns = 3): number {
  const mark = -clamp(share, 0, 1) * TAU;
  const k = Math.ceil((mark - from) / TAU + turns);
  return mark - k * TAU;
}

export const TYCHE: FigureInfo = {
  id: 'tyche',
  name: 'Tyche',
  line: 'The goddess of chance. Her wheel stands for the 1,000 random books that the test compares with the Pythia.',
  spec: tycheSpec(),
  sealAt: [0.15, 0.5],
  behave(r) {
    const wheel = r.part('wheel');
    let angle = 0;
    let from = 0;
    let to = 0;
    return {
      idle(p, t) {
        p.hy = -0.25 + Math.sin(t * 0.4) * 0.12;
        p.rz = -0.55;
        p.lz = 0.12;
        p.bs = 1 + Math.sin(t * 1.5) * 0.012;
      },
      apply(_p, _dt, t) {
        wheel.rotation.z = angle + Math.sin(t * 0.7) * 0.015;
      },
      acts: {
        spin: {
          dur: 3.4,
          start(o) {
            from = angle;
            to = spinTarget(from, typeof o.share === 'number' ? o.share : 0);
          },
          tick(u, p) {
            // Fast at first, then slow, a little past the mark, and back.
            const s =
              u < 0.86
                ? easeOutCubic(u / 0.86) * 1.012
                : 1.012 - 0.012 * smoothstep((u - 0.86) / 0.14);
            angle = from + (to - from) * s;
            p.rx -= 0.5 * bump(u, 0, 0.22);
            p.lean += 0.06 * bump(u, 0, 0.22);
            p.hy += 0.25 * env(u, 0.1, 0.3, 0.8, 1);
          },
          end() {
            angle = to;
          },
        },
      },
    };
  },
};
