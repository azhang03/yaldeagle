import { describe, expect, it } from 'vitest';
import type { RouteStop } from '../data/contract';
import { makeRoute } from '../data/test-fixture';
import {
  arc,
  arcPath,
  dateWords,
  dayWords,
  headingTo,
  layLabels,
  passed,
  placeStops,
  spread,
} from './map-layout';

const stop = (id: string, on: string | null, over: Partial<RouteStop> = {}): RouteStop => ({
  id,
  title: id,
  kind: 'work',
  on,
  state: 'ahead',
  after_end: false,
  note: null,
  ...over,
});
// Noon in local time: the map uses the days of the visitor's calendar.
const noon = (y: number, m: number, d: number): number => new Date(y, m - 1, d, 12).getTime();
// The route has 100 days, so the day is the share.
const route = (stops: RouteStop[]) =>
  makeRoute({
    start: { on: '2026-01-01', title: 'Start' },
    end: { on: '2026-04-11', title: 'End' },
    stops,
  });
const shares = (stops: RouteStop[], now: number): Record<string, number> =>
  Object.fromEntries(
    placeStops(route(stops), now)
      .filter((p) => p.kind === 'stop')
      .map((p) => [p.id, Math.round(p.s * 1000) / 1000]),
  );

describe('placeStops', () => {
  it('puts a stop at its date, and a bonus stop after the end', () => {
    const places = placeStops(
      route([stop('a', '2026-01-11'), stop('late-news', '2026-06-01', { after_end: true })]),
      noon(2026, 1, 5),
    );
    expect(places.map((p) => [p.kind, p.s])).toEqual([
      ['start', 0],
      ['stop', 0.1],
      ['end', 1],
      ['bonus', 1],
    ]);
  });

  it('puts stops with no date between their neighbors, and in front of the plane', () => {
    const stops = [
      stop('a', '2026-01-11', { state: 'done' }),
      stop('b', null),
      stop('c', null),
      stop('d', '2026-02-10'),
    ];
    expect(shares(stops, noon(2026, 1, 6))).toEqual({ a: 0.1, b: 0.2, c: 0.3, d: 0.4 });
    // Day 25: the two open stops share the way from 0.25 to 0.4.
    expect(shares(stops, noon(2026, 1, 26))).toEqual({ a: 0.1, b: 0.3, c: 0.35, d: 0.4 });
    // The plane is past the next date: no room in front of it is left.
    expect(shares(stops, noon(2026, 3, 1))).toEqual({ a: 0.1, b: 0.2, c: 0.3, d: 0.4 });
  });

  it('keeps a done stop with no date behind the plane', () => {
    const s = shares([stop('a', null, { state: 'done' }), stop('b', null)], noon(2026, 2, 20));
    expect(s.a).toBeLessThan(0.5);
    expect(s.b).toBeGreaterThan(0.5);
  });
});

describe('headingTo', () => {
  it('names a late stop first, then the next one, then the landing', () => {
    const now = noon(2026, 1, 5);
    const title = (stops: RouteStop[]) => headingTo(placeStops(route(stops), now))?.title;
    const next = stop('n', '2026-02-01', { state: 'next' });
    expect(title([stop('l', '2026-01-03', { state: 'late' }), next])).toBe('l');
    expect(title([stop('x', '2026-01-03', { state: 'done' }), next])).toBe('n');
    expect(title([stop('x', '2026-01-03', { state: 'done' })])).toBe('End');
  });
});

describe('passed', () => {
  it('counts the places behind the plane, and all of them after the landing', () => {
    const places = placeStops(
      route([
        stop('a', '2026-01-11'),
        stop('b', '2026-03-01'),
        stop('z', null, { after_end: true }),
      ]),
      noon(2026, 1, 5),
    );
    expect(passed(places, 0)).toBe(1);
    expect(passed(places, 0.2)).toBe(2);
    expect(passed(places, 1)).toBe(4);
  });
});

describe('spread', () => {
  it('leaves points that are far apart where they are', () => {
    expect(spread([10, 60, 120], 0, 200, 40)).toEqual([10, 60, 120]);
  });
  it('centers a crowd on its points and stays in the bounds', () => {
    expect(spread([100, 100], 0, 200, 40)).toEqual([80, 120]);
    expect(spread([195, 198, 200], 0, 200, 40)).toEqual([120, 160, 200]);
  });
});

describe('layLabels', () => {
  const size = { min: 132, max: 190, gap: 8 };
  // The takeoff, 10 stops of which 7 lie in the last third, the landing, and the bonus stop.
  const xs = [0, 8, 35, 52, 68, 69, 74, 75, 81, 87, 93, 100, 108].map((p) => 40 + p * 9.8);

  it('never lets two labels of a row overlap, in the order of the points', () => {
    for (const width of [1010, 1160, 1300]) {
      const labels = layLabels(xs, width, size);
      if (!labels) throw new Error(`No labels at ${width}.`);
      for (const over of [true, false]) {
        const row = labels.at.filter((l) => l.over === over);
        row.forEach((l, i) => {
          expect(l.left).toBeGreaterThanOrEqual(-0.001);
          expect(l.left + labels.width).toBeLessThanOrEqual(width + 0.001);
          const next = row[i + 1];
          if (next)
            expect(next.left - l.left).toBeGreaterThanOrEqual(labels.width + size.gap - 0.001);
        });
      }
    }
  });
  it('says when the labels do not fit', () => {
    expect(layLabels(xs, 900, size)).toBeNull();
    expect(layLabels([], 900, size)?.at).toEqual([]);
  });
});

describe('arcPath', () => {
  it('ends on the route at any share', () => {
    const path = arcPath(
      0.3,
      (s) => s * 100,
      (h) => 50 - h * 40,
    );
    expect(path.split(' ').at(-1)).toBe((50 - arc(0.3) * 40).toFixed(2));
    // The control point is where the tangents of both ends meet.
    expect(path).toBe('M0.00 50.00Q15.00 26.00 30.00 16.40');
  });
});

describe('the words', () => {
  it('counts the days down to the landing and past it', () => {
    const p = { time: 0.5, work: null, days: 94 };
    expect(dayWords({ ...p, day: 66, left: 28 })).toEqual({
      day: 'Day 66 of 94',
      left: '28 days to landing',
    });
    expect(dayWords({ ...p, day: 93, left: 1 }).left).toBe('1 day to landing');
    expect(dayWords({ ...p, day: 94, left: 0 }).left).toBe('Landing day');
    expect(dayWords({ ...p, day: 97, left: 0 })).toEqual({
      day: 'Day 94 of 94',
      left: 'The landing date has passed',
    });
  });
  it('shows the year only when it is another year', () => {
    expect(dateWords('2026-12-23', '2026-10-20')).toBe('Dec 23');
    expect(dateWords('2027-01-16', '2026-10-20')).toBe('Jan 16, 2027');
  });
});
