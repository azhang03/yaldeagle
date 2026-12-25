// The two floor plans of the crash: wide and tall screens. Room coordinates: u goes to the screen
// right, v comes toward the viewer, y is up. The scene root turns by AZ, so inside it a local x
// is u and a local z is v. Every model faces +z, toward the viewer. No Three.js, so Vitest can
// test it.

/** A place on the floor: [u, v, turn about y]. */
export type Spot = readonly [number, number, number?];
/** A point of the walk: [u, v]. */
export type FloorPoint = readonly [number, number];
/** A point of the flight: [u, v, y]. */
export type AirPoint = readonly [number, number, number];

/** The old staff. All of them are dead. */
export const DEAD = [
  'grandpa',
  'claude',
  'librarian',
  'actuary',
  'mechanic',
  'clerk',
  'twin',
  'bouncer',
  'pricer',
  'clock',
  'auditor',
  'scout',
  'foreman',
  'treasurer',
] as const;
export type DeadName = (typeof DEAD)[number];

/** The living that stay in one place. */
export const STILL = [
  'michael',
  'freddy',
  'monkeys',
  'jensen',
  'beast',
  'peerless',
  'moai',
] as const;
export type StillName = (typeof STILL)[number];

export interface Layout {
  name: 'wide' | 'tall';
  /** The floor rectangle that the overview shows. top: the height of the tallest models. */
  rect: { u0: number; u1: number; v0: number; v1: number; top: number };
  bounds: { u0: number; u1: number; v0: number; v1: number };
  /**
   * The plane. nose: the floor point under the tip of the nose. yaw: the turn of the whole plane;
   * at 0 it points to the screen left, and a positive yaw brings the nose toward the viewer.
   * tail: the length from the tip of the nose to the torn end.
   */
  plane: { nose: FloorPoint; yaw: number; tail: number };
  /** Where the slide from the open door meets the floor. */
  slideFoot: FloorPoint;
  /** The middle of the departures board on the back wall: [u, y], with its size. */
  board: { u: number; y: number; w: number; h: number };
  /**
   * Peerless is black, so he sits on the light wood of the lab. The flight of Dragon and the walk
   * of Camel do not cross him on the screen.
   */
  still: Record<StillName, Spot>;
  /** Pricer is not here: the pricer lies on the cockpit window, in the space of the plane. */
  dead: Record<Exclude<DeadName, 'pricer'>, Spot>;
  /** Where the bags of finished work lie until Camel takes them. */
  bags: { michael: FloorPoint; freddy: FloorPoint };
  /** The closed walk of Camel. The hatch is the stop where he unloads into the plane. */
  walk: { points: readonly FloorPoint[]; hatch: FloorPoint };
  /** The closed flight of Dragon when nothing calls him. */
  flight: readonly AirPoint[];
}

export const LAYOUTS: Record<'wide' | 'tall', Layout> = {
  wide: {
    name: 'wide',
    rect: { u0: -8.3, u1: 8.9, v0: -5.9, v1: 4.7, top: 2.9 },
    bounds: { u0: -8, u1: 8, v0: -5.6, v1: 4.4 },
    plane: { nose: [-2.0, -0.2], yaw: 0.1, tail: 10.45 },
    slideFoot: [0.35, 2.55],
    board: { u: 5.2, y: 2.15, w: 3.2, h: 1.35 },
    still: {
      michael: [-2.0, 2.7, 0.12],
      freddy: [2.15, 2.7, -0.12],
      monkeys: [-6.6, 0.9, 0.2],
      jensen: [6.95, 1.85, -0.25],
      beast: [-6.9, -1.9, 0.35],
      peerless: [-3.65, -2.75, 0.15],
      moai: [4.05, 2.45, -0.15],
    },
    dead: {
      grandpa: [-5.3, -5.45],
      claude: [-2.1, -5.45],
      librarian: [-6.9, -4.4],
      actuary: [0.2, -4.35],
      mechanic: [-1.75, -4.3],
      clerk: [6.85, 4.0],
      twin: [5.55, 4.0],
      bouncer: [-4.2, -0.1],
      clock: [-4.3, 1.95],
      auditor: [-4.3, 3.8],
      scout: [-7.1, 3.3],
      foreman: [-5.9, 3.9],
      treasurer: [6.3, 0.45],
    },
    bags: { michael: [-3.15, 3.35], freddy: [3.3, 3.45] },
    walk: {
      points: [
        [5.2, 1.5],
        [5.85, 1.85],
        [5.9, 2.55],
        [5.2, 3.1],
        [4.1, 3.95],
        [0.2, 4.1],
        [-2.6, 4.05],
        [-3.7, 3.1],
        [-3.7, 1.9],
        [-3.85, 1.15],
        [-4.35, 0.85],
        [-4.85, 1.15],
        [-4.95, 1.9],
        [-4.9, 2.5],
        [-4.5, 3],
        [-3.4, 3.5],
        [-1, 3.8],
        [2.6, 3.7],
        [3.9, 3.35],
        [4.7, 2.7],
        [4.75, 1.95],
      ],
      hatch: [5.2, 1.5],
    },
    flight: [
      [-2.2, 2.5, 2.4],
      [-5.0, 1.9, 2.2],
      [-6.7, -1.0, 2.6],
      [-6.3, -4.0, 2.9],
      [-3.6, -4.7, 3.05],
      [-0.6, -4.2, 3.1],
      [1.4, -2.7, 3.0],
      [3.8, -1.9, 2.9],
      [6.4, -0.4, 3.0],
      [6.2, 2.2, 2.3],
      [3.2, 3.2, 2.7],
      [0.2, 2.0, 2.9],
    ],
  },
  tall: {
    name: 'tall',
    rect: { u0: -4.1, u1: 4.1, v0: -8.9, v1: 7.7, top: 2.9 },
    bounds: { u0: -3.8, u1: 3.8, v0: -8.6, v1: 7.4 },
    plane: { nose: [-2.3, -1.1], yaw: 0.1, tail: 6.45 },
    slideFoot: [0.1, 1.55],
    board: { u: 2.0, y: 2.1, w: 3.0, h: 1.35 },
    still: {
      michael: [-2.05, 2.1, 0.1],
      freddy: [1.75, 2.1, -0.1],
      monkeys: [-2.5, 5.7, 0.15],
      jensen: [2.6, 5.7, -0.15],
      beast: [-2.9, -4.75, 0.35],
      peerless: [-0.75, -6.3, 0.1],
      moai: [3.12, 3.35, -0.1],
    },
    dead: {
      grandpa: [-3.0, -8.45],
      claude: [-1.6, -8.45],
      librarian: [-2.9, -6.2],
      actuary: [-3.0, -2.2],
      mechanic: [3.1, -5.5],
      clerk: [3.0, 4.2],
      twin: [1.8, 4.2],
      bouncer: [-3.0, 0.4],
      clock: [-3.0, 3.9],
      auditor: [-1.1, 4.7],
      scout: [-0.7, 6.8],
      foreman: [0.8, 6.7],
      treasurer: [2.7, -0.2],
    },
    bags: { michael: [-3.0, 2.75], freddy: [2.75, 2.8] },
    walk: {
      points: [
        [2.45, 0.75],
        [2.75, 1.2],
        [2.8, 2.0],
        [2.4, 3.1],
        [1.7, 3.65],
        [-0.2, 3.75],
        [-2.3, 3.7],
        [-2.95, 3.45],
        [-2.95, 3.1],
        [-2.3, 2.9],
        [-0.1, 2.9],
        [1.5, 2.95],
        [2.1, 2.6],
        [2.3, 1.9],
        [2.15, 1.2],
      ],
      hatch: [2.45, 0.75],
    },
    flight: [
      [-1.8, 2.0, 2.5],
      [-2.9, 1.0, 2.4],
      [-2.6, -0.2, 2.5],
      [-1.0, -0.4, 2.75],
      [1.0, -0.4, 2.8],
      [2.6, -0.4, 2.8],
      [2.8, 1.4, 2.6],
      [1.6, 3.2, 2.5],
      [2.0, 5.2, 2.2],
      [-0.6, 5.6, 2.4],
      [-2.2, 4.0, 2.4],
    ],
  },
};
