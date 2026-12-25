// Peerless alone on a floor: /?crash=peerless. The options are in peerless-mock.ts.
import type { Layout } from '../scene/layout';
import type { Demo } from '../scene/types';
import { mock } from './peerless-mock';

export function demo(layout: Layout): Demo {
  return mock(layout, false);
}
