// SVG charts for the record: lines with a legend, bars with a line, the parts of a sum, and a
// histogram of given bins. DOM only, no canvas, no library.
//
// Each chart draws at the pixel width of its box (a ResizeObserver draws it again when the box
// changes), so the text never scales. A pointer, a tap, or the arrow keys show a readout with the
// value as the caller formats it from the feed. The x axis of the lines and the bars is the list
// of session dates, one step for each session, so a weekend leaves no gap.
//
// The pure parts (armColor, niceTicks, dateTicks, shortDate, tickText) touch no DOM.
import { DASH, fmtSession } from '../data/format';
import { h, svg, clear, type Child } from './dom';

// ------------------------------------------------------------------ colours

/**
 * The colour of each arm, the same in every chart and legend of the record. The colours follow the
 * robes of the cast in the scene. An arm that is not here gets a colour from a hash of its name.
 */
export const ARM_COLORS: Readonly<Record<string, string>> = {
  R: '#7a4a9a',
  R20: '#c8643c',
  'A-nosearch': '#5c6b86',
  'A-headline': '#3d7fc8',
  'A-opus': '#4f8a3a',
  'A-critic': '#c0902a',
  'R-late': '#2f8f8a',
};

/** The colour of an arm. An unknown arm gets a steady colour from a hash of its name. */
export function armColor(arm: string): string {
  if (Object.hasOwn(ARM_COLORS, arm)) return ARM_COLORS[arm] ?? '#888';
  let hash = 2166136261;
  for (let i = 0; i < arm.length; i++) {
    hash ^= arm.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hue = (hash >>> 0) % 360;
  return `hsl(${hue} 45% 42%)`;
}

/** The quiet colours of a positive and a negative value (a fact, not a verdict). */
export const POS_COLOR = '#3f7d4f';
export const NEG_COLOR = '#b4452f';

// ------------------------------------------------------------------ axes (pure)

const MINUS = '\u2212';

/** A step of 1, 2, 2.5, or 5 times a power of ten, near span / count. */
export function niceStep(span: number, count: number): number {
  const raw = span / Math.max(1, count);
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = raw / pow;
  const m = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return m * pow;
}

/**
 * The domain and the ticks of a value axis. The domain holds lo and hi and grows to whole steps.
 * With `integer`, the step is at least 1 (for counts).
 */
export function niceTicks(
  lo: number,
  hi: number,
  count = 5,
  integer = false,
): { lo: number; hi: number; step: number; ticks: number[] } {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    lo = 0;
    hi = 1;
  }
  if (lo > hi) [lo, hi] = [hi, lo];
  if (lo === hi) {
    const pad = lo === 0 ? 1 : Math.abs(lo) * 0.1;
    lo -= pad;
    hi += pad;
  }
  let step = niceStep(hi - lo, count);
  if (integer) step = Math.max(1, Math.round(step));
  const a = Math.floor(lo / step + 1e-9) * step;
  const b = Math.ceil(hi / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let v = a; v <= b + step * 1e-6; v += step) ticks.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return { lo: a, hi: b, step, ticks };
}

/** The short text of an axis tick, with the digits that the step needs and a true minus sign. */
export function tickText(v: number, step: number, prefix = ''): string {
  const digits = Math.max(0, Math.min(4, -Math.floor(Math.log10(step) + 1e-9)));
  const text = Math.abs(v).toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  if (Number(text.replace(/,/g, '')) === 0) return `${prefix}0`;
  return `${v < 0 ? MINUS : ''}${prefix}${text}`;
}

/**
 * The indexes of the session labels on an x axis of n sessions, at most `max` of them. The first
 * and the last are always in; the steps between them are even.
 */
export function dateTicks(n: number, max: number): number[] {
  if (n <= 0) return [];
  if (n === 1) return [0];
  const m = Math.max(2, Math.floor(max));
  const step = Math.max(1, Math.ceil((n - 1) / (m - 1)));
  const out: number[] = [];
  for (let i = 0; i < n - 1; i += step) out.push(i);
  // Keep the last label clear of the one before it: a gap of less than 3/4 of a step merges.
  if (out.length > 1 && n - 1 - (out[out.length - 1] ?? 0) < step * 0.75) out.pop();
  out.push(n - 1);
  return out;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "13 Nov" for a session date. With `year`, "13 Nov 2026". */
export function shortDate(session: string, year = false): string {
  const [y, m, d] = session.split('-');
  const text = `${Number(d)} ${MONTHS[Number(m) - 1] ?? '?'}`;
  return year ? `${text} ${y}` : text;
}

// ------------------------------------------------------------------ the plot box

interface Drawn {
  /** The x pixel of each hover index. */
  xs: number[];
}

interface PlotSpec {
  label: string;
  height: (width: number) => number;
  /** Draws the chart into svg at width, and gives the x of each index for the pointer. */
  draw(root: SVGSVGElement, width: number, height: number): Drawn;
  /** The marks of a hovered index (a guide, dots), drawn in the hover layer. */
  marks?(layer: SVGGElement, i: number, height: number): void;
  /** The readout of an index. Null shows none. */
  readout(i: number): Node | null;
}

interface Plot {
  el: HTMLElement;
  redraw(): void;
}

/**
 * The shared box of a chart: it sizes the SVG to its box, draws again on a resize, and handles
 * the pointer, a tap, and the arrow keys for the readout.
 */
function createPlot(spec: PlotSpec, extra: Child[] = []): Plot {
  const root = svg('svg', { class: 'yd-chart-svg', role: 'img', 'aria-label': spec.label });
  const hover = svg('g', { class: 'yd-hover' });
  const readout = h('div', { class: 'yd-readout', attrs: { 'aria-live': 'polite' } });
  readout.hidden = true;
  const plot = h(
    'div',
    {
      class: 'yd-chart-plot',
      attrs: { tabindex: '0', 'aria-label': `${spec.label}. Arrow keys show each value.` },
    },
    root,
    readout,
  );
  const el = h('figure', 'yd-chart', plot, ...extra);

  let width = 0;
  let drawn: Drawn = { xs: [] };
  let index: number | null = null;
  let pinned = false;

  const show = (i: number | null, force = false): void => {
    if (i === index && !force) return;
    index = i;
    clear(hover);
    clear(readout);
    if (i === null || i < 0 || i >= drawn.xs.length) {
      readout.hidden = true;
      index = null;
      return;
    }
    const content = spec.readout(i);
    if (!content) {
      readout.hidden = true;
      return;
    }
    spec.marks?.(hover, i, Number(root.getAttribute('height')));
    readout.appendChild(content);
    readout.hidden = false;
    const x = drawn.xs[i] ?? 0;
    const right = x > width / 2;
    readout.style.left = `${Math.round(x)}px`;
    readout.classList.toggle('yd-left', right);
  };

  const draw = (): void => {
    const w = Math.floor(plot.clientWidth);
    if (w <= 0) return;
    width = w;
    const height = spec.height(w);
    clear(root);
    root.setAttribute('width', String(w));
    root.setAttribute('height', String(height));
    root.setAttribute('viewBox', `0 0 ${w} ${height}`);
    drawn = spec.draw(root, w, height);
    root.appendChild(hover);
    left = null;
    show(index, true);
  };

  // The left edge of the plot on the screen, read once and kept until a scroll or a draw.
  let left: number | null = null;
  const forget = (): void => {
    left = null;
  };
  const nearest = (clientX: number): number | null => {
    if (!drawn.xs.length) return null;
    left ??= root.getBoundingClientRect().left;
    const x = clientX - left;
    let best = 0;
    let bestD = Infinity;
    for (const [i, xi] of drawn.xs.entries()) {
      const d = Math.abs(xi - x);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  };

  const outside = (ev: PointerEvent): void => {
    if (!plot.contains(ev.target as Node)) {
      pinned = false;
      show(null);
      document.removeEventListener('pointerdown', outside, true);
    }
  };

  root.addEventListener('pointermove', (ev) => {
    if (ev.pointerType === 'mouse' || pinned) show(nearest(ev.clientX));
  });
  root.addEventListener('pointerdown', (ev) => {
    forget();
    show(nearest(ev.clientX));
    if (ev.pointerType !== 'mouse') {
      pinned = true;
      document.addEventListener('pointerdown', outside, true);
    }
  });
  root.addEventListener('pointerenter', () => {
    forget();
    document.addEventListener('scroll', forget, { capture: true, passive: true });
  });
  root.addEventListener('pointerleave', (ev) => {
    document.removeEventListener('scroll', forget, true);
    if (ev.pointerType === 'mouse' && !pinned) show(null);
  });
  plot.addEventListener('keydown', (ev) => {
    const n = drawn.xs.length;
    if (!n) return;
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
      ev.preventDefault();
      const d = ev.key === 'ArrowRight' ? 1 : -1;
      show(index === null ? (d > 0 ? 0 : n - 1) : Math.max(0, Math.min(n - 1, index + d)));
    } else if (ev.key === 'Home' || ev.key === 'End') {
      ev.preventDefault();
      show(ev.key === 'Home' ? 0 : n - 1);
    } else if (ev.key === 'Escape' && index !== null) {
      ev.stopPropagation();
      show(null);
    }
  });
  plot.addEventListener('blur', () => {
    if (!pinned) show(null);
  });

  if (typeof ResizeObserver === 'function') {
    // The redraw waits for the next frame (one at most), so the observer never changes layout
    // inside its own callback. The observer stops when the chart leaves the document.
    let last = -1;
    let pending = 0;
    // A chart is built before it goes into the page: it stops only after it was in it.
    let attached = false;
    const ro = new ResizeObserver(() => {
      if (!plot.isConnected) {
        if (attached) {
          ro.disconnect();
          cancelAnimationFrame(pending);
        }
        return;
      }
      attached = true;
      if (pending) return;
      pending = requestAnimationFrame(() => {
        pending = 0;
        if (!plot.isConnected) return;
        const w = Math.floor(plot.clientWidth);
        if (w === last) return;
        last = w;
        draw();
      });
    });
    ro.observe(plot);
  }
  return { el, redraw: draw };
}

/** The value axis: grid lines and labels at the ticks, and the zero (base) line. */
function drawValueAxis(
  root: SVGSVGElement,
  box: Box,
  axis: { lo: number; hi: number; step: number; ticks: number[] },
  y: (v: number) => number,
  opts: { prefix?: string; base?: number; baseLabel?: string },
): void {
  const g = svg('g', { class: 'yd-axis' });
  for (const t of axis.ticks) {
    const yy = Math.round(y(t)) + 0.5;
    g.appendChild(svg('line', { class: 'yd-grid', x1: box.l, x2: box.r, y1: yy, y2: yy }));
    g.appendChild(
      svg(
        'text',
        { x: box.l - 6, y: yy + 3.5, 'text-anchor': 'end' },
        tickText(t, axis.step, opts.prefix),
      ),
    );
  }
  const base = opts.base ?? 0;
  if (base >= axis.lo && base <= axis.hi) {
    const yy = Math.round(y(base)) + 0.5;
    g.appendChild(svg('line', { class: 'yd-zero', x1: box.l, x2: box.r, y1: yy, y2: yy }));
    if (opts.baseLabel) {
      g.appendChild(
        svg(
          'text',
          { class: 'yd-zero-label', x: box.l + 4, y: yy - 4, 'text-anchor': 'start' },
          opts.baseLabel,
        ),
      );
    }
  }
  root.appendChild(g);
}

/** The session labels under the x axis. */
function drawDateAxis(
  root: SVGSVGElement,
  box: Box,
  sessions: readonly string[],
  x: (i: number) => number,
): void {
  const g = svg('g', { class: 'yd-axis yd-xaxis' });
  const max = Math.max(2, Math.floor((box.r - box.l) / 64) + 1);
  const ticks = dateTicks(sessions.length, max);
  const years = new Set(sessions.map((s) => s.slice(0, 4))).size > 1;
  let lastYear = '';
  for (const [k, i] of ticks.entries()) {
    const s = sessions[i];
    if (!s) continue;
    const year = s.slice(0, 4);
    const label = shortDate(s, years && year !== lastYear);
    lastYear = year;
    const anchor =
      ticks.length > 1 && k === 0
        ? 'start'
        : k === ticks.length - 1 && ticks.length > 1
          ? 'end'
          : 'middle';
    const xx = x(i);
    g.appendChild(svg('line', { class: 'yd-tick', x1: xx, x2: xx, y1: box.b, y2: box.b + 4 }));
    g.appendChild(
      svg(
        'text',
        {
          x: anchor === 'start' ? Math.max(xx - 4, 2) : anchor === 'end' ? xx + 4 : xx,
          y: box.b + 16,
          'text-anchor': anchor,
        },
        label,
      ),
    );
  }
  g.appendChild(
    svg('line', { class: 'yd-baseaxis', x1: box.l, x2: box.r, y1: box.b + 0.5, y2: box.b + 0.5 }),
  );
  root.appendChild(g);
}

interface Box {
  l: number;
  r: number;
  t: number;
  b: number;
}

/** The left margin that the widest tick label needs. */
function leftMargin(axis: { ticks: number[]; step: number }, prefix = ''): number {
  const widest = Math.max(...axis.ticks.map((t) => tickText(t, axis.step, prefix).length));
  return Math.max(30, Math.round(widest * 7.2 + 12));
}

const chartHeight = (w: number): number => (w < 480 ? 200 : 240);

/** The readout's head: the full date of the session. */
function readoutHead(session: string): HTMLElement {
  return h(
    'div',
    'yd-readout-head',
    fmtSession(session),
    h('span', 'yd-muted', ` ${session.slice(0, 4)}`),
  );
}

function swatch(color: string, kind: 'line' | 'bar' = 'line'): HTMLElement {
  const s = h('span', `yd-swatch yd-swatch-${kind}`);
  s.style.background = color;
  return s;
}

// ------------------------------------------------------------------ lines

/** One line of a line chart. `values` has one entry for each session; null leaves a gap. */
export interface LineSeries {
  /** The key that keeps the line's legend state across updates (the arm name). */
  key: string;
  label: string;
  color: string;
  values: readonly (number | null)[];
  /** More text for the readout row of this line at session i (for example the hedged number). */
  extra?(i: number): string | null;
}

export interface LineChartData {
  sessions: readonly string[];
  /** The lines, in the feed's order. The legend and the readout keep this order. */
  series: readonly LineSeries[];
  /** The text of a value in the readout, as the feed gives it (for example fmtBp). */
  fmt(v: number): string;
  /** The short unit over the value axis: "bp" or "$". */
  unit: string;
  /** A prefix of the tick labels ("$"). */
  tickPrefix?: string;
  /** The value of the base line. Default 0. */
  base?: number;
  baseLabel?: string;
  /** The words of a line with no value in this view (the legend shows it greyed). */
  emptyNote?: string;
}

export interface LineChart {
  el: HTMLElement;
  /** Draws new data. The legend keeps which keys the visitor hid. */
  set(data: LineChartData): void;
}

/**
 * A chart of lines by session, with a legend that hides or shows each line and a readout of each
 * line's value at the session under the pointer.
 */
export function lineChart(label: string, first: LineChartData): LineChart {
  let data = first;
  const hidden = new Set<string>();
  const legend = h('div', { class: 'yd-legend', attrs: { role: 'group', 'aria-label': 'Lines' } });
  const unit = h('div', 'yd-chart-unit');

  let xOf: (i: number) => number = () => 0;
  let yOf: (v: number) => number = () => 0;

  const visible = (): LineSeries[] =>
    data.series.filter((s) => !hidden.has(s.key) && s.values.some((v) => v !== null));

  const plot = createPlot(
    {
      label,
      height: chartHeight,
      draw(root, w, ht) {
        const n = data.sessions.length;
        const vis = visible();
        let lo = data.base ?? 0;
        let hi = data.base ?? 0;
        for (const s of vis)
          for (const v of s.values)
            if (v !== null) {
              if (v < lo) lo = v;
              if (v > hi) hi = v;
            }
        const axis = niceTicks(lo, hi, Math.max(3, Math.floor(ht / 48)));
        const box: Box = { l: leftMargin(axis, data.tickPrefix), r: w - 12, t: 10, b: ht - 24 };
        const pad = n > 1 ? Math.min(10, (box.r - box.l) / (n * 2)) : 0;
        xOf = (i) =>
          n <= 1 ? (box.l + box.r) / 2 : box.l + pad + (i * (box.r - box.l - 2 * pad)) / (n - 1);
        yOf = (v) => box.t + ((axis.hi - v) / (axis.hi - axis.lo)) * (box.b - box.t);
        drawValueAxis(root, box, axis, yOf, {
          prefix: data.tickPrefix,
          base: data.base,
          baseLabel: data.baseLabel,
        });
        drawDateAxis(root, box, data.sessions, xOf);
        const thin = n > 120;
        for (const s of vis) {
          let d = '';
          let run = 0;
          const dots: SVGElement[] = [];
          for (let i = 0; i <= n; i++) {
            const v = i < n ? s.values[i] : null;
            if (v === null || v === undefined) {
              // A lone point between two gaps is a dot, so a one-day line still shows.
              if (run === 1)
                dots.push(
                  svg('circle', {
                    cx: xOf(i - 1),
                    cy: yOf(s.values[i - 1] ?? 0),
                    r: 2.6,
                    fill: s.color,
                  }),
                );
              run = 0;
              continue;
            }
            d += `${run ? 'L' : 'M'}${xOf(i).toFixed(1)} ${yOf(v).toFixed(1)}`;
            run++;
          }
          const g = svg('g', { class: 'yd-series' });
          if (d)
            g.appendChild(
              svg('path', {
                d,
                class: 'yd-line',
                stroke: s.color,
                'stroke-width': thin ? 1.6 : 2.2,
              }),
            );
          for (const dot of dots) g.appendChild(dot);
          // A dot at the newest value of each line.
          for (let i = n - 1; i >= 0; i--) {
            const v = s.values[i];
            if (v !== null && v !== undefined) {
              g.appendChild(
                svg('circle', { cx: xOf(i), cy: yOf(v), r: 3, fill: s.color, class: 'yd-end' }),
              );
              break;
            }
          }
          root.appendChild(g);
        }
        return { xs: data.sessions.map((_, i) => xOf(i)) };
      },
      marks(layer, i, ht) {
        const x = xOf(i);
        layer.appendChild(svg('line', { class: 'yd-guide', x1: x, x2: x, y1: 8, y2: ht - 24 }));
        for (const s of visible()) {
          const v = s.values[i];
          if (v === null || v === undefined) continue;
          layer.appendChild(
            svg('circle', {
              cx: x,
              cy: yOf(v),
              r: 4.5,
              fill: '#fff',
              stroke: s.color,
              'stroke-width': 2.4,
            }),
          );
        }
      },
      readout(i) {
        const session = data.sessions[i];
        if (!session) return null;
        const rows = visible().map((s) => {
          const v = s.values[i];
          const extra = s.extra?.(i) ?? null;
          return h(
            'div',
            'yd-readout-row',
            swatch(s.color),
            h('span', 'yd-readout-label', s.label),
            h('b', 'yd-num', v === null || v === undefined ? DASH : data.fmt(v)),
            extra ? h('span', 'yd-readout-extra yd-num', extra) : null,
          );
        });
        return h('div', null, readoutHead(session), ...rows);
      },
    },
    [legend],
  );

  const drawLegend = (): void => {
    clear(legend);
    for (const s of data.series) {
      const empty = !s.values.some((v) => v !== null);
      const b = h(
        'button',
        {
          class: `yd-legend-item${empty ? ' yd-empty' : ''}`,
          attrs: {
            type: 'button',
            'aria-pressed': String(!hidden.has(s.key) && !empty),
            title: empty ? (data.emptyNote ?? 'No value in this view') : `Hide or show ${s.label}`,
          },
          on: {
            click: () => {
              if (empty) return;
              if (hidden.has(s.key)) hidden.delete(s.key);
              else hidden.add(s.key);
              b.setAttribute('aria-pressed', String(!hidden.has(s.key)));
              plot.redraw();
            },
          },
        },
        swatch(s.color),
        s.label,
      );
      legend.appendChild(b);
    }
  };

  const set = (next: LineChartData): void => {
    data = next;
    unit.textContent = next.unit;
    drawLegend();
    plot.redraw();
  };
  plot.el.insertBefore(unit, plot.el.firstChild);
  set(first);
  return { el: plot.el, set };
}

// ------------------------------------------------------------------ bars with a line

export interface BarLineData {
  sessions: readonly string[];
  /** One bar for each session (null leaves the slot empty). Coloured by sign. */
  bars: readonly (number | null)[];
  barLabel: string;
  /** The line through the bar centres (null leaves a gap). */
  line: readonly (number | null)[];
  lineLabel: string;
  lineColor: string;
  fmt(v: number): string;
  unit: string;
}

/** Bars by session (one for each day) and a line over them, with a readout of both. */
export function barLineChart(label: string, data: BarLineData): HTMLElement {
  let xOf: (i: number) => number = () => 0;
  let yOf: (v: number) => number = () => 0;
  let band = 0;
  const key = h(
    'div',
    'yd-legend yd-legend-static',
    h('span', 'yd-legend-item', swatch(POS_COLOR, 'bar'), swatch(NEG_COLOR, 'bar'), data.barLabel),
    h('span', 'yd-legend-item', swatch(data.lineColor), data.lineLabel),
  );
  const plot = createPlot(
    {
      label,
      height: chartHeight,
      draw(root, w, ht) {
        const n = data.sessions.length;
        let lo = 0;
        let hi = 0;
        for (const v of [...data.bars, ...data.line])
          if (v !== null) {
            if (v < lo) lo = v;
            if (v > hi) hi = v;
          }
        const axis = niceTicks(lo, hi, Math.max(3, Math.floor(ht / 48)));
        const box: Box = { l: leftMargin(axis), r: w - 12, t: 10, b: ht - 24 };
        band = (box.r - box.l) / Math.max(1, n);
        xOf = (i) => box.l + band * (i + 0.5);
        yOf = (v) => box.t + ((axis.hi - v) / (axis.hi - axis.lo)) * (box.b - box.t);
        drawValueAxis(root, box, axis, yOf, {});
        drawDateAxis(root, box, data.sessions, xOf);
        const bw = Math.max(1, Math.min(28, band * (n > 120 ? 0.8 : 0.66)));
        const g = svg('g', { class: 'yd-bars' });
        const y0 = yOf(0);
        for (const [i, v] of data.bars.entries()) {
          if (v === null) continue;
          const y = yOf(v);
          g.appendChild(
            svg('rect', {
              x: xOf(i) - bw / 2,
              y: Math.min(y, y0),
              width: bw,
              height: Math.max(1, Math.abs(y - y0)),
              fill: v >= 0 ? POS_COLOR : NEG_COLOR,
              class: 'yd-bar',
            }),
          );
        }
        root.appendChild(g);
        let d = '';
        let run = false;
        for (const [i, v] of data.line.entries()) {
          if (v === null) {
            run = false;
            continue;
          }
          d += `${run ? 'L' : 'M'}${xOf(i).toFixed(1)} ${yOf(v).toFixed(1)}`;
          run = true;
        }
        if (d)
          root.appendChild(
            svg('path', {
              d,
              class: 'yd-line',
              stroke: data.lineColor,
              'stroke-width': n > 120 ? 1.6 : 2.2,
            }),
          );
        return { xs: data.sessions.map((_, i) => xOf(i)) };
      },
      marks(layer, i, ht) {
        const x = xOf(i);
        layer.appendChild(
          svg('rect', { class: 'yd-band', x: x - band / 2, y: 8, width: band, height: ht - 32 }),
        );
        const v = data.line[i];
        if (v !== null && v !== undefined) {
          layer.appendChild(
            svg('circle', {
              cx: x,
              cy: yOf(v),
              r: 4.5,
              fill: '#fff',
              stroke: data.lineColor,
              'stroke-width': 2.4,
            }),
          );
        }
      },
      readout(i) {
        const session = data.sessions[i];
        if (!session) return null;
        const bar = data.bars[i] ?? null;
        const line = data.line[i] ?? null;
        return h(
          'div',
          null,
          readoutHead(session),
          h(
            'div',
            'yd-readout-row',
            swatch(bar !== null && bar < 0 ? NEG_COLOR : POS_COLOR, 'bar'),
            h('span', 'yd-readout-label', data.barLabel),
            h('b', 'yd-num', bar === null ? DASH : data.fmt(bar)),
          ),
          h(
            'div',
            'yd-readout-row',
            swatch(data.lineColor),
            h('span', 'yd-readout-label', data.lineLabel),
            h('b', 'yd-num', line === null ? DASH : data.fmt(line)),
          ),
        );
      },
    },
    [key],
  );
  const unit = h('div', 'yd-chart-unit', data.unit);
  plot.el.insertBefore(unit, plot.el.firstChild);
  return plot.el;
}

// ------------------------------------------------------------------ parts

export interface Part {
  label: string;
  /** Null shows a dash and no bar. */
  value: number | null;
  /** A heading row before this part (a stage of the feed). */
  group?: string;
  /** The main row of the chart (the rest, which is the hedged return). */
  key?: boolean;
}

/**
 * A chart of signed bars, one row for each part of a sum, with the value at the end of each bar.
 * `total` adds a last row under a rule (the sum the parts make).
 */
export function partsChart(
  label: string,
  data: { parts: readonly Part[]; total?: Part; fmt(v: number): string; unit: string },
): HTMLElement {
  const rows: Part[] = [...data.parts, ...(data.total ? [data.total] : [])];
  const ROW = 24;
  const HEAD = 22;
  let rowY: number[] = [];
  let width = 0;
  const plot = createPlot({
    label,
    height: () => {
      const heads = rows.filter((r) => r.group).length;
      return 10 + rows.length * ROW + heads * HEAD + (data.total ? 10 : 0) + 22;
    },
    draw(root, w, ht) {
      width = w;
      let lo = 0;
      let hi = 0;
      for (const r of rows)
        if (r.value !== null) {
          lo = Math.min(lo, r.value);
          hi = Math.max(hi, r.value);
        }
      const axis = niceTicks(lo, hi, w < 480 ? 3 : 5);
      const labelW = w < 480 ? 104 : 150;
      const valueW = w < 480 ? 74 : 84;
      const box: Box = { l: labelW, r: w - valueW, t: 6, b: ht - 20 };
      const x = (v: number): number =>
        box.l + ((v - axis.lo) / (axis.hi - axis.lo)) * (box.r - box.l);
      const g = svg('g', { class: 'yd-axis' });
      for (const t of axis.ticks) {
        const xx = Math.round(x(t)) + 0.5;
        g.appendChild(
          svg('line', {
            class: t === 0 ? 'yd-zero yd-zero-v' : 'yd-grid',
            x1: xx,
            x2: xx,
            y1: box.t,
            y2: box.b,
          }),
        );
        g.appendChild(
          svg('text', { x: xx, y: ht - 6, 'text-anchor': 'middle' }, tickText(t, axis.step)),
        );
      }
      root.appendChild(g);
      let y = 10;
      rowY = [];
      for (const r of rows) {
        if (r === data.total) {
          root.appendChild(
            svg('line', { class: 'yd-rule', x1: 4, x2: w - 4, y1: y + 4, y2: y + 4 }),
          );
          y += 10;
        }
        if (r.group) {
          root.appendChild(svg('text', { class: 'yd-parts-group', x: 4, y: y + 15 }, r.group));
          y += HEAD;
        }
        rowY.push(y);
        const cls = `yd-parts-row${r.key ? ' yd-key' : ''}`;
        const row = svg('g', { class: cls });
        row.appendChild(svg('text', { class: 'yd-parts-label', x: 4, y: y + 16 }, r.label));
        if (r.value !== null) {
          const x0 = x(0);
          const x1 = x(r.value);
          row.appendChild(
            svg('rect', {
              x: Math.min(x0, x1),
              y: y + 5,
              width: Math.max(1, Math.abs(x1 - x0)),
              height: ROW - 10,
              rx: 2,
              fill: r.value >= 0 ? POS_COLOR : NEG_COLOR,
            }),
          );
        }
        row.appendChild(
          svg(
            'text',
            { class: 'yd-parts-value', x: w - 4, y: y + 16, 'text-anchor': 'end' },
            r.value === null ? DASH : data.fmt(r.value),
          ),
        );
        root.appendChild(row);
        y += ROW;
      }
      // The pointer picks a row, not a column: give each row the same x so the plot's nearest()
      // works on y through the readout below.
      return { xs: rows.map(() => w / 2) };
    },
    marks(layer, i) {
      const y = rowY[i];
      if (y !== undefined)
        layer.appendChild(
          svg('rect', { class: 'yd-band', x: 0, y: y + 1, width, height: ROW - 2 }),
        );
    },
    readout: () => null,
  });
  // Rows answer the pointer on y.
  const root = plot.el.querySelector('svg');
  root?.addEventListener('pointermove', (ev) => {
    const top = root.getBoundingClientRect().top;
    const y = ev.clientY - top;
    const i = rowY.findIndex((ry) => y >= ry && y < ry + ROW);
    for (const [k, g] of [...root.querySelectorAll('.yd-parts-row')].entries())
      g.classList.toggle('yd-on', k === i);
  });
  root?.addEventListener('pointerleave', () => {
    for (const g of root.querySelectorAll('.yd-parts-row')) g.classList.remove('yd-on');
  });
  plot.el.insertBefore(h('div', 'yd-chart-unit', data.unit), plot.el.firstChild);
  // The text of the chart for a screen reader: one item for each row, in the same order.
  let group = '';
  plot.el.appendChild(
    h(
      'ul',
      'yd-sr',
      ...rows.map((r) => {
        if (r.group) group = r.group;
        const v = r.value === null ? DASH : data.fmt(r.value);
        return h('li', null, `${group ? `${group}: ` : ''}${r.label}: ${v}`);
      }),
    ),
  );
  return plot.el;
}

// ------------------------------------------------------------------ histogram

export interface Bin {
  /** Null for the open low end. */
  low: number | null;
  /** Null for the open high end. */
  high: number | null;
  count: number;
}

/** The words of one bin: "−100 to −50 bp", "below −1,500 bp", "1,500 bp or more". */
export function binText(b: Bin, unit = 'bp'): string {
  const t = (v: number): string => `${v < 0 ? MINUS : ''}${Math.abs(v).toLocaleString('en-US')}`;
  if (b.low === null && b.high !== null) return `below ${t(b.high)} ${unit}`;
  if (b.high === null && b.low !== null) return `${t(b.low)} ${unit} or more`;
  if (b.low !== null && b.high !== null) return `${t(b.low)} to ${t(b.high)} ${unit}`;
  return 'all';
}

/**
 * A histogram of the bins as the feed gives them. Each bin has the same width on the page, so
 * the edges are labels, not a scale. A readout gives the bin's range and its count.
 */
export function histogram(
  label: string,
  data: { bins: readonly Bin[]; unit: string; color: string; countWord?: [string, string] },
): HTMLElement {
  const [one, many] = data.countWord ?? ['trade', 'trades'];
  let xOf: (i: number) => number = () => 0;
  let band = 0;
  const plot = createPlot({
    label,
    height: (w) => (w < 480 ? 180 : 210),
    draw(root, w, ht) {
      const n = data.bins.length;
      const max = Math.max(1, ...data.bins.map((b) => b.count));
      const axis = niceTicks(0, max, Math.max(2, Math.floor(ht / 50)), true);
      const box: Box = { l: leftMargin(axis), r: w - 12, t: 10, b: ht - 26 };
      band = (box.r - box.l) / Math.max(1, n);
      xOf = (i) => box.l + band * (i + 0.5);
      const y = (v: number): number =>
        box.t + ((axis.hi - v) / (axis.hi - axis.lo)) * (box.b - box.t);
      drawValueAxis(root, box, axis, y, {});
      const g = svg('g', { class: 'yd-bars' });
      for (const [i, b] of data.bins.entries()) {
        if (!b.count) continue;
        const top = y(b.count);
        g.appendChild(
          svg('rect', {
            class: 'yd-bar',
            x: box.l + band * i + 1,
            y: top,
            width: Math.max(1, band - 2),
            height: box.b - top,
            fill: data.color,
          }),
        );
      }
      root.appendChild(g);
      // The edges between the bins. The zero edge always has a label and a line, and the other
      // labels step from it, so no label crowds the zero.
      const ax = svg('g', { class: 'yd-axis yd-xaxis' });
      const every = band >= 36 ? 1 : band >= 18 ? 2 : 3;
      const zero = Math.max(
        0,
        data.bins.findIndex((b) => b.low === 0),
      );
      for (let i = 1; i < n; i++) {
        const edge = data.bins[i]?.low;
        if (edge === null || edge === undefined) continue;
        const xx = box.l + band * i;
        if (edge === 0)
          ax.appendChild(
            svg('line', { class: 'yd-zero yd-zero-v', x1: xx, x2: xx, y1: box.t, y2: box.b }),
          );
        if (Math.abs(i - zero) % every !== 0) continue;
        ax.appendChild(svg('line', { class: 'yd-tick', x1: xx, x2: xx, y1: box.b, y2: box.b + 4 }));
        ax.appendChild(
          svg('text', { x: xx, y: box.b + 16, 'text-anchor': 'middle' }, tickText(edge, 1)),
        );
      }
      ax.appendChild(
        svg('line', {
          class: 'yd-baseaxis',
          x1: box.l,
          x2: box.r,
          y1: box.b + 0.5,
          y2: box.b + 0.5,
        }),
      );
      root.appendChild(ax);
      return { xs: data.bins.map((_, i) => xOf(i)) };
    },
    marks(layer, i, ht) {
      layer.appendChild(
        svg('rect', { class: 'yd-band', x: xOf(i) - band / 2, y: 8, width: band, height: ht - 34 }),
      );
    },
    readout(i) {
      const b = data.bins[i];
      if (!b) return null;
      return h(
        'div',
        null,
        h('div', 'yd-readout-head', binText(b, data.unit)),
        h(
          'div',
          'yd-readout-row',
          swatch(data.color, 'bar'),
          h('b', 'yd-num', `${b.count} ${b.count === 1 ? one : many}`),
        ),
      );
    },
  });
  plot.el.insertBefore(h('div', 'yd-chart-unit', `count, by ${data.unit}`), plot.el.firstChild);
  return plot.el;
}
