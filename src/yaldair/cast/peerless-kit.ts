// What the parts of Peerless share: the sizes that they agree on, the shape of each part, the ink
// of the black energy, and the ground that the energy lies on.
//
// Model space: he is at the origin on y = 0 and faces +z. +x is his left hand, the screen right.
import {
  Box3,
  type BufferGeometry,
  DoubleSide,
  type Intersection,
  MeshBasicMaterial,
  type Object3D,
  Raycaster,
  Vector3,
} from 'three';
import type { Vec3 } from '../../lib/box-kit';
import type { FloorPoint, Layout } from '../scene/layout';
import type { Wreck } from '../scene/wreck';

/** The sizes that the parts agree on, in model units. Michael is 1.65 tall. */
export const SIZE = {
  /** The rubble that he sits on: half its width along x, and the height of its top. */
  seatHalf: 0.75,
  seatTop: 0.5,
  /** His height from sole to crown when he stands. */
  tall: 1.7,
  /** The height of his soles over the floor when he floats. */
  float: 0.85,
  /** The blade: the grip above the guard, and the sheath below the guard. */
  grip: 0.34,
  sheath: 0.95,
  /** The idle: the largest radius of a thing in the air. On a phone a wall is 0.9 away. */
  air: 0.9,
  /** The idle: the largest radius of a thing that is drawn onto the ground. */
  reach: 1.5,
  /** Awake: the largest radius and height of the tendrils and the butterflies. */
  burst: 1.7,
  burstTop: 3.2,
} as const;

/** The versions of one part, by a short name. The mockup page shows the names. */
export type Versions<T> = Readonly<Record<string, T>>;

// The ink.

export const INK = '#0b0a10';
const inks: { one?: MeshBasicMaterial; both?: MeshBasicMaterial; ground?: MeshBasicMaterial } = {};
/** The black energy: flat black that takes no light. `both`: it shows from both sides. */
export function ink(both = false): MeshBasicMaterial {
  if (both) return (inks.both ??= new MeshBasicMaterial({ color: INK, side: DoubleSide }));
  return (inks.one ??= new MeshBasicMaterial({ color: INK }));
}
/** The ink of a thing that lies on the ground. It wins against the surface below it. */
export function inkOnGround(): MeshBasicMaterial {
  return (inks.ground ??= new MeshBasicMaterial({
    color: INK,
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  }));
}

// The ground.

/** The ground around him: the floor (height 0) and his rubble. Model space. */
export interface Ground {
  /** The height of the ground at a point. */
  height(x: number, z: number): number;
  /** The direction that the ground faces at a point, with length 1. */
  normal(x: number, z: number, out: Vector3): Vector3;
}

/**
 * Measures the rubble from above, one ray for each cell. Call it while the model is at the origin
 * with no turn and no parent, so the space of the scene is the space of the model.
 */
export function groundOf(seat: Object3D, cell = 0.04): Ground {
  seat.updateWorldMatrix(true, true);
  const box = new Box3().setFromObject(seat);
  const x0 = box.min.x - cell * 2;
  const z0 = box.min.z - cell * 2;
  const nx = Math.ceil((box.max.x - box.min.x) / cell) + 5;
  const nz = Math.ceil((box.max.z - box.min.z) / cell) + 5;
  const raw = new Float32Array(nx * nz);
  const ray = new Raycaster();
  const from = new Vector3();
  const down = new Vector3(0, -1, 0);
  const hits: Intersection[] = [];
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      from.set(x0 + ix * cell, box.max.y + 1, z0 + iz * cell);
      ray.set(from, down);
      hits.length = 0;
      ray.intersectObject(seat, true, hits);
      raw[iz * nx + ix] = Math.max(0, hits[0]?.point.y ?? 0);
    }
  }
  // A ray can fall through a slit between two stones. Each cell takes the highest of its
  // neighbors, so no pin hole stays.
  const h = new Float32Array(nx * nz);
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      let top = 0;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const jx = ix + dx;
          const jz = iz + dz;
          if (jx < 0 || jz < 0 || jx >= nx || jz >= nz) continue;
          top = Math.max(top, raw[jz * nx + jx] ?? 0);
        }
      }
      h[iz * nx + ix] = top;
    }
  }
  const at = (i: number): number => h[i] ?? 0;
  function height(x: number, z: number): number {
    const fx = (x - x0) / cell;
    const fz = (z - z0) / cell;
    if (fx < 0 || fz < 0 || fx >= nx - 1 || fz >= nz - 1) return 0;
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const ax = fx - ix;
    const az = fz - iz;
    const i = iz * nx + ix;
    const near = at(i) + (at(i + 1) - at(i)) * ax;
    const far = at(i + nx) + (at(i + nx + 1) - at(i + nx)) * ax;
    return near + (far - near) * az;
  }
  return {
    height,
    normal(x, z, out) {
      const e = cell;
      return out
        .set(height(x - e, z) - height(x + e, z), 2 * e, height(x, z - e) - height(x, z + e))
        .normalize();
    },
  };
}

/**
 * Lays a shape onto the ground: each point keeps its x and z in model space and takes the height
 * of the ground there, plus `lift`. Give it enough points, because the rubble has steps.
 */
export function drape<G extends BufferGeometry>(shape: G, ground: Ground, lift = 0.02): G {
  const p = shape.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, ground.height(p.getX(i), p.getZ(i)) + lift);
  p.needsUpdate = true;
  shape.computeVertexNormals();
  shape.computeBoundingSphere();
  return shape;
}

// The parts.

/** Points of the model that other parts aim at. */
export interface Marks {
  /** The top of the rubble under him. */
  seat: Vec3;
  /** His chest and the middle of his head while he sits. */
  chest: Vec3;
  head: Vec3;
  /** The guard of the blade while it floats in the idle. */
  sword: Vec3;
  /** His chest when he floats. */
  floatChest: Vec3;
}

/** The man, his blade, and his rubble. */
export interface Figure {
  /** All of it. It stands on y = 0. */
  readonly root: Object3D;
  /** The rubble. It does not move. The ground is measured from it. */
  readonly seat: Object3D;
  /**
   * The blade. Its origin is the guard. Its own +y goes along the grip to the pommel, and the
   * sheath goes along -y. In the idle it floats upright at `marks.sword` with the tip down.
   */
  readonly sword: Object3D;
  readonly marks: Marks;
  /**
   * rise: 0 (he sits) to 1 (he floats upright). It can go a little above 1.
   * draw: 0 (the blade is in its sheath) to 1 (he holds the bare blade upright before his face).
   * t: the running time, for the breath, the hair, and the cloth.
   * A pure function of its arguments.
   */
  pose(rise: number, draw: number, t: number): void;
}

/** What an aura or a wake part builds on. */
export interface AuraContext {
  readonly ground: Ground;
  readonly marks: Marks;
  /** The rubble. An aura can hide it or change its scale, and puts it back at k = 0. */
  readonly seat: Object3D;
  /** The blade. A part can add its own child to it, to ride with it. */
  readonly sword: Object3D;
}

/** One aura of the idle: the centipede, the spider, or the bee. */
export interface Aura {
  /** In model space. The director sets `visible`. */
  readonly root: Object3D;
  /** The seconds of one show, its start and its end included. */
  readonly length: number;
  /**
   * s: the seconds since the show began, 0 to `length`. At both ends nothing of it shows.
   * t: the running time, for motion with no end.
   * k: how much of it is there. 1 in the idle. It falls to 0 in a third of a second when he wakes,
   *    and at 0 nothing shows and all that the aura changed outside its root is as before.
   * A pure function of its arguments.
   */
  pose(s: number, t: number, k: number): void;
}

/** A part that shows when he is awake: the tendrils, or the butterflies around him. */
export interface Wake {
  /** In model space. The director sets `visible`. */
  readonly root: Object3D;
  /** k: 0 (nothing) to 1 (all of it is out). t: the running time. A pure function. */
  pose(k: number, t: number): void;
}

/** A patch where plants grow. */
export interface Bed {
  /** The middle of the patch on its surface. */
  p: Vec3;
  /** The radius of the patch. */
  r: number;
  /** When its growth starts, as a part of the whole growth: 0 (first) to 0.7 (last). */
  at: number;
}

/** The flowers and the small animals of the malediction. */
export interface Garden {
  /** In the space of its beds. */
  readonly root: Object3D;
  /** k: the growth, 0 (bare) to 1 (in full flower). t: the running time. A pure function. */
  pose(k: number, t: number): void;
}

export interface RuinContext {
  readonly layout: Layout;
  /**
   * The parts of the room that the malediction clears: the walls, the plane, the dead, the
   * living. Peerless is not in it. The ruin can change `visible` and `scale` of these objects and
   * nothing else, because some of them move by their own code. It reads them at the build to know
   * what stands where. The list is not the same on each branch, so do not expect a fixed order.
   */
  readonly live: readonly Object3D[];
  /** Where Peerless is, in room coordinates [u, v]. */
  readonly origin: FloorPoint;
  /** Makes the plants for beds in room coordinates. */
  garden(beds: readonly Bed[]): Garden;
}

/** A proposal for the place where he sits, and for the changes of the room that go with it. */
export interface Staging {
  /** The floor plan with the changes: his place (`still.clippy`), the dead, the walk, the flight. */
  readonly layout: Layout;
  /** Builds the wreck for this floor plan, with the changes that a floor plan cannot say. */
  wreck(): Wreck;
  /** What changes and why, in a few plain sentences. The mockup page shows it. */
  readonly note: string;
}

/** The room after the malediction: flat rubble with a garden on it. */
export interface Ruin {
  /** In room space: x is u, z is v, y is up. */
  readonly root: Object3D;
  /**
   * k: 0 (the room stands, and all of `live` is as before) to 1 (all is flat and in flower).
   * t: the running time. A pure function of its arguments.
   */
  pose(k: number, t: number): void;
}
