// The staging of Peerless: the floor plan with his place, and the wreck that goes with it.
import type { Layout } from '../scene/layout';
import { buildWreck } from '../scene/wreck';
import { pool, poolMat } from '../scene/wreck-kit';
import type { Staging } from './peerless-kit';
import { planPeerless } from './peerless-plan';

export function stagePeerless(base: Layout): Staging {
  const { layout, rearrange, light } = planPeerless(base);
  return {
    layout,
    wreck() {
      const wreck = buildWreck(layout, rearrange);
      const [u, v] = layout.still.clippy;
      // The light lies below the ink of the drawings (0.014 and more), so the ink stays black.
      wreck.root.add(pool(u, v, light[0], light[1], poolMat('#a9c8ff', 0.3), 0.012));
      return wreck;
    },
  };
}
