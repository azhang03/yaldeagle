// The replay bar of the sky, in the pattern of the firm's bar (src/yaldaq/hud/replay.ts). One
// slim row along the bottom: play and pause, the speed, the time in view with "Live" or
// "Replay", the scrubber with a mark at each moment, the session picker, and "Live". A chevron
// opens a second row: the caption of the part of the story in view, the jumps to the moments,
// and "Open the session". On a phone the bar folds to one button and opens as a sheet.
// Style: day.css (.yd-dock, .yd-rp-*).
//
// The bar has no frame loop of its own. The sky's frame loop calls update(), which writes only
// what changed. A redraw updates the controls in place, so a focused control keeps the focus.
import type { SessionRow } from '../data/contract';
import { SPEEDS, type SessionClock, type Speed } from '../data/clock';
import { fmtET, fmtETDay, fmtSession } from '../data/format';
import type { MomentKind, Story, StoryMark } from '../data/story';

/** The picker shows this many sessions first. The older ones are in its "Earlier" group. */
const SESSION_FIRST = 3;

/** What the bar asks of the sky. */
export interface BarControl {
  readonly clock: SessionClock;
  /** Plays a session from its start. */
  pick(session: string): void;
  /** Goes to a story second of the session in view (a drag). In live mode it starts the replay. */
  seek(s: number): void;
  /** Plays from just before the moment at story second `s`. */
  jump(s: number): void;
  /** Starts the replay of the session in view at the present, for play or a speed. */
  toReplay(then: (clock: SessionClock) => void): void;
  live(): void;
  /** Opens the session's scroll in the record. */
  open(session: string): void;
  /** The word after a session that is not settled: "next", "open", or "closed, not settled". */
  word(session: string): string;
  /** The dock changed its size. */
  onLayout(): void;
  /** The wall clock (the dev option ?now fakes it). */
  now(): number;
}

export interface ReplayBar {
  /** The dock: the camera and the tags keep clear of it. */
  readonly dock: HTMLElement;
  /** The sessions that can be picked: the rows with a day file, or decided. */
  setSessions(rows: readonly SessionRow[]): void;
  /** The session in view and its story, for the scrubber and the jumps. */
  setStory(session: string, story: Story | null): void;
  /** The label of the arrival replay ("Replay of Fri 27 Nov"), or null when it ends. */
  setArrival(label: string | null): void;
  /** A note in the bar (a file that could not be loaded), or null. */
  setNote(text: string | null): void;
  /** The caption of the part of the story in view. */
  setCaption(text: string): void;
  /** True while a document or a visit is open: the bar folds to its small button at the side. */
  setAside(on: boolean): void;
  /** Call each frame. */
  update(): void;
  destroy(): void;
}

const JUMP_WORD: Readonly<Record<MomentKind, string>> = {
  push: 'pushes',
  deadline: 'deadline',
  open: 'open',
  slot: 'fills',
  close: 'close',
  settle: 'settle',
};

const markKey = (m: StoryMark): string => `${m.moment.kind}|${m.at}|${m.s.toFixed(3)}`;

export function createReplayBar(host: HTMLElement, ctl: BarControl): ReplayBar {
  const dock = document.createElement('div');
  dock.className = 'yd-dock yd-stone';
  dock.innerHTML = `
    <div class="yd-dock-head">
      <div class="yd-arrival" hidden><span class="yd-arrival-label"></span><button class="yd-btn yd-arrival-skip" type="button">Skip to live</button></div>
      <button class="yd-btn yd-dock-fold" type="button" aria-expanded="false"></button>
    </div>
    <div class="yd-rp-main">
      <button class="yd-btn yd-rp-play" type="button" aria-label="Play or pause"></button>
      <div class="yd-seg yd-rp-speed" role="group" aria-label="Speed">${SPEEDS.map((s) => `<button class="yd-btn" type="button" data-speed="${s}">${s}x</button>`).join('')}</div>
      <span class="yd-rp-when"><span class="yd-rp-time"></span> <span class="yd-rp-state"></span></span>
      <div class="yd-rp-track" role="slider" aria-label="The time of the session" tabindex="0" aria-valuemin="0"><div class="yd-rp-marks"></div><div class="yd-rp-thumb"></div></div>
      <select class="yd-btn yd-rp-session" aria-label="The session"></select>
      <button class="yd-btn yd-rp-live" type="button">Live</button>
      <button class="yd-btn yd-rp-more-btn" type="button" aria-expanded="false" aria-label="More: the moments of the session">▴</button>
    </div>
    <div class="yd-rp-more">
      <p class="yd-rp-note" hidden></p>
      <p class="yd-rp-caption"></p>
      <div class="yd-rp-jumps"></div>
      <button class="yd-btn yd-rp-open" type="button">Open the session</button>
    </div>`;
  host.appendChild(dock);
  const $ = <T extends HTMLElement = HTMLElement>(s: string): T => {
    const el = dock.querySelector<T>(s);
    if (!el) throw new Error(`The replay bar has no ${s}.`);
    return el;
  };
  const arrival = $('.yd-arrival');
  const arrivalLabel = $('.yd-arrival-label');
  const fold = $('.yd-dock-fold');
  const play = $('.yd-rp-play');
  const time = $('.yd-rp-time');
  const state = $('.yd-rp-state');
  const track = $('.yd-rp-track');
  const marks = $('.yd-rp-marks');
  const thumb = $('.yd-rp-thumb');
  const picker = $<HTMLSelectElement>('.yd-rp-session');
  const liveBtn = $('.yd-rp-live');
  const moreBtn = $('.yd-rp-more-btn');
  const note = $('.yd-rp-note');
  const caption = $('.yd-rp-caption');
  const jumpsEl = $('.yd-rp-jumps');
  const openBtn = $<HTMLButtonElement>('.yd-rp-open');
  const speedBtns = [...dock.querySelectorAll<HTMLButtonElement>('[data-speed]')];
  const { clock } = ctl;

  let session: string | null = null;
  let story: Story | null = null;
  /** The marks that start a jump: one for each beat, and one for all the pushes. */
  let jumps: StoryMark[] = [];
  let marksKey = '';

  // ---------------------------------------------------------------- the fold and the second row
  // On a phone the dock folds to one button; it starts folded on a tall screen.
  let folded = innerWidth < innerHeight;
  let more = false;
  /** A document or a visit is open: the bar shows only its small button, at the side. */
  let aside = false;
  let foldKey = '';
  function foldText(): void {
    const small = folded || aside;
    const key = `${small}|${clock.playing}|${clock.speed}|${clock.live}`;
    if (key === foldKey) return;
    foldKey = key;
    fold.textContent = !small
      ? '▾ Hide'
      : clock.live
        ? '▴ Live'
        : clock.playing
          ? `▴ Replay ${clock.speed}x`
          : '▴ Replay paused';
  }
  function setFold(f: boolean): void {
    folded = f;
    dock.classList.toggle('yd-folded', f);
    fold.setAttribute('aria-expanded', String(!f));
    foldText();
    ctl.onLayout();
  }
  function setAside(on: boolean): void {
    if (on === aside) return;
    aside = on;
    dock.classList.toggle('yd-aside', on);
    fold.setAttribute('aria-expanded', String(!on && !folded));
    foldText();
    ctl.onLayout();
  }
  function setMore(m: boolean): void {
    more = m;
    dock.classList.toggle('yd-more-open', m);
    moreBtn.setAttribute('aria-expanded', String(m));
    moreBtn.textContent = m ? '▾' : '▴';
    ctl.onLayout();
  }
  // The small button of an aside bar opens it over the document, as the visitor asks.
  fold.onclick = () => (aside ? setAside(false) : setFold(!folded));
  moreBtn.onclick = () => setMore(!more);

  // ---------------------------------------------------------------- the controls
  play.onclick = () => {
    if (clock.live) ctl.toReplay((c) => c.play());
    else clock.toggle();
  };
  liveBtn.onclick = () => ctl.live();
  $('.yd-arrival-skip').onclick = () => ctl.live();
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
  picker.onchange = () => {
    if (picker.value) ctl.pick(picker.value);
  };
  jumpsEl.onclick = (ev) => {
    const b = (ev.target as Element | null)?.closest<HTMLButtonElement>('[data-jump]');
    const m = b ? jumps[Number(b.dataset.jump)] : undefined;
    if (m) ctl.jump(m.s);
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
    const dir = ev.key === 'ArrowRight' ? 1 : -1;
    if (clock.live) ctl.toReplay((c) => c.step(dir));
    else clock.step(dir);
  });

  // ---------------------------------------------------------------- drawing
  let rows: SessionRow[] = [];
  const optionText = (r: SessionRow): string => {
    const word = r.settled ? '' : ctl.word(r.session);
    return word ? `${fmtSession(r.session)} (${word})` : fmtSession(r.session);
  };
  /** Builds the picker's options when the list of sessions changes; else updates the words. */
  function drawSessions(): void {
    const newest = [...rows].reverse();
    const key = newest.map((r) => r.session).join(' ');
    if (picker.dataset.key !== key) {
      picker.dataset.key = key;
      picker.replaceChildren();
      for (const r of newest.slice(0, SESSION_FIRST))
        picker.append(new Option(optionText(r), r.session));
      const earlier = newest.slice(SESSION_FIRST);
      if (earlier.length) {
        const group = document.createElement('optgroup');
        group.label = 'Earlier';
        for (const r of earlier) group.append(new Option(optionText(r), r.session));
        picker.append(group);
      }
    } else {
      for (const opt of picker.options) {
        const r = rows.find((x) => x.session === opt.value);
        const text = r ? optionText(r) : opt.text;
        if (opt.text !== text) opt.text = text;
      }
    }
    picker.value = rows.some((r) => r.session === session) ? (session ?? '') : '';
  }

  function drawStory(): void {
    const list = story && story.duration > 0 ? story.marks : [];
    const key = list.map(markKey).join(',');
    if (key === marksKey) return;
    marksKey = key;
    marks.replaceChildren();
    jumpsEl.replaceChildren();
    jumps = [];
    if (!story || !list.length) return;
    const d = story.duration;
    let lastBeat = -1;
    let pushed = false;
    for (const m of list) {
      const i = document.createElement('i');
      i.className = `yd-rp-mark yd-mk-${m.moment.kind}`;
      i.style.left = `${((m.s / d) * 100).toFixed(3)}%`;
      i.title = `${fmtET(m.at)}, ${m.label}`;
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
      b.className = `yd-btn yd-mo yd-mk-${m.moment.kind}`;
      b.dataset.jump = String(n);
      const t = document.createElement('b');
      t.textContent = fmtET(m.at);
      b.append(t, `, ${JUMP_WORD[m.moment.kind]}`);
      jumpsEl.append(b);
    }
    track.setAttribute('aria-valuemax', d.toFixed(1));
  }

  let lastMinute = NaN;
  let lastWallMinute = NaN;
  let lastKey = '';
  let lastThumb = '';
  function update(): void {
    foldText();
    // Live: the wall clock, so the label is right in the frame that the clock goes live.
    const t = clock.live ? ctl.now() : clock.t;
    const s = story ? (clock.live ? story.toStory(t) : (clock.s ?? 0)) : 0;
    const shown = story && story.duration > 0 ? Math.min(story.duration, Math.max(0, s)) : 0;
    const pos =
      story && story.duration > 0 ? `${((shown / story.duration) * 100).toFixed(2)}%` : '0%';
    if (pos !== lastThumb) thumb.style.left = lastThumb = pos;
    // The time label and the slider's value change by the minute in view.
    const minute = Math.floor(t / 60e3);
    if (minute !== lastMinute) {
      lastMinute = minute;
      const label = `${fmtETDay(t)}, ${fmtET(t)}`;
      time.textContent = label;
      track.setAttribute('aria-valuenow', shown.toFixed(1));
      track.setAttribute('aria-valuetext', label);
    }
    // The words of the picker follow the wall clock, by its minute.
    const wallMinute = Math.floor(ctl.now() / 60e3);
    if (wallMinute !== lastWallMinute) {
      lastWallMinute = wallMinute;
      drawSessions();
    }
    const key = `${clock.playing}|${clock.speed}|${clock.live}|${session}`;
    if (key === lastKey) return;
    lastKey = key;
    play.textContent = clock.playing && !clock.live ? '❚❚' : '▶';
    play.setAttribute('aria-label', clock.playing && !clock.live ? 'Pause' : 'Play');
    for (const b of speedBtns) {
      b.classList.toggle('yd-on', !clock.live && Number(b.dataset.speed) === clock.speed);
    }
    liveBtn.classList.toggle('yd-on', clock.live);
    state.textContent = clock.live ? 'Live' : 'Replay';
    state.classList.toggle('yd-live', clock.live);
    openBtn.disabled = session === null;
    picker.value = rows.some((r) => r.session === session) ? (session ?? '') : '';
  }

  const off = clock.onChange(() => update());
  dock.classList.toggle('yd-folded', folded);
  fold.setAttribute('aria-expanded', String(!folded));
  update();

  return {
    dock,
    setSessions(next) {
      rows = next.filter((r) => r.day_file || r.decided);
      drawSessions();
      lastKey = '';
    },
    setStory(next, s) {
      if (next === session && s === story) return;
      session = next;
      story = s;
      drawStory();
      lastKey = '';
      lastThumb = '';
      lastMinute = NaN;
    },
    setArrival(text) {
      arrival.hidden = text === null;
      if (text !== null) arrivalLabel.textContent = text;
      dock.classList.toggle('yd-arriving', text !== null);
      // The second row shows during the arrival, and closes when it ends.
      setMore(text !== null);
    },
    setNote(text) {
      note.hidden = text === null;
      note.textContent = text ?? '';
      if (text !== null && !more) setMore(true);
      else ctl.onLayout();
    },
    setCaption(text) {
      if (caption.textContent !== text) caption.textContent = text;
    },
    setAside,
    update,
    destroy() {
      off();
      dock.remove();
    },
  };
}
