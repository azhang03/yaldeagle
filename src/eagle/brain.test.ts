import { describe, expect, it } from 'vitest';
import { boundsContains } from '../lib/bounds';
import { createRandom } from '../lib/rng';
import { ROOM_AZIMUTH, ROOM_BOUNDS, roomPoint } from '../lib/room';
import { ITEM_CLEARANCE, ITEMS } from '../room/items';
import { facingVector, TUNING, type Action, type Pose } from './actions';
import { createBrain, type Brain, type Obstacle } from './brain';
import replayText from './brain-replay.fixture.json?raw';

// The real room: its bounds, one obstacle for each item, and the start of main.ts.
const OBSTACLES: readonly Obstacle[] = ITEMS.map((item) => ({
  ...roomPoint(item.u, item.v),
  radius: ITEM_CLEARANCE,
}));
const START: Pose = { ...roomPoint(0, 0.6), facing: 2 };

const insideObstacle = (x: number, z: number): boolean =>
  OBSTACLES.some((o) => Math.hypot(x - o.x, z - o.z) < o.radius);

/** Time steps from 0.005 to 0.05 s, from their own seed, like a real frame loop. */
function steps(seed: number): () => number {
  const random = createRandom(seed);
  return () => 0.005 + random() * 0.045;
}

/** Runs a brain for `seconds` and returns the actions in order. */
function run(seed: number, seconds: number, dtSeed = 1): Action[] {
  const brain = createBrain(createRandom(seed), ROOM_BOUNDS, OBSTACLES, START);
  const nextDt = steps(dtSeed);
  const actions: Action[] = [];
  for (let t = 0; t < seconds;) {
    const dt = nextDt();
    t += dt;
    actions.push(...brain.update(dt));
  }
  return actions;
}

/**
 * Runs a brain for `seconds` and checks each action and each frame. Plain checks in the loop (an
 * expect for each step is too slow). Returns the first problem, the hop count, and the first
 * action.
 */
function check(
  brain: Brain,
  seconds: number,
  nextDt: () => number,
): { problem: string; hops: number; first: Action | null } {
  let { x, z, facing } = brain.pose();
  let hops = 0;
  let problem = '';
  let first: Action | null = null;
  // The current body action, and the frame time of the last look in the current rests.
  let body: Action | null = null;
  let lastLook = -Infinity;
  const isRest = (a: Action | null) => a?.kind === 'idle' && a.duration >= TUNING.rest.min;
  for (let t = 0; t < seconds && !problem;) {
    const dt = nextDt();
    t += dt;
    for (const action of brain.update(dt)) {
      first ??= action;
      if (!(action.duration > 0)) problem = `${action.kind} with duration ${action.duration}`;
      if (action.kind !== 'look') {
        // A rest after a rest keeps the head on its look. Other actions end the looks.
        if (!(isRest(action) && isRest(body))) lastLook = -Infinity;
        body = action;
      }
      if (action.kind === 'hop') {
        hops++;
        const step = facingVector(facing);
        const length = TUNING.hop.length;
        if (action.fromX !== x || action.fromZ !== z) problem = 'hop does not start at the pose';
        if (
          Math.abs(action.toX - x - step.x * length) > 1e-9 ||
          Math.abs(action.toZ - z - step.z * length) > 1e-9
        ) {
          problem = 'hop is not one hop length in the facing direction';
        }
        if (insideObstacle(action.toX, action.toZ)) problem = `hop into an obstacle at ${t}`;
        x = action.toX;
        z = action.toZ;
      } else if (action.kind === 'turn') {
        if (action.from !== facing || Math.abs(action.to - action.from) !== 1) {
          problem = `turn from ${action.from} to ${action.to} while facing ${facing}`;
        }
        facing = (action.to + 8) % 8;
      } else if (action.kind === 'look') {
        if (Math.abs(action.yaw) > TUNING.look.maxYaw) problem = `look yaw ${action.yaw}`;
        if (!isRest(body)) problem = `look during ${body?.kind ?? 'no action'}`;
        // The frame times can move each event by up to one step (0.05 s).
        if (t - lastLook < TUNING.look.hold.min - 0.1) {
          problem = `look held for only ${(t - lastLook).toFixed(2)} s`;
        }
        lastLook = t;
      }
    }
    const pose = brain.pose();
    if (pose.x !== x || pose.z !== z || pose.facing !== facing) problem = 'pose and actions differ';
    if (!Number.isInteger(pose.facing) || pose.facing < 0 || pose.facing > 7) {
      problem = `facing ${pose.facing}`;
    }
    if (!boundsContains(ROOM_BOUNDS, pose.x, pose.z)) problem = `outside at t = ${t.toFixed(2)}`;
  }
  return { problem, hops, first };
}

describe('brain', () => {
  it('stays in the room, lands on no item, faces 45° steps, and wanders, for 50 seeds and 10 minutes', () => {
    // Each seed reports its first problem.
    const problems: string[] = [];
    for (let seed = 1; seed <= 50; seed++) {
      const brain = createBrain(createRandom(seed), ROOM_BOUNDS, OBSTACLES, START);
      let { problem, hops } = check(brain, 600, steps(seed + 1000));
      // About 1.2 s for each hop and its pause (about 20 hops each minute in a simulation).
      // Rests, turns, and squawks take part of the time.
      if (!problem && hops <= 100) problem = `only ${hops} hops`;
      if (problem) problems.push(`seed ${seed}: ${problem}`);
    }
    expect(problems).toEqual([]);
  });

  it('gives the same actions for the same seed with different frame times', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const a = run(seed, 300, 1);
      const b = run(seed, 300, 2);
      // The two runs end at slightly different times, so compare all but the last few actions.
      const n = Math.min(a.length, b.length) - 3;
      expect(a.slice(0, n), `seed ${seed}`).toEqual(b.slice(0, n));
    }
    expect(run(7, 120)).not.toEqual(run(8, 120));
  });

  it('starts again with a pause after a restart at a visit spot, then follows the same rules', () => {
    // The visit spot of the item fe: 1.05 to the screen right of the item.
    const fe = ITEMS.find((item) => item.id === 'fe');
    if (!fe) throw new Error('No item fe.');
    const item = roomPoint(fe.u, fe.v);
    const spot: Pose = {
      x: item.x + 1.05 * Math.cos(ROOM_AZIMUTH),
      z: item.z - 1.05 * Math.sin(ROOM_AZIMUTH),
      facing: 0,
    };
    const problems: string[] = [];
    for (let seed = 1; seed <= 20; seed++) {
      const brain = createBrain(createRandom(seed), ROOM_BOUNDS, OBSTACLES, START);
      for (let t = 0; t < 20; t += 0.02) brain.update(0.02);
      brain.restart(spot);
      expect(brain.pose()).toEqual(spot);
      let { problem, hops, first } = check(brain, 600, steps(seed));
      if (!(first?.kind === 'idle' && first.duration < TUNING.rest.min)) {
        problem ||= `first action ${first?.kind} for ${first?.duration} s`;
      }
      if (!problem && hops <= 100) problem = `only ${hops} hops`;
      if (problem) problems.push(`seed ${seed}: ${problem}`);
    }
    expect(problems).toEqual([]);
  });

  it('walks out of an item circle that leaves no line that fits', () => {
    // A circle of radius 4 around the start: each line of 2 to 6 hops (up to 3 units) ends in it.
    const big: Obstacle[] = [{ ...START, radius: 4 }];
    for (let seed = 1; seed <= 10; seed++) {
      const brain = createBrain(createRandom(seed), ROOM_BOUNDS, big, START);
      let out = -1;
      for (let t = 0; t < 120 && out < 0; t += 0.02) {
        brain.update(0.02);
        const { x, z } = brain.pose();
        if (!boundsContains(ROOM_BOUNDS, x, z)) throw new Error(`seed ${seed}: left the room`);
        if (Math.hypot(x - START.x, z - START.z) >= 4) out = t;
      }
      expect(out, `seed ${seed}`).toBeGreaterThan(0);
    }
  });

  it('ends a way out of a circle outside it, so the eagle does not rest in it', () => {
    // A circle of radius 1.2 around the start: the first hop of each line lands in it, so no line
    // fits. Lines of 3 hops or more end outside it.
    const circle: Obstacle[] = [{ ...START, radius: 1.2 }];
    const problems: string[] = [];
    for (let seed = 1; seed <= 30; seed++) {
      const brain = createBrain(createRandom(seed), ROOM_BOUNDS, circle, START);
      // The eagle can rest at the start. After its first hop, it must not stop in the circle.
      let hopped = false;
      for (let t = 0; t < 60; t += 0.02) {
        for (const action of brain.update(0.02)) {
          if (action.kind === 'hop') hopped = true;
          const { x, z } = brain.pose();
          const rest = action.kind === 'idle' && action.duration >= TUNING.rest.min;
          if (hopped && rest && Math.hypot(x - START.x, z - START.z) < 1.2) {
            problems.push(`seed ${seed}: rest in the circle at ${t.toFixed(1)} s`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });
});

describe('ask', () => {
  /** The actions of a brain for 40 s, with the time steps of dt seed 3. */
  function replay(seed: number): Action[] {
    const brain = createBrain(createRandom(seed), ROOM_BOUNDS, OBSTACLES, START);
    const nextDt = steps(3);
    const actions: Action[] = [];
    for (let t = 0; t < 40;) {
      const dt = nextDt();
      t += dt;
      actions.push(...brain.update(dt));
    }
    return actions;
  }

  it('plays a seed as before ask existed, when nothing asks', () => {
    // The fixture holds the actions of seeds 7 and 2024 from the brain before ask existed.
    const before = JSON.parse(replayText) as Record<string, Action[]>;
    for (const seed of [7, 2024]) {
      expect(replay(seed), `seed ${seed}`).toEqual(before[String(seed)]);
    }
  });

  it('makes the next body choice a squawk', () => {
    let askedAt = -1;
    let squawkAt = -1;
    const brain = createBrain(createRandom(7), ROOM_BOUNDS, OBSTACLES, START);
    for (let t = 0; t < 30 && squawkAt < 0; t += 0.02) {
      if (askedAt < 0 && t > 5) {
        brain.ask('squawk');
        askedAt = t;
      }
      for (const action of brain.update(0.02)) {
        if (askedAt >= 0 && squawkAt < 0 && action.kind !== 'look') {
          // The first body action after the ask can be the pause of a hop or a turn.
          if (action.kind === 'squawk') squawkAt = t;
          else expect(action.kind).toBe('idle');
        }
      }
    }
    expect(squawkAt).toBeGreaterThan(0);
    // The longest wait is a rest and then a pause.
    expect(squawkAt - askedAt).toBeLessThanOrEqual(TUNING.rest.max + TUNING.pause.max + 0.04);
  });

  it('adds one squawk and leaves the other moves as they were', () => {
    let asked = false;
    let count = 0;
    const brain = createBrain(createRandom(2024), ROOM_BOUNDS, OBSTACLES, START);
    const nextDt = steps(3);
    const actions: Action[] = [];
    let index = -1;
    for (let t = 0; t < 40;) {
      const dt = nextDt();
      t += dt;
      if (!asked && t > 3) {
        brain.ask('squawk');
        asked = true;
        count = actions.length;
      }
      for (const action of brain.update(dt)) {
        if (index < 0 && asked && action.kind === 'squawk') index = actions.length;
        actions.push(action);
      }
    }
    expect(index).toBeGreaterThanOrEqual(count);
    actions.splice(index, 1);
    const plain = replay(2024);
    expect(actions).toEqual(plain.slice(0, actions.length));
  });

  it('drops the ask on a restart', () => {
    const brain = createBrain(createRandom(7), ROOM_BOUNDS, OBSTACLES, START);
    brain.ask('squawk');
    brain.restart(START);
    const first = brain.update(0.02).find((a) => a.kind !== 'look');
    expect(first?.kind).toBe('idle');
    const second = brain.update(first?.duration ?? 0).find((a) => a.kind !== 'look');
    expect(second?.kind).not.toBe('squawk');
  });
});
