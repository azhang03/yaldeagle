// The replay bar of the sky, in the pattern of the firm's bar (src/yaldaq/hud/replay.ts): play
// and pause, the speed, "Live", the sessions, a scrubber with a mark at each moment, jumps to the
// moments, the time in view, and "Open the session". It sits in a dock that folds to one button.
// Style: day.css (.yd-dock, .yd-rp-*).
//
// The bar has no frame loop of its own. The sky's frame loop calls update(), which writes only
// what changed.
import type { SessionRow } from '../data/contract';
import { SPEEDS, type SessionClock, type Speed } from '../data/clock';
import { fmtET, fmtETDay, fmtSession } from '../data/format';
import type { Story, StoryMark } from '../data/story';

/** The bar shows this many session buttons. The older sessions are in the "Earlier" list. */
const SESSION_BUTTONS = 3;
/** A jump lands this many story seconds before its moment, so the moment's acts play. */
const LEAD_S = 0.4;

/** What the bar asks of the sky. */
export interface BarControl {
  readonly clock: SessionClock;
  /** Plays a session from its start. */
  pick(session: string): void;
  /** Goes to a story second of the session in view. In live mode it starts the replay first. */
  seek(s: number): void;
  /** Starts the replay of the session in view at the present, for play, pause, or a speed. */
  toReplay(then: (clock: SessionClock) => void): void;
  live(): void;
  /** Opens the session's scroll in the record. */
  open(session: string): void;
  /** The dock changed its size (a fold). */
  onLayout(): void;
}

export interface ReplayBar {
  /** The dock: the camera and the tags keep clear of it. */
  readonly dock: HTMLElement;
  /** The sessions that can be picked: the rows with a day file, or decided. */
  setSessions(rows: readonly SessionRow[]): void;
  /** The session in view and its story, for the scrubber and the jumps. */
  setStory(session: string, story: Story | null): void;
  /** The label of the arrival replay ("Replay of Fri 27 Nov"), or null to hide it. */
  setArrival(label: string | null): void;
  /** Call each frame. */
  update(): void;
  destroy(): void;
}

const kindClass = (m: StoryMark): string => `yd-mk-${m.moment.kind}`;

export function createReplayBar(host: HTMLElement, ctl: BarControl): ReplayBar {
  const dock = document.createElement('div');
  dock.className = 'yd-dock yd-stone';
  dock.innerHTML = `
    <div class="yd-dock-head">
      <div class="yd-arrival" hidden><span class="yd-arrival-label"></span><button class="yd-btn yd-arrival-skip" type="button">Skip to live</button></div>
      <button class="yd-btn yd-dock-fold" type="button" aria-expanded="true"></button>
    </div>
    <div class="yd-replay">
      <div class="yd-rp-row">
        <button class="yd-btn yd-rp-play" type="button" aria-label="Play or pause"></button>
        <div class="yd-seg yd-rp-speed">${SPEEDS.map((s) => `<button class="yd-btn" type="button" data-speed="${s}">${s}x</button>`).join('')}</div>
        <button class="yd-btn yd-rp-live" type="button">Live</button>
        <span class="yd-rp-time"></span>
        <span class="yd-rp-state"></span>
      </div>
      <div class="yd-rp-row">
        <div class="yd-rp-days"></div>
        <button class="yd-btn yd-rp-open" type="button">Open the session</button>
      </div>
      <div class="yd-rp-track" role="slider" aria-label="The time of the session" tabindex="0"><div class="yd-rp-marks"></div><div class="yd-rp-thumb"></div></div>
      <div class="yd-rp-moments"></div>
    </div>`;
  host.appendChild(dock);
  const $ = <T extends HTMLElement = HTMLElement>(s: string): T => {
    const el = dock.querySelector<T>(s);
    if (!el) throw new Error(`The replay bar has no ${s}.`);
    return el;
  };
  const arrival = $('.yd-arrival');
  const arrivalLabel = $('.yd-arrival-label');
  const skip = $('.yd-arrival-skip');
  const fold = $('.yd-dock-fold');
  const play = $('.yd-rp-play');
  const liveBtn = $('.yd-rp-live');
  const time = $('.yd-rp-time');
  const state = $('.yd-rp-state');
  const days = $('.yd-rp-days');
  const openBtn = $<HTMLButtonElement>('.yd-rp-open');
  const track = $('.yd-rp-track');
  const marks = $('.yd-rp-marks');
  const thumb = $('.yd-rp-thumb');
  const momentsEl = $('.yd-rp-moments');
  const speedBtns = [...dock.querySelectorAll<HTMLButtonElement>('[data-speed]')];
  const { clock } = ctl;

  let session: string | null = null;
  let story: Story | null = null;
  /** The marks that start a jump: one for each beat, and one for all the pushes. */
  let jumps: StoryMark[] = [];

  // ---------------------------------------------------------------- the fold
  // The dock folds to one button. It starts folded on a tall screen.
  let folded = innerWidth < innerHeight;
  let foldKey = '';
  function foldText(): void {
    const key = `${folded}|${clock.playing}|${clock.speed}|${clock.live}`;
    if (key === foldKey) return;
    foldKey = key;
    fold.textContent = folded
      ? `▴ Replay ${clock.live ? 'live' : clock.playing ? `${clock.speed}x` : 'paused'}`
      : '▾ Hide';
  }
  function setFold(f: boolean): void {
    folded = f;
    dock.classList.toggle('yd-folded', f);
    fold.setAttribute('aria-expanded', String(!f));
    foldText();
    ctl.onLayout();
  }
  fold.onclick = () => setFold(!folded);

  // ---------------------------------------------------------------- the controls
  play.onclick = () => {
    if (clock.live) ctl.toReplay((c) => c.play());
    else clock.toggle();
  };
  liveBtn.onclick = () => ctl.live();
  skip.onclick = () => ctl.live();
  for (const b of speedBtns) {
    b.onclick = () => {
      const set = (c: SessionClock): void => {
        c.setSpeed(Number(b.dataset.speed) as Speed);
        c.play();
      };
      if (clock.live) ctl.toReplay(set);
      else set(clock);
    };
  }
  openBtn.onclick = () => {
    if (session) ctl.open(session);
  };
  days.onclick = (ev) => {
    const b = (ev.target as Element | null)?.closest<HTMLButtonElement>('[data-session]');
    if (b?.dataset.session) ctl.pick(b.dataset.session);
  };
  days.onchange = (ev) => {
    const sel = ev.target as HTMLSelectElement;
    if (sel.value) ctl.pick(sel.value);
  };
  momentsEl.onclick = (ev) => {
    const b = (ev.target as Element | null)?.closest<HTMLButtonElement>('[data-jump]');
    const m = b ? jumps[Number(b.dataset.jump)] : undefined;
    if (m) ctl.seek(Math.max(0, m.s - LEAD_S));
  };

  // The scrubber shows the story of the session in view. A drag on it moves the time.
  function seekAt(ev: PointerEvent): void {
    if (!story || story.duration <= 0) return;
    const r = track.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width));
    ctl.seek(f * story.duration);
  }
  let dragging = false;
  track.addEventListener('pointerdown', (ev) => {
    dragging = true;
    track.setPointerCapture(ev.pointerId);
    seekAt(ev);
  });
  track.addEventListener('pointermove', (ev) => {
    if (dragging) seekAt(ev);
  });
  track.addEventListener('pointerup', () => (dragging = false));
  track.addEventListener('pointercancel', () => (dragging = false));
  track.addEventListener('keydown', (ev) => {
    if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
    ev.preventDefault();
    if (clock.live) ctl.toReplay((c) => c.step(ev.key === 'ArrowRight' ? 1 : -1));
    else clock.step(ev.key === 'ArrowRight' ? 1 : -1);
  });

  // ---------------------------------------------------------------- drawing
  let rows: SessionRow[] = [];
  function drawDays(): void {
    const recent = rows.slice(-SESSION_BUTTONS);
    const earlier = rows.slice(0, Math.max(0, rows.length - SESSION_BUTTONS));
    days.replaceChildren();
    if (earlier.length) {
      const sel = document.createElement('select');
      sel.className = 'yd-btn yd-rp-earlier';
      sel.setAttribute('aria-label', 'An earlier session');
      sel.append(new Option('Earlier', ''));
      for (const r of earlier) sel.append(new Option(fmtSession(r.session), r.session));
      days.append(sel);
    }
    const seg = document.createElement('div');
    seg.className = 'yd-seg';
    for (const r of recent) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'yd-btn';
      b.dataset.session = r.session;
      b.textContent = fmtSession(r.session) + (r.settled ? '' : ' (open)');
      if (!r.settled) b.title = 'Decided, not settled yet';
      seg.append(b);
    }
    days.append(seg);
  }

  function drawStory(): void {
    marks.replaceChildren();
    momentsEl.replaceChildren();
    jumps = [];
    if (!story || story.duration <= 0) return;
    const d = story.duration;
    let lastBeat = -1;
    let pushed = false;
    for (const m of story.marks) {
      const i = document.createElement('i');
      i.className = `yd-rp-mark ${kindClass(m)}`;
      i.style.left = `${((m.s / d) * 100).toFixed(3)}%`;
      i.title = `${fmtET(m.at)} ${m.label}`;
      marks.append(i);
      const kind = m.moment.kind;
      if (kind === 'push' ? pushed : m.beat === lastBeat) continue;
      if (kind === 'push') pushed = true;
      lastBeat = m.beat;
      jumps.push(m);
    }
    for (const [n, m] of jumps.entries()) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `yd-btn yd-mo ${kindClass(m)}`;
      b.dataset.jump = String(n);
      const t = document.createElement('b');
      t.textContent = fmtET(m.at).replace(' ET', '');
      const kind = m.moment.kind;
      const label =
        kind === 'push'
          ? 'Pushes'
          : kind === 'slot'
            ? 'Fills'
            : kind === 'settle'
              ? 'Settle'
              : m.label;
      b.append(t, ` ${label}`);
      momentsEl.append(b);
    }
  }

  let lastLabel = '';
  let lastKey = '';
  let lastThumb = '';
  function update(): void {
    foldText();
    const t = clock.t;
    const s = story ? (clock.live ? story.toStory(t) : (clock.s ?? 0)) : 0;
    const pos =
      story && story.duration > 0
        ? `${((Math.min(story.duration, Math.max(0, s)) / story.duration) * 100).toFixed(2)}%`
        : '0%';
    if (pos !== lastThumb) thumb.style.left = lastThumb = pos;
    const label = `${fmtETDay(t)}, ${fmtET(t)}`;
    if (label !== lastLabel) time.textContent = lastLabel = label;
    const key = `${clock.playing}|${clock.speed}|${clock.live}|${session}`;
    if (key === lastKey) return;
    lastKey = key;
    play.textContent = clock.playing && !clock.live ? '❚❚' : '▶';
    for (const b of speedBtns) {
      b.classList.toggle('yd-on', !clock.live && Number(b.dataset.speed) === clock.speed);
    }
    for (const b of days.querySelectorAll<HTMLButtonElement>('[data-session]')) {
      b.classList.toggle('yd-on', b.dataset.session === session);
    }
    const sel = days.querySelector<HTMLSelectElement>('select');
    if (sel) {
      const earlier = [...sel.options].some((o) => o.value === session);
      sel.value = earlier && session ? session : '';
      sel.classList.toggle('yd-on', earlier);
    }
    liveBtn.classList.toggle('yd-on', clock.live);
    state.textContent = clock.live ? 'Live' : 'Replay';
    state.classList.toggle('yd-live', clock.live);
    openBtn.disabled = session === null;
  }

  const off = clock.onChange(() => update());
  setFold(folded);
  update();

  return {
    dock,
    setSessions(next) {
      rows = next.filter((r) => r.day_file || r.decided);
      drawDays();
      lastKey = '';
    },
    setStory(next, s) {
      if (next === session && s === story) return;
      session = next;
      story = s;
      drawStory();
      lastKey = '';
      lastThumb = '';
    },
    setArrival(text) {
      arrival.hidden = text === null;
      if (text !== null) arrivalLabel.textContent = text;
      ctl.onLayout();
    },
    update,
    destroy() {
      off();
      dock.remove();
    },
  };
}
