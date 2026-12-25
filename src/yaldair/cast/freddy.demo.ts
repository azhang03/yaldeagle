// The gallery page of Freddy (dev server only).
import type { Layout } from '../scene/layout';
import type { Demo } from '../scene/types';
import { buildFreddy } from './freddy';
import { leadDemo } from './michael.demo';

export const demo = (layout: Layout): Demo => leadDemo('F', buildFreddy(), layout.still.freddy);
