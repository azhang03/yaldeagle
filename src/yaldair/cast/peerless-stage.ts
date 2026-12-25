// Stand-in for the staging: where Peerless sits, and how the room changes for him. The modeler of
// the staging replaces this file.
import type { Layout } from '../scene/layout';
import { buildWreck } from '../scene/wreck';
import type { Staging, Versions } from './peerless-kit';

export const STAGINGS: Versions<(layout: Layout) => Staging> = {
  asis: (layout) => ({
    layout,
    wreck: () => buildWreck(layout),
    note: 'The room as it is. He sits where Bobber sat.',
  }),
};
