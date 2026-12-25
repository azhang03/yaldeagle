// The status pill: the time that the page plays, and how fresh it is. Style: hud.css.
// All times of the HUD are the visitor's own time.
import './hud.css';
import { LIVE_DELAY_MS } from '../data/model';
import { wallNow } from '../now';

export type StatusKind = 'connecting' | 'empty' | 'offline' | 'live' | 'stale' | 'replay';

export interface Status {
  readonly kind: StatusKind;
  /** The play time, or null when there is no data. */
  readonly t: number | null;
  /** `stale`: the time of the last news. */
  readonly since: number | null;
  readonly recordingSince: number | null;
}

/** `05:12`, or `05:12:07` with seconds, in the visitor's time. */
export const clockWords = (t: number, seconds = false): string =>
  new Date(t).toLocaleTimeString('en-US', {
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
    ...(seconds ? { second: '2-digit' } : {}),
  });
/** `Dec 23`, in the visitor's time. */
export const dayWord = (t: number): string =>
  new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
/** `05:12` when it is on the same day as `ref`, else `Dec 23, 05:12`. */
export const whenWords = (t: number, ref: number): string =>
  dayWord(t) === dayWord(ref) ? clockWords(t) : `${dayWord(t)}, ${clockWords(t)}`;

/** `12 minutes ago`, `3 hours ago`, `2 days ago`. It rounds down. */
export function agoWords(span: number): string {
  const min = Math.floor(span / 60e3);
  const [n, unit] =
    min < 60
      ? [min, 'minute']
      : min < 48 * 60
        ? [Math.floor(min / 60), 'hour']
        : [Math.floor(min / 1440), 'day'];
  return n < 1 ? 'just now' : `${n} ${unit}${n === 1 ? '' : 's'} ago`;
}

/** The big words and the small words of the pill. */
export function statusWords(s: Status, now: number): { big: string; small: string } {
  const t = s.t === null ? '–' : clockWords(s.t, true);
  switch (s.kind) {
    case 'connecting':
      return { big: 'Connecting', small: 'Calling the plane' };
    case 'empty':
      return { big: 'No signal yet', small: 'The plane has not called' };
    case 'offline':
      return { big: 'No connection', small: 'Trying again each minute' };
    case 'live':
      // When no new file comes, the play time stands still and falls back further.
      return {
        big: t,
        small: `Live, ${Math.round(Math.max(LIVE_DELAY_MS, now - (s.t ?? now)) / 60e3)} minutes behind`,
      };
    case 'stale':
      return s.since === null
        ? { big: 'No news', small: 'Not known since when' }
        : { big: `No news since ${whenWords(s.since, now)}`, small: agoWords(now - s.since) };
    case 'replay':
      return { big: s.t === null ? t : `${dayWord(s.t)}, ${t}`, small: 'Replay' };
  }
}

export function createStatus(host: HTMLElement): {
  root: HTMLElement;
  update(s: Status): void;
} {
  const root = document.createElement('div');
  root.className = 'ya-pill ya-dark';
  const big = document.createElement('b');
  const small = document.createElement('span');
  const extra = document.createElement('span');
  extra.className = 'ya-pill-rec';
  small.setAttribute('role', 'status');
  root.append(big, small, extra);
  host.append(root);

  const put = (e: HTMLElement, text: string): void => {
    if (e.textContent !== text) e.textContent = text;
  };
  let second = NaN;
  let lastKey = '';
  return {
    root,
    update(s) {
      // The words change with the second at most.
      const now = wallNow();
      const sec = Math.floor((s.t ?? now) / 1000);
      const key = `${s.kind}|${s.since}|${s.recordingSince}|${Math.floor(now / 60e3)}`;
      if (sec === second && key === lastKey) return;
      second = sec;
      if (key !== lastKey) {
        lastKey = key;
        root.dataset.kind = s.kind;
        // In the first day of the record, the page says how short the record is.
        const rec = s.recordingSince;
        const fresh = rec !== null && s.t !== null && now - rec < 864e5;
        put(extra, fresh ? `Recording since ${whenWords(rec, now)}` : '');
        extra.hidden = !fresh;
      }
      const words = statusWords(s, now);
      put(big, words.big);
      put(small, words.small);
    },
  };
}
