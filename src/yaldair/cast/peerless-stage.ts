// The stagings of Peerless: where he sits, and how the room changes for him.
//
// Rules that all proposals follow:
// - He is black, so a floor that is lighter than he is lies behind him, and a pool of cool light
//   lies on that floor. The two leads have warm light, so the eye keeps the two apart.
// - Nothing stands within CLEAR of him. The drawings on the ground (radius 1.5) stay in view.
// - The loose things that were there lie in a ring around him, as if something pushed them away.
// - Dragon and Camel do not cross him on the screen.
import { Group } from 'three';
import { kit } from '../../lib/box-kit';
import type { FloorPoint, Layout } from '../scene/layout';
import { buildWreck, type Wreck } from '../scene/wreck';
import { bake, paint, pool, poolMat } from '../scene/wreck-kit';
import { flatPartition } from '../scene/wreck-pieces';
import type { Staging, Versions } from './peerless-kit';

/** The radius of the bare floor around him. The drawings on the ground have the radius 1.5. */
const CLEAR = 1.65;

/** The parts of a floor plan that a proposal changes. */
interface Plan {
  /** His place. */
  at: readonly [number, number, number];
  dead: Partial<Layout['dead']>;
  walk?: Layout['walk']['points'];
  flight?: Layout['flight'];
  /** Loose pieces of the wreck: the usual place, and the new place. null: the piece goes. */
  moves?: readonly (readonly [FloorPoint, FloorPoint | null])[];
  /** The size of the light on the floor, and its strength. */
  light: readonly [number, number, number];
  /** More things for the room, in room coordinates. */
  extra?: (root: Group) => void;
}

const same = (a: FloorPoint, b: FloorPoint): boolean =>
  Math.abs(a[0] - b[0]) < 0.01 && Math.abs(a[1] - b[1]) < 0.01;

/** Builds a proposal. It gives the same objects for the same floor plan. */
function staging(note: string, plans: Record<Layout['name'], Plan>): (base: Layout) => Staging {
  const made = new Map<Layout, Staging>();
  return (base) => {
    const old = made.get(base);
    if (old) return old;
    const plan = plans[base.name];
    const [u, v] = plan.at;
    const layout: Layout = {
      ...base,
      still: { ...base.still, clippy: plan.at },
      dead: { ...base.dead, ...plan.dead },
      walk: { ...base.walk, points: plan.walk ?? base.walk.points },
      flight: plan.flight ?? base.flight,
    };
    /** A listed piece goes to its new place. A piece that is too near goes out to the ring. */
    const rearrange = (place: FloorPoint): FloorPoint | null => {
      const listed = plan.moves?.find(([from]) => same(from, place));
      if (listed) return listed[1];
      const du = place[0] - u;
      const dv = place[1] - v;
      const d = Math.hypot(du, dv);
      if (d >= CLEAR || d < 0.01) return place;
      const far = (CLEAR + 0.25 * d) / d;
      return [u + du * far, v + dv * far];
    };
    const result: Staging = {
      layout,
      note,
      wreck(): Wreck {
        const wreck = buildWreck(layout, rearrange);
        const more = new Group();
        // The light lies below the ink of the drawings (0.02), so the ink stays black.
        const [ru, rv, strength] = plan.light;
        more.add(pool(u, v, ru, rv, poolMat('#a9c8ff', strength), 0.012));
        plan.extra?.(more);
        wreck.root.add(bake(more));
        return wreck;
      },
    };
    made.set(base, result);
    return result;
  };
}

/** The light of the moon on the back windows. He is black against it when he floats. */
function moonlight(root: Group, u: number, y: number, v: number, w: number, h: number): void {
  const glow = pool(u, v, w, h, poolMat('#8fb4ff', 0.75));
  glow.rotation.x = 0;
  glow.position.set(u, y, v + 0.03);
  root.add(glow);
}

/** The usual place of the leaning glass wall between the lab and the fill desk. */
const GLASS_WALL: FloorPoint = [-1.2, -4.5];

// The wide walk of Camel without its way up to the lab. He turns around the broken clock.
const SHORT_WALK: Plan['walk'] = [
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
];
// The wide flight goes around the lab: in front of it, and then high along the back windows.
const AROUND: Plan['flight'] = [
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
];
// The tall flight stays in front of the lab. It turns over the plane.
const BEFORE: Plan['flight'] = [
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
];

/** The staging that Andrew chose: his place in the lab, and the room that goes with it. */
export function stagePeerless(base: Layout): Staging {
  return STAGINGS.clearing!(base);
}

export const STAGINGS: Versions<(layout: Layout) => Staging> = {
  // No change. For the comparison.
  asis: (layout) => ({
    layout,
    wreck: () => buildWreck(layout),
    note: 'The room as it is. He sits where Bobber sat.',
  }),

  // The glass wall is down. He sits before the big window, and the moon is behind him.
  window: staging(
    'He sits on the bare wood floor before the big window, with the light of the moon behind ' +
      'him. On a wide screen the leaning glass wall is down, so the lab and the fill desk are ' +
      'one open floor, and the two old partners frame him. Dragon and Camel keep away from him.',
    {
      wide: {
        at: [-2.75, -3.45, 0.1],
        dead: {
          grandpa: [-5.3, -5.45],
          claude: [-0.6, -5.45],
          actuary: [-5.4, -2.3],
          mechanic: [1.1, -4.3],
          bouncer: [-4.2, -0.1],
          clock: [-4.3, 1.95],
        },
        walk: SHORT_WALK,
        flight: AROUND,
        moves: [
          [GLASS_WALL, null],
          [[-2.35, -4.55], null],
          [[-2.75, -3.95], null],
          [[-1.85, -3.85], null],
          [[-3.6, -1.95], null],
          [
            [-0.2, -5.25],
            [1.0, -5.25],
          ],
          [[0.95, -4.85], null],
          [[0.45, -3.95], null],
        ],
        light: [2.4, 1.7, 0.34],
        extra(root) {
          moonlight(root, -2.4, 1.6, -5.6, 3.0, 1.15);
          // The glass wall lies on the floor beside him.
          const k = kit(paint, false);
          k.g.position.set(-0.35, 0, -4.4);
          k.g.rotation.y = -0.25;
          flatPartition(k, 2.1, 1.2);
          root.add(k.g);
        },
      },
      tall: {
        at: [-0.95, -6.9, 0.1],
        dead: {
          grandpa: [-3.2, -8.45],
          claude: [-2.1, -8.45],
          actuary: [-3.0, -2.2],
          mechanic: [3.1, -5.5],
        },
        flight: BEFORE,
        moves: [
          [[-0.35, -8.25], null],
          [[-1.75, -7.4], null],
          [[-0.45, -7.3], null],
          [[-1.2, -4.45], null],
        ],
        light: [2.0, 1.6, 0.34],
        extra: (root) => moonlight(root, -0.95, 1.6, -8.6, 1.15, 1.15),
      },
    },
  ),

  // The bare wood floor of the lab is his. The glass wall and the furniture stay.
  clearing: staging(
    'He sits in the middle of the wood floor of the lab, and the wreck lies in a ring around ' +
      'him. The walls stay as they are. Some of the dead move to the side. Dragon and Camel ' +
      'keep away from him.',
    {
      wide: {
        at: [-3.65, -2.75, 0.15],
        dead: {
          grandpa: [-5.3, -5.45],
          claude: [-2.1, -5.45],
          actuary: [0.2, -4.35],
          mechanic: [-1.75, -4.3],
          bouncer: [-4.2, -0.1],
          clock: [-4.3, 1.95],
        },
        walk: SHORT_WALK,
        flight: AROUND,
        moves: [
          [[-2.75, -3.95], null],
          [[-1.85, -3.85], null],
          [[0.45, -3.95], null],
        ],
        light: [2.3, 1.7, 0.3],
      },
      tall: {
        at: [-0.75, -6.3, 0.1],
        dead: { actuary: [-3.0, -2.2], mechanic: [3.1, -5.5] },
        flight: BEFORE,
        moves: [
          [[-1.75, -5.0], null],
          [[-1.2, -4.45], null],
          [[-0.45, -7.3], null],
          [[-0.35, -8.25], null],
          [
            [-1.75, -7.4],
            [-2.6, -7.6],
          ],
        ],
        light: [2.0, 1.6, 0.3],
      },
    },
  ),

  // He is in the front row, on the floor of the old operations room.
  front: staging(
    'He sits in the front row, on the floor of the old operations room, as large as the two ' +
      'leads. Most of the dead that lay there move to the lab, and the glass is gone. On a wide ' +
      'screen Camel turns at the desk of Michael. Dragon keeps away from him.',
    {
      wide: {
        at: [-4.6, 2.55, 0.15],
        dead: {
          clock: [-3.3, -1.7],
          auditor: [-2.2, -3.0],
          foreman: [-3.9, -3.2],
          bouncer: [-3.6, -0.3],
        },
        walk: [
          [5.2, 1.5],
          [5.85, 1.85],
          [5.9, 2.55],
          [5.2, 3.1],
          [4.1, 3.95],
          [0.2, 4.1],
          [-1.7, 4.1],
          [-2.5, 4.02],
          [-2.8, 3.72],
          [-2.45, 3.45],
          [-1.6, 3.42],
          [0.2, 3.55],
          [2.6, 3.6],
          [3.9, 3.35],
          [4.7, 2.7],
          [4.75, 1.95],
        ],
        flight: [
          [-2.0, 1.6, 2.6],
          [-4.8, -0.2, 2.7],
          [-5.6, -2.4, 2.8],
          [-3.2, -3.6, 3.1],
          [0.4, -1.6, 3.2],
          [3.6, -2.0, 2.9],
          [6.4, -0.4, 3.0],
          [6.2, 2.2, 2.3],
          [3.2, 3.2, 2.7],
          [0.2, 2.0, 2.9],
        ],
        moves: [
          [[-4.75, 2.9], null],
          [
            [-5.35, 4.1],
            [-6.7, 3.6],
          ],
        ],
        light: [2.1, 1.7, 0.45],
      },
      tall: {
        at: [0.4, 5.8, 0],
        dead: {
          clock: [-3.0, -2.2],
          auditor: [-0.5, -7.3],
          scout: [-3.0, 3.9],
          foreman: [2.05, 6.65],
        },
        flight: [
          [-2.0, 1.8, 2.5],
          [-2.9, -0.8, 2.6],
          [-2.2, -4.0, 2.7],
          [0.4, -4.6, 3.0],
          [2.4, -2.6, 3.0],
          [2.8, 0.2, 2.8],
          [1.8, 1.8, 2.7],
          [0, 2.4, 2.6],
        ],
        moves: [
          [[0.35, 5.35], null],
          [[0.0, 5.95], null],
          [[0.75, 5.9], null],
          [[-1.5, 3.98], null],
          [[2.35, 5.0], null],
          [[2.0, 6.95], null],
          [[-0.45, -7.3], null],
          [
            [-0.55, 6.35],
            [-1.35, 6.75],
          ],
        ],
        light: [2.0, 1.7, 0.45],
      },
    },
  ),
};
