// The layout of the flight map: where each stop sits on the route, and where its label goes, so
// that no two labels overlap. Pure math and words. No DOM.
import type { RouteFile, RouteStop, StopState } from '../data/contract';
import { progress, type Progress } from '../data/model';

const DAY_MS = 864e5;

/** One place on the map: the takeoff, a stop, the landing, or a stop after the landing. */
export interface Place {
  readonly id: string;
  readonly kind: 'start' | 'stop' | 'end' | 'bonus';
  readonly title: string;
  readonly note: string | null;
  /** The date, or null for `Date open`. */
  readonly on: string | null;
  /** null for the takeoff and the landing. */
  readonly state: StopState | null;
  /** The share of the route, 0 to 1. A bonus stop has 1: it sits past the runway. */
  readonly s: number;
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/**
 * All places in the order of the route. A stop with a date sits at its date. A stop with no date
 * sits between its neighbors. When it is not done, it also stays in front of the plane, if its
 * neighbors leave room there.
 */
export function placeStops(route: RouteFile, nowMs: number): Place[] {
  const a = Date.parse(route.start.on);
  const days = Math.max(1, Math.round((Date.parse(route.end.on) - a) / DAY_MS));
  const share = (on: string): number => clamp01((Date.parse(on) - a) / DAY_MS / days);
  const today = progress(route, nowMs).time;

  const stops = route.stops.filter((s) => !s.after_end);
  const at: number[] = [];
  let i = 0;
  while (i < stops.length) {
    const on = stops[i]?.on;
    if (on) {
      at.push(share(on));
      i++;
      continue;
    }
    // A run of stops with no date shares the space up to the next date.
    let j = i;
    while (j < stops.length && !stops[j]?.on) j++;
    const before = Math.max(0, ...at);
    const next = stops[j]?.on;
    const hi = Math.max(before, next ? share(next) : 1);
    const run = stops.slice(i, j);
    const done = run.filter((s) => s.state === 'done').length;
    const mid = Math.min(hi, Math.max(before, today));
    const fill = (n: number, lo: number, top: number): void => {
      for (let k = 1; k <= n; k++) at.push(lo + ((top - lo) * k) / (n + 1));
    };
    if (mid < hi && run.slice(0, done).every((s) => s.state === 'done')) {
      fill(done, before, mid);
      fill(run.length - done, mid, hi);
    } else fill(run.length, before, hi);
    i = j;
  }

  const placed = stops.map((s, k): Place => ({ ...pick(s), kind: 'stop', s: at[k] ?? 0 }));
  placed.sort((x, y) => x.s - y.s);
  return [
    { id: '', kind: 'start', ...route.start, note: null, state: null, s: 0 },
    ...placed,
    { id: '', kind: 'end', ...route.end, note: null, state: null, s: 1 },
    ...route.stops
      .filter((s) => s.after_end)
      .map((s): Place => ({ ...pick(s), kind: 'bonus', s: 1 })),
  ];
}
const pick = (s: RouteStop): Pick<Place, 'id' | 'title' | 'note' | 'on' | 'state'> => ({
  id: s.id,
  title: s.title,
  note: s.note,
  on: s.on,
  state: s.state,
});

/** The place that the flight goes to: a late stop first, then the next one, then the landing. */
export function headingTo(places: readonly Place[]): Place | null {
  const find = (state: StopState): Place | undefined =>
    places.find((p) => p.kind === 'stop' && p.state === state);
  return (
    find('late') ?? find('next') ?? find('ahead') ?? places.find((p) => p.kind === 'end') ?? null
  );
}

/** How many places the plane has passed: the plane row of the list comes after them. */
export function passed(places: readonly Place[], today: number): number {
  const n = places.filter((p) => p.kind !== 'bonus' && p.kind !== 'end' && p.s <= today).length;
  return today >= 1 ? places.filter((p) => p.kind !== 'bonus').length : n;
}

/**
 * Moves points as little as possible so that neighbors are at least `gap` apart and all stay in
 * lo to hi. `xs` is in rising order, and the result keeps this order.
 */
export function spread(xs: readonly number[], lo: number, hi: number, gap: number): number[] {
  // Less i * gap, the rule "at least gap apart" becomes "never falls": pool the blocks that fall.
  const blocks: { sum: number; n: number }[] = [];
  xs.forEach((x, i) => {
    let b = { sum: x - i * gap, n: 1 };
    for (let p = blocks.at(-1); p && p.sum / p.n > b.sum / b.n; p = blocks.at(-1)) {
      blocks.pop();
      b = { sum: b.sum + p.sum, n: b.n + p.n };
    }
    blocks.push(b);
  });
  const top = hi - (xs.length - 1) * gap;
  const flat = blocks.flatMap((b) => Array<number>(b.n).fill(b.sum / b.n));
  return flat.map((d, i) => Math.max(lo, Math.min(top, d)) + i * gap);
}

export interface Labels {
  /** The width of each label. */
  readonly width: number;
  /** One entry for each point: the row over or under the route, and the left edge. */
  readonly at: readonly { readonly over: boolean; readonly left: number }[];
}

/**
 * Puts one label for each point in two rows, over and under the route, by turns. No two labels
 * overlap, and the lines to their points do not cross. null: the labels do not fit in `width`.
 */
export function layLabels(
  xs: readonly number[],
  width: number,
  size: { min: number; max: number; gap: number },
): Labels | null {
  const perRow = Math.ceil(xs.length / 2);
  if (perRow === 0) return { width: size.max, at: [] };
  const w = Math.min(size.max, Math.floor((width - (perRow - 1) * size.gap) / perRow));
  if (w < size.min) return null;
  const row = (odd: number): number[] =>
    spread(
      xs.filter((_, i) => i % 2 === odd),
      w / 2,
      width - w / 2,
      w + size.gap,
    );
  const rows = [row(0), row(1)] as const;
  return {
    width: w,
    at: xs.map((_, i) => {
      const over = i % 2 === 0;
      const center = rows[over ? 0 : 1][i >> 1] ?? 0;
      return { over, left: center - w / 2 };
    }),
  };
}

/** The height of the route at a share s of its way: 0 at both ends, 1 in the middle. */
export const arc = (s: number): number => 4 * s * (1 - s);

/**
 * The SVG path of the route from 0 to s. x and y give the place of a share and of a height. The
 * route is a parabola, so one quadratic curve draws it exactly.
 */
export function arcPath(s: number, x: (s: number) => number, y: (h: number) => number): string {
  const f = (n: number): string => n.toFixed(2);
  return `M${f(x(0))} ${f(y(0))}Q${f(x(s / 2))} ${f(y(2 * s))} ${f(x(s))} ${f(y(arc(s)))}`;
}

/** The two facts at the top of the map: `Day 66 of 94` and `28 days to landing`. */
export function dayWords(p: Progress): { day: string; left: string } {
  const left = `${p.left} ${p.left === 1 ? 'day' : 'days'} to landing`;
  return {
    day: `Day ${Math.min(p.day, p.days)} of ${p.days}`,
    left: p.day > p.days ? 'The landing date has passed' : p.left === 0 ? 'Landing day' : left,
  };
}

/** `Dec 23`, or `Jan 16, 2027` when the year is not the year of `ref`. The day is a UTC date. */
export const dateWords = (on: string, ref: string): string =>
  new Date(Date.parse(on)).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    ...(on.slice(0, 4) === ref.slice(0, 4) ? {} : { year: 'numeric' }),
  });

const JOKES = [
  'Thank you for flying YaldAir',
  'Cruising altitude: the floor',
  'Please ignore the wall',
  'Local weather: indoors',
  'Every seat is now a window seat',
  'Your bags are ahead of you',
  'The captain has turned off the engine',
] as const;
/** One joke for each day. It says nothing about the progress, so it never argues with it. */
export const joke = (day: number): string => JOKES[day % JOKES.length] ?? JOKES[0];
