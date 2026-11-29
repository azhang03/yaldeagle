// The three views of the site, their addresses, and the motion of the lifts between them.
// No DOM and no Three.js, so Vitest tests it.
import { easeInOutCubic } from './lib/ease';

export type ViewName = 'nick' | 'yaldaq' | 'yaldawn';

/**
 * The floors from the top down: the YALDAWN sky above Nick's room, the YALDAQ firm below it. A
 * layer of clouds lies between the sky and Nick's room, and a floor slab between Nick's room and
 * the firm.
 */
export const FLOORS: readonly ViewName[] = ['yaldawn', 'nick', 'yaldaq'];

const PATHS: Readonly<Record<ViewName, string>> = {
  nick: '/',
  yaldaq: '/yaldaq',
  yaldawn: '/yaldawn',
};

/** The view of an address: `/yaldaq` is the firm and `/yaldawn` the sky, with or without the last slash. */
export function viewFromPath(pathname: string): ViewName {
  if (pathname === '/yaldaq' || pathname === '/yaldaq/') return 'yaldaq';
  if (pathname === '/yaldawn' || pathname === '/yaldawn/') return 'yaldawn';
  return 'nick';
}

export function pathFor(view: ViewName): string {
  return PATHS[view];
}

/** The time of a move: it goes for `durationS`, then settles with a small bounce for `settleS`. */
export interface Motion {
  readonly durationS: number;
  readonly settleS: number;
  /** The height of the bounce, as a part of the screen height. */
  readonly settleAmp: number;
}

/**
 * The lift between Nick's room and the firm. The slab height is `slabFrac` of the screen height,
 * between `slabMin` and `slabMax` px.
 */
export const LIFT = {
  durationS: 1.6,
  settleS: 0.35,
  settleAmp: 0.015,
  slabFrac: 0.07,
  slabMin: 28,
  slabMax: 64,
} as const;

/**
 * The lift between Nick's room and the sky. The cloud layer is `frac` of the screen height, so for
 * a moment the screen is all cloud. Its blocky edges reach `edgeFrac` of the screen height past
 * the layer: one value for each of the two front depths, the mid one first.
 */
export const CLOUDS = {
  durationS: 2,
  settleS: 0.4,
  settleAmp: 0.015,
  frac: 1.15,
  edgeFrac: [0.1, 0.18],
} as const;

/** The long ride between the firm and the sky, past Nick's room: one ease and one settle. */
export const RIDE = { durationS: 2.25, settleS: 0.35, settleAmp: 0.015 } as const;

export function slabHeight(h: number): number {
  return Math.min(LIFT.slabMax, Math.max(LIFT.slabMin, Math.round(LIFT.slabFrac * h)));
}

export function cloudHeight(h: number): number {
  return Math.round(CLOUDS.frac * h);
}

/** How far the blocky edges of the mid and the front depth reach past the cloud layer, in px. */
export function cloudEdges(h: number): readonly [number, number] {
  return [Math.round(CLOUDS.edgeFrac[0] * h), Math.round(CLOUDS.edgeFrac[1] * h)];
}

/** The move between two views: the slab lift, the cloud lift, or the long ride. */
export function motionFor(from: ViewName, to: ViewName): Motion {
  if (from !== 'yaldawn' && to !== 'yaldawn') return LIFT;
  return from === 'nick' || to === 'nick' ? CLOUDS : RIDE;
}

/**
 * The CSS translateY (px) of each container and of the two layers between them, for a move from
 * one view to another. `depths` is the extra translateY of the mid and the front cloud depth in
 * the cloud layer.
 */
export interface ShaftFrame {
  yaldawn: number;
  clouds: number;
  nick: number;
  slab: number;
  yaldaq: number;
  depths: [number, number];
}

/**
 * All the floors and the layers between them stand in one tall shaft and move together. A move
 * slides the shaft from one view to another, so the floors between them pass the screen. u is the
 * progress: 0 at the start, 1 at the end of the move, above 1 during the settle (the time over
 * `motionFor(from, to).durationS`). h is the screen height.
 *
 * The cloud depths move faster than the layer (parallax). They lie one edge height away from
 * their place when the layer is one screen away, so at rest their edges never show.
 */
export function shaftFrame(u: number, from: ViewName, to: ViewName, h: number): ShaftFrame {
  const C = cloudHeight(h);
  const S = slabHeight(h);
  const top: Readonly<Record<ViewName, number>> = {
    yaldawn: 0,
    nick: h + C,
    yaldaq: 2 * h + C + S,
  };
  const m = motionFor(from, to);
  const p = easeInOutCubic(Math.min(1, Math.max(0, u)));
  const s = u > 1 ? Math.min(1, (u - 1) / (m.settleS / m.durationS)) : 0;
  const e = m.settleAmp * h * Math.sin(Math.PI * s);
  const dist = top[to] - top[from];
  // The bounce goes on past the end in the direction of the move.
  const at = top[from] + p * dist + Math.sign(dist) * e;
  const clouds = h - at;
  // How far the middle of the cloud layer is from the middle of the screen, and the same at rest.
  const d = clouds + (C - h) / 2;
  const rest = (h + C) / 2;
  const k = Math.min(1, Math.max(-1, d / rest));
  const [e0, e1] = cloudEdges(h);
  // "+ 0" turns -0 into 0.
  return {
    yaldawn: -at + 0,
    clouds: clouds + 0,
    nick: top.nick - at + 0,
    slab: 2 * h + C - at + 0,
    yaldaq: top.yaldaq - at + 0,
    depths: [k * e0 + 0, k * e1 + 0],
  };
}
