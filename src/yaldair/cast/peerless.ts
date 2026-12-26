// Peerless. He sits on rubble with his blade afloat, and black energy plays around him: the
// centipede, the spider, the bee. When a person is needed, he rises, draws the blade, and the
// malediction makes the room flat and lets a garden grow on it.
//
// This file is the director: it runs the idle cycle and the wake, and it joins the parts. Each
// part is a pure function of a few numbers, so a jump in time needs no special code.
import { MathUtils, Mesh, MeshBasicMaterial, type Object3D } from 'three';
import { clamp01, smooth, unitBox } from '../../lib/box-kit';
import { createRandom } from '../../lib/rng';
import type { Steps } from '../../lib/steps';
import type { Model } from '../scene/types';
import { buildBee } from './peerless-bee';
import { buildCentipede, buildTendrils } from './peerless-centipede';
import { AURAS, auraAt, type AuraName, type Turn } from './peerless-cycle';
import { buildFigure } from './peerless-figure';
import { buildGarden, buildSwarm } from './peerless-garden';
import {
  MALEDICTION_SECONDS,
  SIZE,
  groundOf,
  type Aura,
  type AuraContext,
  type Bed,
  type Ground,
} from './peerless-kit';
import { buildSpider } from './peerless-spider';

/**
 * The wake, in seconds after the call: when each thing starts and when it is complete. Back to
 * sleep, the same clock runs back, `back` times as fast.
 */
const WAKE = {
  aura: [0, 0.35],
  rise: [0.15, 1.4],
  draw: [0.9, 2.0],
  tendrils: [1.7, 2.3],
  swarm: [1.9, 3.4],
  malediction: [2.1, 2.1 + MALEDICTION_SECONDS],
  end: 2.1 + MALEDICTION_SECONDS,
  back: 3,
} as const;
/** The seconds that an aura needs to come in, when the visitor finds it in the middle of its show. */
const COME_IN = 0.6;

/** The measured rubble. It is the same at each build, so one measure serves all of them. */
let measured: Ground | undefined;

/** How far a thing of the wake is, 0 to 1, at a second of the wake. */
const part = (phase: number, [a, b]: readonly [number, number]): number =>
  clamp01((phase - a) / (b - a));

export interface Peerless extends Model {
  readonly update: (dt: number, t: number) => void;
  /** Up: a person is needed. `still`: take the end state at once, with no motion. */
  setUp(on: boolean, still?: boolean): void;
  /** How far he is up: 0 (he sits) to 1 (he floats). */
  readonly risen: number;
  /** How far the malediction is: 0 (the room stands) to 1 (all is flat and in flower). */
  readonly malediction: number;
}

/**
 * now: the clock of the idle cycle, in seconds. The wall clock gives each visitor the same aura at
 * the same moment, and a visitor who comes in can find any aura in the middle of its show.
 */
export function* buildPeerless(now: () => number = () => Date.now() / 1000): Steps<Peerless> {
  const figure = buildFigure();
  yield;
  const root = figure.root;
  // The model is still at the origin with no turn, so this measures in model space.
  const ground = (measured ??= groundOf(figure.seat));
  yield;
  const context: AuraContext = {
    ground,
    marks: figure.marks,
    seat: figure.seat,
    sword: figure.sword,
  };

  const auras: Record<AuraName, Aura> = {
    centipede: buildCentipede(context),
    spider: buildSpider(context),
    bee: buildBee(context),
  };
  yield;
  const tendrils = buildTendrils(context);
  const swarm = buildSwarm(context);
  yield;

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
  const garden = buildGarden(beds);
  yield;

  // A tap finds him by a box that nobody sees. It grows with him when he floats. The energy, the
  // butterflies, and the flowers reach far from him and take no tap.
  const hit = new Mesh(unitBox, new MeshBasicMaterial());
  hit.visible = false;
  root.add(hit);
  const extras: Object3D[] = [tendrils.root, swarm.root, garden.root];
  for (const name of AURAS) extras.push(auras[name].root);
  for (const extra of extras) {
    extra.visible = false;
    extra.traverse((o) => {
      o.raycast = () => {};
    });
    root.add(extra);
  }

  let up = false;
  /** The clock of the wake: 0 (asleep) to WAKE.end. */
  let phase = 0;
  /** How much of the aura is there after he sat down or the page came back: 0 to 1. */
  let come = 0;
  let last = now();
  const turn: Turn = { name: AURAS[0], s: 0 };

  function hide(aura: Aura, t: number): void {
    if (!aura.root.visible) return;
    aura.pose(aura.length, t, 0);
    aura.root.visible = false;
  }

  function update(dt: number, t: number): void {
    phase = up ? Math.min(WAKE.end, phase + dt) : Math.max(0, phase - dt * WAKE.back);

    // He rises a little too far and comes back.
    const x = part(phase, WAKE.rise) - 1;
    const rise = 1 + 2.1 * x * x * x + 1.1 * x * x;
    figure.pose(rise, smooth(part(phase, WAKE.draw)), t);
    const top = MathUtils.lerp(SIZE.seatTop + 1.05, SIZE.float + SIZE.tall, clamp01(rise));
    hit.scale.set(1.1, top, 0.9);
    hit.position.y = top / 2;

    // The idle cycle follows the clock, also while he is awake. So an aura can be in the middle
    // of its show when he sits down again, or when the page was not in view for a time. It then
    // comes in over a short time and does not jump in.
    const clock = now();
    if (Math.abs(clock - last) > 1 || phase >= WAKE.aura[1]) come = 0;
    else if (phase === 0) come = Math.min(1, come + dt / COME_IN);
    last = clock;
    const there = Math.min(come, 1 - part(phase, WAKE.aura));
    auraAt(clock, turn);
    for (const name of AURAS) {
      const aura = auras[name];
      if (name !== turn.name || turn.s <= 0 || there <= 0) hide(aura, t);
    }
    if (turn.s > 0 && there > 0) {
      const aura = auras[turn.name];
      aura.root.visible = true;
      aura.pose(turn.s, t, there);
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
    // The tag and the bubble go up with him.
    get height() {
      return hit.scale.y;
    },
    update,
    setUp(on, still = false) {
      up = on;
      if (!still) return;
      phase = on ? WAKE.end : 0;
      come = 1;
    },
    get risen() {
      return smooth(part(phase, WAKE.rise));
    },
    get malediction() {
      return part(phase, WAKE.malediction);
    },
  };
}
