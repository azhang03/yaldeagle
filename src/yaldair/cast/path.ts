// Closed smooth curves with positions by distance, for the walk of Didicamel and the flight of
// Dididragon. A point has two or more numbers. No Three.js, so Vitest can test it.

/** A closed curve. s is the distance along it. Each s is allowed: the curve wraps. */
export interface ClosedPath {
  readonly length: number;
  /** Writes the point at distance s into `out`. */
  at(s: number, out: number[]): number[];
  /** Writes the unit direction of travel at distance s into `out`. */
  dir(s: number, out: number[]): number[];
  /** The distance (0 to length) of the point of the curve that is nearest to p. */
  nearest(p: readonly number[]): number;
}

const wrap = (x: number, n: number): number => ((x % n) + n) % n;

function gap(a: readonly number[], b: readonly number[]): number {
  let sum = 0;
  for (let k = 0; k < a.length; k++) sum += ((a[k] ?? 0) - (b[k] ?? 0)) ** 2;
  return Math.sqrt(sum);
}

/** Puts `count` points at even distances along a closed line of points. */
function spread(line: readonly (readonly number[])[], count: number): number[][] {
  const n = line.length;
  const far = [0];
  for (let i = 0; i < n; i++) {
    far.push((far[i] ?? 0) + gap(line[i] ?? [], line[(i + 1) % n] ?? []));
  }
  const total = far[n] ?? 0;
  const out: number[][] = [];
  let i = 0;
  for (let j = 0; j < count; j++) {
    const s = (j / count) * total;
    while (i < n - 1 && (far[i + 1] ?? 0) < s) i++;
    const a = line[i] ?? [];
    const b = line[(i + 1) % n] ?? [];
    const f = (s - (far[i] ?? 0)) / ((far[i + 1] ?? 0) - (far[i] ?? 0) || 1);
    out.push(a.map((x, k) => x + ((b[k] ?? x) - x) * f));
  }
  return out;
}

/** A centripetal Catmull-Rom point between p1 and p2. It makes no loops and no cusps. */
function catmullRom(p: readonly (readonly number[])[], f: number): number[] {
  const [p0 = [], p1 = [], p2 = [], p3 = []] = p;
  const t1 = Math.sqrt(gap(p0, p1)) || 1e-4;
  const t2 = t1 + (Math.sqrt(gap(p1, p2)) || 1e-4);
  const t3 = t2 + (Math.sqrt(gap(p2, p3)) || 1e-4);
  const t = t1 + (t2 - t1) * f;
  return p1.map((x1, k) => {
    const x0 = p0[k] ?? x1;
    const x2 = p2[k] ?? x1;
    const x3 = p3[k] ?? x1;
    const a1 = (x0 * (t1 - t) + x1 * t) / t1;
    const a2 = (x1 * (t2 - t) + x2 * (t - t1)) / (t2 - t1);
    const a3 = (x2 * (t3 - t) + x3 * (t - t2)) / (t3 - t2);
    const b1 = (a1 * (t2 - t) + a2 * t) / t2;
    const b2 = (a2 * (t3 - t) + a3 * (t - t1)) / (t3 - t1);
    return (b1 * (t2 - t) + b2 * (t - t1)) / (t2 - t1);
  });
}

/**
 * A closed curve through the points. `soften` rounds it over about that distance, so the turn
 * rate has no steps. The curve then passes near the points, not through them.
 */
export function closedPath(
  points: readonly (readonly number[])[],
  { soften = 0, step = 0.05 }: { soften?: number; step?: number } = {},
): ClosedPath {
  const n = points.length;
  const PER = 24;
  let line: number[][] = [];
  for (let i = 0; i < n; i++) {
    const four = [-1, 0, 1, 2].map((d) => points[wrap(i + d, n)] ?? []);
    for (let j = 0; j < PER; j++) line.push(catmullRom(four, j / PER));
  }
  const lengthOf = (l: readonly number[][]): number =>
    l.reduce((sum, p, i) => sum + gap(p, l[(i + 1) % l.length] ?? []), 0);
  const count = Math.max(8, Math.ceil(lengthOf(line) / step));
  line = spread(line, count);
  if (soften > 0) {
    // Three passes of a moving average come close to a bell curve.
    const r = Math.max(1, Math.round(soften / step / 2));
    for (let pass = 0; pass < 3; pass++) {
      const from = line;
      line = from.map((p, i) =>
        p.map((_, k) => {
          let sum = 0;
          for (let d = -r; d <= r; d++) sum += from[wrap(i + d, count)]?.[k] ?? 0;
          return sum / (2 * r + 1);
        }),
      );
    }
  }
  const even = spread(line, count);
  const length = lengthOf(even);
  const unit = length / count;
  const dirs = even.map((_, i) => {
    const a = even[wrap(i - 1, count)] ?? [];
    const b = even[wrap(i + 1, count)] ?? [];
    const d = gap(a, b) || 1;
    return b.map((x, k) => (x - (a[k] ?? 0)) / d);
  });
  function mix(from: readonly number[][], s: number, out: number[]): number[] {
    const x = wrap(s, length) / unit;
    const i = Math.floor(x) % count;
    const a = from[i] ?? [];
    const b = from[(i + 1) % count] ?? [];
    const f = x - Math.floor(x);
    for (let k = 0; k < a.length; k++) out[k] = (a[k] ?? 0) * (1 - f) + (b[k] ?? 0) * f;
    return out;
  }
  return {
    length,
    at: (s, out) => mix(even, s, out),
    dir(s, out) {
      mix(dirs, s, out);
      let d = 0;
      for (const x of out) d += x * x;
      d = Math.sqrt(d) || 1;
      for (let k = 0; k < out.length; k++) out[k] = (out[k] ?? 0) / d;
      return out;
    },
    nearest(p) {
      let best = 0;
      let least = Infinity;
      for (let i = 0; i < count; i++) {
        const a = even[i] ?? [];
        const b = even[(i + 1) % count] ?? [];
        let dot = 0;
        let len = 0;
        for (let k = 0; k < a.length; k++) {
          const e = (b[k] ?? 0) - (a[k] ?? 0);
          dot += ((p[k] ?? 0) - (a[k] ?? 0)) * e;
          len += e * e;
        }
        const f = Math.min(1, Math.max(0, dot / (len || 1)));
        let d = 0;
        for (let k = 0; k < a.length; k++) {
          d += ((a[k] ?? 0) * (1 - f) + (b[k] ?? 0) * f - (p[k] ?? 0)) ** 2;
        }
        if (d < least) {
          least = d;
          best = (i + f) * unit;
        }
      }
      return best % length;
    },
  };
}
