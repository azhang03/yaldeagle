// The placement of the home view on the screen. Plain numbers, so Vitest tests it in Node.
// The stage projects the points that the home view must show; this file finds where their box
// goes in the free part of the screen, and whether it fits there.

/** A part of the screen, in px from its top left corner. */
export interface Area {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The room (px) that a point needs beside it, above it, and below it. */
export interface Room {
  side: number;
  up: number;
  down: number;
}

/**
 * The points of a shot: px from the middle of the screen (y down), before the view shift.
 * `room[i]` is the index of point i's room in the list that placeShot gets.
 */
export interface Shot {
  xs: Float64Array;
  ys: Float64Array;
  room: Uint8Array;
  n: number;
}

/** The box of a shot with the room of each point, in px from the middle of the screen. */
export interface ShotBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function shotBox(shot: Shot, rooms: readonly Room[], out: ShotBox): ShotBox {
  out.x0 = out.y0 = Infinity;
  out.x1 = out.y1 = -Infinity;
  for (let i = 0; i < shot.n; i++) {
    const r = rooms[shot.room[i]!]!;
    const x = shot.xs[i]!;
    const y = shot.ys[i]!;
    out.x0 = Math.min(out.x0, x - r.side);
    out.x1 = Math.max(out.x1, x + r.side);
    out.y0 = Math.min(out.y0, y - r.up);
    out.y1 = Math.max(out.y1, y + r.down);
  }
  return out;
}

const box: ShotBox = { x0: 0, y0: 0, x1: 0, y1: 0 };

/**
 * Places the box of a shot in the middle of the areas (the middle of their outer box), moved
 * `nudge` px to the right. Writes into `out` the move (px) that the picture needs, and returns
 * true when each point, with its room, lies inside one of the areas there. Areas that leave out
 * a corner (the screen less a card) let the narrow top of the scene stand beside the card.
 */
export function placeShot(
  shot: Shot,
  rooms: readonly Room[],
  areas: readonly Area[],
  nudge: number,
  out: { x: number; y: number },
): boolean {
  if (!shot.n || !areas.length) return false;
  let ax0 = Infinity;
  let ay0 = Infinity;
  let ax1 = -Infinity;
  let ay1 = -Infinity;
  for (const a of areas) {
    ax0 = Math.min(ax0, a.x0);
    ay0 = Math.min(ay0, a.y0);
    ax1 = Math.max(ax1, a.x1);
    ay1 = Math.max(ay1, a.y1);
  }
  shotBox(shot, rooms, box);
  out.x = (ax0 + ax1) / 2 + nudge - (box.x0 + box.x1) / 2;
  out.y = (ay0 + ay1) / 2 - (box.y0 + box.y1) / 2;
  if (box.x1 - box.x0 > ax1 - ax0 || box.y1 - box.y0 > ay1 - ay0) return false;
  for (let i = 0; i < shot.n; i++) {
    const r = rooms[shot.room[i]!]!;
    const x = shot.xs[i]! + out.x;
    const y = shot.ys[i]! + out.y;
    let inside = false;
    for (const a of areas) {
      if (x - r.side >= a.x0 && x + r.side <= a.x1 && y - r.up >= a.y0 && y + r.down <= a.y1) {
        inside = true;
        break;
      }
    }
    if (!inside) return false;
  }
  return true;
}

/**
 * The smallest value in [lo, hi] for which `fits` is true, by halving. `fits` must be false
 * below some value and true above it. Returns Infinity when even `hi` does not fit.
 */
export function smallestFit(lo: number, hi: number, fits: (v: number) => boolean): number {
  if (!fits(hi)) return Infinity;
  for (let k = 0; k < 20; k++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}
