// The black box: the replay controls in an orange flight recorder. Play and pause, the speed,
// live, the days, a scrubber with one lane for each PC, and jumps to the big moments of the day.
// Style: hud.css.
//
// The feed has UTC days, but the box shows the days and the hours of the visitor. A local day
// covers two UTC days at most, so the box asks for both files and joins them.
//
// The box has no frame loop of its own. The frame loop of the view calls update().
import './hud.css';
import type { Clock } from '../../lib/clock';
import { PC_IDS, type PcId, type PcState } from '../data/contract';
import { LIVE_DELAY_MS, daySpans, moments, ms, type Model, type TimedEvent } from '../data/model';
import { EVENT_WORD, NO_RECORD, STATE_WORD } from '../data/text';
import { clockWords, dayWord } from './status';

const SPEEDS = [1, 10, 60] as const;
/** A jump lands this long before the moment, so its motion plays. */
const LEAD_MS = 20e3;
/** The box shows this many day buttons. The older days are in a list. */
const DAY_BUTTONS = 3;
const DAY_MS = 864e5;

/** The start of the visitor's day that holds t, or of a day some days after it. */
export function dayStart(t: number, plus = 0): number {
  const d = new Date(t);
  // A day can have 23 or 25 hours, so the calendar counts here and not the hours.
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + plus).getTime();
}
/** The starts of all days of the visitor from one time to another. */
export function daysFrom(start: number, end: number): number[] {
  const out: number[] = [];
  for (let d = dayStart(start); d <= end; d = dayStart(d, 1)) out.push(d);
  return out;
}
/** The UTC days (`YYYY-MM-DD`) that a time span touches. */
export function utcDays(from: number, to: number): string[] {
  const out: string[] = [];
  for (let d = Math.floor(from / DAY_MS) * DAY_MS; d < to; d += DAY_MS) {
    out.push(new Date(d).toISOString().slice(0, 10));
  }
  return out;
}

export interface Piece {
  from: number;
  to: number;
  /** null: no record. `unloaded`: the store has a file for it, and the page does not yet. */
  state: PcState | 'unloaded' | null;
}
/** The store has a file for this UTC day, and the page does not have it yet. */
const unloaded = (m: Model, day: string): boolean =>
  m.files.live.days.includes(day) && !m.files.days.has(day);

/** The states of a PC over any span, up to the end of the record. */
export function pieces(m: Model, id: PcId, from: number, to: number): Piece[] {
  const out: Piece[] = [];
  const push = (a: number, b: number, state: Piece['state']): void => {
    const x = Math.max(a, from);
    const y = Math.min(b, to);
    if (y <= x) return;
    const last = out.at(-1);
    if (last && last.state === state && last.to === x) last.to = y;
    else out.push({ from: x, to: y, state });
  };
  push(from, m.start, null);
  for (const day of utcDays(from, to)) {
    const missing = unloaded(m, day);
    for (const s of daySpans(m, id, day)) {
      push(s.from, s.to, s.state ?? (missing ? 'unloaded' : null));
    }
  }
  return out;
}

export interface ReplayDeps {
  readonly clock: Clock;
  model(): Model;
  /** Loads one UTC day. */
  loadDay(day: string): Promise<void>;
  /** The wall clock. */
  now(): number;
}
export interface Replay {
  readonly root: HTMLElement;
  /** Draws the days, the lanes, and the moments of a new model. */
  setModel(m: Model): void;
  /** Call it each frame. It writes only what changed. */
  update(): void;
  setOpen(on: boolean): void;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}
function button(cls: string, text: string, onclick: () => void): HTMLButtonElement {
  const b = el('button', `ya-btn ${cls}`, text);
  b.type = 'button';
  b.onclick = onclick;
  return b;
}

export function createReplay(host: HTMLElement, deps: ReplayDeps): Replay {
  const { clock } = deps;
  let model = deps.model();
  let open = false;
  /** The start and the end of the day that the scrubber shows. */
  let day = dayStart(clock.t);
  let dayEnd = dayStart(day, 1);
  /** The box is closed most of the time. It draws the day when it opens. */
  let stale = true;

  const root = el('div', 'ya-box');
  const fold = el('button', 'ya-box-fold');
  fold.type = 'button';
  const foldSub = el('small');
  const foldText = el('span');
  foldText.append(el('b', '', 'Replay'), foldSub);
  fold.append(el('i', 'ya-box-can'), foldText);
  fold.onclick = () => {
    setOpen(true);
    play.focus({ preventScroll: true });
  };

  const panel = el('div', 'ya-box-open');
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', 'Replay');
  const head = el('div', 'ya-box-head');
  const x = el('button', 'ya-x', '×');
  x.type = 'button';
  x.setAttribute('aria-label', 'Close the replay');
  x.onclick = () => {
    setOpen(false);
    fold.focus({ preventScroll: true });
  };
  panel.onkeydown = (ev) => {
    if (ev.key !== 'Escape') return;
    ev.stopPropagation();
    x.click();
  };
  head.append(el('span', 'ya-box-name', 'FLIGHT RECORDER · DO NOT OPEN'), x);

  const play = button('ya-play', '', () => clock.toggle());
  const speeds = SPEEDS.map((s) => button('', `${s}x`, () => clock.setSpeed(s)));
  const seg = el('div', 'ya-seg');
  seg.append(...speeds);
  const live = button('ya-live', 'Live', () => clock.goLive());
  play.append(el('i'));
  const time = el('b', 'ya-box-time');
  const timeDay = el('span');
  const timeClock = document.createTextNode('');
  time.append(timeDay, timeClock);
  const row = el('div', 'ya-box-row');
  row.append(play, seg, live, time);

  const days = el('div', 'ya-box-row ya-box-days');
  const since = el('span', 'ya-box-since');

  const track = el('div', 'ya-track');
  track.tabIndex = 0;
  track.setAttribute('role', 'slider');
  track.setAttribute('aria-label', 'Time of the day');
  track.setAttribute('aria-valuemin', '0');
  const lanes = el('div', 'ya-lanes');
  const names = el('div', 'ya-lane-names');
  const thumb = el('i', 'ya-thumb');
  const thumbBox = el('div', 'ya-thumb-way');
  thumbBox.append(thumb);
  track.append(lanes, thumbBox);
  const scrub = el('div', 'ya-scrub');
  const hours = el('div', 'ya-hours');
  scrub.append(names, track, hours);
  const legend = el('div', 'ya-legend');
  const jumps = el('div', 'ya-jumps');
  const inner = el('div', 'ya-box-in');
  inner.append(row, days, scrub, legend, jumps);
  panel.append(head, inner);
  root.append(fold, panel);
  host.append(root);

  const pos = (t: number): number => ((t - day) / (dayEnd - day)) * 100;

  /** The days that the box asked for. The feed keeps them fresh from then on. */
  const asked = new Set<string>();
  /** A replay can run or start in a day whose file is not here yet. */
  function fetchDay(): void {
    for (const d of utcDays(day, dayEnd)) {
      if (!unloaded(model, d) || asked.has(d)) continue;
      asked.add(d);
      void deps.loadDay(d);
    }
  }

  let load = 0;
  /** Loads the files of a day and goes to the same time of that day. */
  async function showDay(start: number): Promise<void> {
    const into = clock.t - dayStart(clock.t);
    const ticket = ++load;
    const listed = deps.model().files.live.days;
    root.classList.add('ya-loading');
    await Promise.all(
      utcDays(start, dayStart(start, 1))
        .filter((d) => listed.includes(d))
        .map((d) => {
          asked.add(d);
          return deps.loadDay(d);
        }),
    );
    // A later choice wins over this one.
    if (ticket !== load) return;
    root.classList.remove('ya-loading');
    const m = deps.model();
    const last = Math.min(m.end, dayStart(start, 1) - 1000);
    clock.seek(Math.min(last, Math.max(m.start, start + into)));
  }

  // A drag on the lanes moves the time.
  let dragging = false;
  function seekAt(ev: PointerEvent): void {
    const r = thumbBox.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width));
    clock.seek(Math.min(dayEnd - 1000, day + f * (dayEnd - day)));
  }
  track.onpointerdown = (ev) => {
    dragging = true;
    track.setPointerCapture(ev.pointerId);
    seekAt(ev);
  };
  track.onpointermove = (ev) => {
    if (dragging) seekAt(ev);
  };
  track.onpointerup = track.onpointercancel = () => {
    dragging = false;
  };
  track.onkeydown = (ev) => {
    const step = { ArrowLeft: -5, ArrowRight: 5, PageDown: -60, PageUp: 60 }[ev.key];
    if (step !== undefined) clock.seek(clock.t + step * 60e3);
    else if (ev.key === 'Home') clock.seek(day);
    else if (ev.key === 'End') clock.seek(dayEnd - 1000);
    else return;
    ev.preventDefault();
  };

  const labelOf = (id: PcId): string => model.files.live.pcs.find((p) => p.id === id)?.label ?? '';

  function dayName(start: number): string {
    const now = deps.now();
    if (start === dayStart(now)) return 'Today';
    if (start === dayStart(now, -1)) return 'Yesterday';
    return dayWord(start);
  }

  /** Draws a part again. A focus in it goes to the pressed button, or to the first control. */
  function redraw(part: HTMLElement, draw: () => void): void {
    const inside = part.contains(document.activeElement);
    draw();
    if (!inside || part.contains(document.activeElement)) return;
    const next = part.querySelector<HTMLElement>('[aria-pressed="true"], button, select');
    (next ?? play).focus({ preventScroll: true });
  }

  let daysKey = '';
  function drawDays(): void {
    const all = daysFrom(model.start, model.end);
    // Each poll brings a new model. The same days stay, so an open list stays open.
    const key = [day, dayStart(deps.now()), model.files.live.recording_since, ...all].join();
    if (key === daysKey) return;
    daysKey = key;
    const recent = all.slice(-DAY_BUTTONS);
    const older = all.slice(0, -DAY_BUTTONS);
    const parts: HTMLElement[] = [];
    if (older.length) {
      const sel = el('select', `ya-btn${older.includes(day) ? ' on' : ''}`);
      sel.setAttribute('aria-label', 'An earlier day');
      const first = el('option', '', 'Earlier');
      first.value = '';
      sel.append(first);
      for (const d of older.reverse()) {
        const o = el('option', '', dayName(d));
        o.value = String(d);
        sel.append(o);
      }
      sel.value = older.includes(day) ? String(day) : '';
      sel.onchange = () => {
        if (sel.value) void showDay(Number(sel.value));
      };
      parts.push(sel);
    }
    const box = el('div', 'ya-seg');
    for (const d of recent) {
      const b = button(d === day ? 'on' : '', dayName(d), () => void showDay(d));
      b.setAttribute('aria-pressed', String(d === day));
      box.append(b);
    }
    const from = model.files.live.recording_since;
    since.textContent = from
      ? `Recording since ${dayWord(ms(from))}, ${clockWords(ms(from))}`
      : 'Recording since: Not known yet';
    days.replaceChildren(...parts, box, since);
  }

  let jumpsKey = '';
  function drawDay(): void {
    // The files run some minutes ahead of the live page. The box must not tell what comes next.
    const until = Math.min(dayEnd, deps.now() - LIVE_DELAY_MS);
    const seen = new Set<Piece['state']>();
    const list: TimedEvent[] = utcDays(day, dayEnd)
      .flatMap((d) => moments(model, d))
      .filter((e) => e.at >= day && e.at < until);
    names.replaceChildren(...PC_IDS.map((id) => el('span', '', labelOf(id))));
    lanes.replaceChildren(
      ...PC_IDS.map((id) => {
        const lane = el('div', 'ya-lane');
        for (const s of pieces(model, id, day, until)) {
          seen.add(s.state);
          const i = el('i', `ya-st-${s.state ?? 'none'}`);
          i.style.left = `${pos(s.from).toFixed(3)}%`;
          i.style.width = `${(pos(s.to) - pos(s.from)).toFixed(3)}%`;
          lane.append(i);
        }
        for (const e of list) {
          if (e.pc !== id) continue;
          const mark = el('i', `ya-mark ya-ev-${e.kind}`);
          mark.style.left = `${pos(e.at).toFixed(3)}%`;
          lane.append(mark);
        }
        return lane;
      }),
    );
    hours.replaceChildren(
      ...[0, 6, 12, 18, 24].map((h) => {
        const d = new Date(day);
        const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h).getTime();
        const s = el('span', '', h === 24 ? '24:00' : clockWords(at));
        s.style.left = `${pos(at).toFixed(2)}%`;
        return s;
      }),
    );
    // The key names only the colors of this day.
    const colors: [Piece['state'], string][] = [
      ...(Object.keys(STATE_WORD) as PcState[]).map((s): [PcState, string] => [s, STATE_WORD[s]]),
      ['unloaded', 'Loading'],
      [null, NO_RECORD],
    ];
    legend.replaceChildren(
      ...colors
        .filter(([s]) => seen.has(s))
        .map(([s, word]) => {
          const e = el('span', '', word);
          e.prepend(el('i', `ya-st-${s ?? 'none'}`));
          return e;
        }),
      el('em', '', 'Your local time'),
    );
    const quiet = seen.has('unloaded')
      ? 'Loading this day'
      : 'No big moments on this day. Boring flights are good flights.';
    const key = [day, quiet, ...list.map((e) => `${e.at}${e.pc}${e.kind}`)].join();
    if (key === jumpsKey) return;
    jumpsKey = key;
    jumps.replaceChildren(
      ...(list.length
        ? list.map((e) => {
            const b = button('', '', () => {
              // The motion of a moment plays at the plain speed.
              clock.setSpeed(1);
              clock.seek(e.at - LEAD_MS);
              if (!clock.playing) clock.play();
            });
            b.append(
              el('i', `ya-ev-${e.kind}`),
              el('b', '', clockWords(e.at)),
              ` ${labelOf(e.pc)}: ${EVENT_WORD[e.kind]}`,
            );
            return b;
          })
        : [el('span', 'ya-box-quiet', quiet)]),
    );
  }

  let lastKey = '';
  let lastSec = NaN;
  let lastPos = '';
  function update(): void {
    const { t } = clock;
    const key = `${clock.playing}|${clock.speed}|${clock.live}`;
    if (key !== lastKey) {
      lastKey = key;
      foldSub.textContent = clock.live
        ? 'Do not open'
        : clock.playing
          ? `Playing ${clock.speed}x`
          : 'Paused';
      root.classList.toggle('ya-replaying', !clock.live);
      play.classList.toggle('ya-playing', clock.playing);
      play.setAttribute('aria-label', clock.playing ? 'Pause' : 'Play');
      SPEEDS.forEach((s, i) => {
        speeds[i]?.classList.toggle('on', s === clock.speed);
        speeds[i]?.setAttribute('aria-pressed', String(s === clock.speed));
      });
      live.classList.toggle('on', clock.live);
      live.setAttribute('aria-pressed', String(clock.live));
    }
    if (t < day || t >= dayEnd) {
      day = dayStart(t);
      dayEnd = dayStart(day, 1);
      stale = true;
      fetchDay();
    }
    if (!open) return;
    if (stale) {
      stale = false;
      redraw(days, drawDays);
      redraw(jumps, drawDay);
      lastPos = '';
      lastSec = NaN;
    }
    const sec = Math.floor(t / 1000);
    if (sec === lastSec) return;
    lastSec = sec;
    timeDay.textContent = `${dayWord(t)}, `;
    timeClock.data = clockWords(t, true);
    const left = `${pos(t).toFixed(2)}%`;
    if (left === lastPos) return;
    lastPos = left;
    thumb.style.left = left;
    track.setAttribute('aria-valuemax', String(Math.round((dayEnd - day) / 60e3)));
    track.setAttribute('aria-valuenow', String(Math.floor((t - day) / 60e3)));
    track.setAttribute('aria-valuetext', clockWords(t));
  }

  function setOpen(on: boolean): void {
    open = on;
    fold.hidden = on;
    panel.hidden = !on;
    fold.setAttribute('aria-expanded', String(on));
    if (on) stale = true;
    update();
  }
  setOpen(false);
  fetchDay();

  return {
    root,
    setModel(m) {
      model = m;
      stale = true;
      fetchDay();
      update();
    },
    update,
    setOpen,
  };
}
