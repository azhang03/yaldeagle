// Peerless. He sits on rubble with his blade afloat, and black energy plays around him: the
// centipede, the spider, the bee. When a person is needed, he rises, draws the blade, and the
// malediction makes the room flat and lets a garden grow on it.
//
// This file is the director: it runs the idle cycle and the wake, and it joins the parts. Each
// part is a pure function of a few numbers, so a jump in time needs no special code.
import { MathUtils, type Object3D } from 'three';
import { clamp01, smooth } from '../../lib/box-kit';
import { createRandom } from '../../lib/rng';
import type { FloorPoint, Layout } from '../scene/layout';
import type { Model } from '../scene/types';
import { BEES } from './peerless-bee';
import { CENTIPEDES, TENDRILS } from './peerless-centipede';
import { FIGURES } from './peerless-figure';
import { GARDENS, SWARMS } from './peerless-garden';
import { SIZE, groundOf, type Aura, type AuraContext, type Bed, type Ruin } from './peerless-kit';
import { RUINS } from './peerless-ruin';
import { SPIDERS } from './peerless-spider';
import { STAGINGS } from './peerless-stage';

/** The lists of versions. The mockup page reads them. They go when Andrew has chosen. */
export const PARTS = {
  figure: FIGURES,
  centipede: CENTIPEDES,
  tendrils: TENDRILS,
  spider: SPIDERS,
  bee: BEES,
  garden: GARDENS,
  swarm: SWARMS,
  ruin: RUINS,
  stage: STAGINGS,
} as const;
export type Part = keyof typeof PARTS;
export type Picks = Record<Part, string>;

/** The version of a part by its name, or the first one of the list. */
function version<T>(list: Readonly<Record<string, T>>, name: string | undefined): T {
  const found = (name !== undefined ? list[name] : undefined) ?? Object.values(list)[0];
  if (!found) throw new Error('A part of Peerless has no version.');
  return found;
}

export const AURAS = ['centipede', 'spider', 'bee'] as const;
export type AuraName = (typeof AURAS)[number];

/**
 * The wake, in seconds after the call: when each thing starts and when it is complete. Back to
 * sleep, the same clock runs back, `back` times as fast.
 */
export const WAKE = {
  aura: [0, 0.35],
  rise: [0.15, 1.4],
  draw: [0.9, 2.0],
  tendrils: [1.7, 2.3],
  swarm: [1.9, 3.4],
  malediction: [2.1, 10.1],
  end: 10.1,
  back: 3,
} as const;
/** The pause between two auras of the idle, in seconds. */
const GAP = 1.4;

const part = (phase: number, [a, b]: readonly [number, number]): number =>
  clamp01((phase - a) / (b - a));

export interface Peerless extends Model {
  readonly update: (dt: number, t: number) => void;
  /** Up: a person is needed. `still`: take the end state at once, with no motion. */
  setUp(on: boolean, still?: boolean): void;
  /** How far the malediction is: 0 (the room stands) to 1 (all is flat and in flower). */
  readonly malediction: number;
  /** For the mockup page only. */
  readonly mock: {
    /** The aura that plays again and again, or the cycle, or none. */
    aura: AuraName | 'cycle' | 'none';
    /** Holds the aura at this second of its show. */
    hold: number | null;
    /** Holds the wake at this second. */
    phase: number | null;
  };
}

export function buildPeerless(picks: Partial<Picks> = {}): Peerless {
  const figure = version(FIGURES, picks.figure)();
  const root = figure.root;
  // The model is still at the origin with no turn, so this measures in model space.
  const ground = groundOf(figure.seat);
  const context: AuraContext = {
    ground,
    marks: figure.marks,
    seat: figure.seat,
    sword: figure.sword,
  };

  const auras: Record<AuraName, Aura> = {
    centipede: version(CENTIPEDES, picks.centipede)(context),
    spider: version(SPIDERS, picks.spider)(context),
    bee: version(BEES, picks.bee)(context),
  };
  const tendrils = version(TENDRILS, picks.tendrils)(context);
  const swarm = version(SWARMS, picks.swarm)(context);

  // The garden on his own rubble. The garden of the room keeps clear of it.
  const random = createRandom(31);
  const beds: Bed[] = [];
  for (let i = 0; i < 12; i++) {
    const a = random() * Math.PI * 2;
    const r = 0.35 + random() * (SIZE.seatHalf - 0.2);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r * 0.8;
    beds.push({ p: [x, ground.height(x, z), z], r: 0.2 + random() * 0.1, at: random() * 0.5 });
  }
  const garden = version(GARDENS, picks.garden)(beds);

  const extras: Object3D[] = [tendrils.root, swarm.root, garden.root];
  for (const name of AURAS) extras.push(auras[name].root);
  for (const extra of extras) {
    extra.visible = false;
    root.add(extra);
  }

  const mock: Peerless['mock'] = { aura: 'cycle', hold: null, phase: null };
  let up = false;
  /** The clock of the wake: 0 (asleep) to WAKE.end. */
  let phase = 0;
  /** The aura of the idle that has its turn, and the seconds of its show. Below 0: the pause. */
  let turn = 0;
  let s = -GAP;
  let rise = 0;

  function hide(aura: Aura, t: number): void {
    if (!aura.root.visible) return;
    aura.pose(aura.length, t, 0);
    aura.root.visible = false;
  }

  function update(dt: number, t: number): void {
    const before = phase;
    if (mock.phase !== null) phase = mock.phase;
    else phase = up ? Math.min(WAKE.end, phase + dt) : Math.max(0, phase - dt * WAKE.back);

    // He rises a little too far and comes back.
    const x = part(phase, WAKE.rise) - 1;
    rise = 1 + 2.1 * x * x * x + 1.1 * x * x;
    figure.pose(rise, smooth(part(phase, WAKE.draw)), t);

    // The idle cycle. It waits while he is awake, and the next aura starts after he sits again.
    const forced = mock.aura === 'cycle' || mock.aura === 'none' ? -1 : AURAS.indexOf(mock.aura);
    if (forced >= 0 && forced !== turn) {
      turn = forced;
      s = 0;
    }
    if (phase === 0 && before > 0) {
      if (forced < 0) turn = (turn + 1) % AURAS.length;
      s = -GAP;
    }
    const current = auras[AURAS[turn] ?? 'centipede'];
    if (phase === 0) s += dt;
    if (s >= current.length) {
      if (forced < 0) turn = (turn + 1) % AURAS.length;
      s = -GAP;
    }
    if (mock.hold !== null) s = mock.hold;
    const there = 1 - part(phase, WAKE.aura);
    for (const name of AURAS) {
      const aura = auras[name];
      if (aura !== current || mock.aura === 'none' || s <= 0 || there <= 0) hide(aura, t);
    }
    const now = auras[AURAS[turn] ?? 'centipede'];
    if (mock.aura !== 'none' && s > 0 && s < now.length && there > 0) {
      now.root.visible = true;
      now.pose(s, t, there);
    }

    const out = part(phase, WAKE.tendrils);
    tendrils.root.visible = out > 0;
    if (out > 0) tendrils.pose(out, t);
    const flock = part(phase, WAKE.swarm);
    swarm.root.visible = flock > 0;
    if (flock > 0) swarm.pose(flock, t);
    const grown = part(phase, WAKE.malediction);
    garden.root.visible = grown > 0;
    if (grown > 0) garden.pose(grown, t);
  }
  update(0, 0);

  return {
    root,
    get height() {
      return MathUtils.lerp(SIZE.seatTop + 1.05, SIZE.float + SIZE.tall, clamp01(rise));
    },
    update,
    setUp(on, still = false) {
      up = on;
      if (still) phase = on ? WAKE.end : 0;
    },
    get malediction() {
      return part(phase, WAKE.malediction);
    },
    mock,
  };
}

/**
 * The room after the malediction. Add its root to the room, and give it `peerless.malediction`
 * in each frame.
 * live: all of the room that it clears, without Peerless. origin: his place, [u, v].
 */
export function buildMalediction(
  room: { layout: Layout; live: readonly Object3D[]; origin: FloorPoint },
  picks: Partial<Picks> = {},
): Ruin {
  return version(RUINS, picks.ruin)({ ...room, garden: version(GARDENS, picks.garden) });
}
