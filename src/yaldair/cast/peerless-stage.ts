// The staging of Peerless: he sits in the middle of the wood floor of the lab, and the room
// changes for him.
//
// - He is black, so the light wood lies behind him, and a pool of cool light lies on it. The two
//   leads have warm light, so the eye keeps him apart from them.
// - No loose piece stands within CLEAR of him, so the drawings on the ground stay in view.
// - The normal flight of Dragon and the walk of Camel do not cross him on the screen.
import type { FloorPoint, Layout } from '../scene/layout';
import { buildWreck } from '../scene/wreck';
import { pool, poolMat } from '../scene/wreck-kit';
import type { Staging } from './peerless-kit';

/** The radius of the bare floor around him. The drawings on the ground have the radius 1.5. */
const CLEAR = 1.65;

/** What changes in a floor plan. */
interface Plan {
  /** His place. */
  at: readonly [number, number, number];
  dead: Partial<Layout['dead']>;
  /** The walk of Camel, if it changes. */
  walk?: Layout['walk']['points'];
  flight: Layout['flight'];
  /** Loose pieces of the wreck: the usual place, and the new place. null: the piece goes. */
  moves: readonly (readonly [FloorPoint, FloorPoint | null])[];
  /** Half the width and half the depth of the light on the floor. */
  light: readonly [number, number];
}

const PLANS: Record<Layout['name'], Plan> = {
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
    // Camel turns around the broken clock and does not go up to the lab.
    walk: [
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
    // Dragon passes in front of the lab, and then high along the back windows.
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
    moves: [
      [[-2.75, -3.95], null],
      [[-1.85, -3.85], null],
      [
        [-3.6, -1.95],
        [-5.7, -1.75],
      ],
      [[0.45, -3.95], null],
    ],
    light: [2.3, 1.7],
  },
  tall: {
    at: [-0.75, -6.3, 0.1],
    dead: { actuary: [-3.0, -2.2], mechanic: [3.1, -5.5] },
    // Dragon stays in front of the lab. He turns over the plane.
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
    light: [2.0, 1.6],
  },
};

/** The floor plan with his place, and the wreck that goes with it. */
export function stagePeerless(base: Layout): Staging {
  const { at, dead, walk, flight, moves, light } = PLANS[base.name];
  const [u, v] = at;
  const layout: Layout = {
    ...base,
    still: { ...base.still, clippy: at },
    dead: { ...base.dead, ...dead },
    walk: { ...base.walk, points: walk ?? base.walk.points },
    flight,
  };
  /** A listed piece goes to its new place. A sheet of paper that is too near goes out. */
  const rearrange = (place: FloorPoint): FloorPoint | null => {
    const listed = moves.find(([from]) => from[0] === place[0] && from[1] === place[1]);
    if (listed) return listed[1];
    const du = place[0] - u;
    const dv = place[1] - v;
    const d = Math.hypot(du, dv);
    if (d >= CLEAR) return place;
    const far = (CLEAR + 0.25 * d) / d;
    return [u + du * far, v + dv * far];
  };
  return {
    layout,
    wreck() {
      const wreck = buildWreck(layout, rearrange);
      // The light lies below the ink of the drawings (0.02), so the ink stays black.
      wreck.root.add(pool(u, v, light[0], light[1], poolMat('#a9c8ff', 0.3), 0.012));
      return wreck;
    },
  };
}
