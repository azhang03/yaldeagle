// The texts of numbers, money, dates, and New York times of the YALDAWN view. Pure functions:
// the page shows each number as the feed gives it, so these only choose digits and signs.
// A missing value (null) is a dash, never zero. No DOM and no Three.js.

/** The text of a missing value. */
export const DASH = '–';
/** The true minus sign. */
export const MINUS = '\u2212';

const MS_MIN = 60e3;
const MS_HOUR = 3600e3;
const MS_DAY = 864e5;

/** A value the page can show: not null and finite. Each other value shows as a dash. */
const shown = (x: number | null): x is number => x !== null && Number.isFinite(x);

/**
 * A number with `digits` digits, a true minus sign, and (with `plus`) a plus sign for a value
 * above zero. It rounds the decimal value, so a tie at 5 rounds away from zero (0.25 is 0.3). A
 * value that rounds to zero has no sign.
 */
function signed(x: number, digits: number, plus: boolean, group = false): string {
  const scale = 10 ** digits;
  const abs = Math.round(Number((Math.abs(x) * scale).toPrecision(12))) / scale;
  const text = group
    ? abs.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
    : abs.toFixed(digits);
  if (abs === 0) return text;
  return (x < 0 ? MINUS : plus ? '+' : '') + text;
}

/** A value in bp: "+67.0 bp", "−25.5 bp", "+1,035.1 bp". */
export function fmtBp(bp: number | null, digits = 1): string {
  return shown(bp) ? `${signed(bp, digits, true, true)} bp` : DASH;
}

/** A fraction return in bp: 0.0067 is "+67.0 bp". */
export function fmtFracBp(x: number | null, digits = 1): string {
  return shown(x) ? fmtBp(x * 1e4, digits) : DASH;
}

/** A fraction return as a percent with its sign: 0.0067 is "+0.67%". */
export function fmtPct(x: number | null, digits = 2): string {
  return shown(x) ? `${signed(x * 100, digits, true)}%` : DASH;
}

/** A share as a percent: 0.968 is "96.8%". */
export function fmtShare(x: number | null, digits = 1): string {
  return shown(x) ? `${signed(x * 100, digits, false)}%` : DASH;
}

/** Money: "$954.56", "$1,000.00", "−$4.20". With `signed`, a gain is "+$4.20". */
export function fmtUsd(x: number | null, opts: { digits?: number; signed?: boolean } = {}): string {
  if (!shown(x)) return DASH;
  const text = signed(x, opts.digits ?? 2, opts.signed ?? false, true);
  const sign = text.startsWith(MINUS) || text.startsWith('+') ? text.slice(0, 1) : '';
  return `${sign}$${text.slice(sign.length)}`;
}

/** A price of a fill or a mark, with the feed's 4 digits less the trailing zeros, but at least 2: "$233.42", "$12.3456". */
export function fmtPrice(x: number | null): string {
  return fmtUsd(x, { digits: 4 }).replace(/(\.\d{2}\d*?)0+$/, '$1');
}

/** A t: "−1.77", "0.70". */
export function fmtT(t: number | null): string {
  return shown(t) ? signed(t, 2, false) : DASH;
}

/** A count of days: "10 days", "1 day". */
export function fmtDays(n: number | null): string {
  return shown(n) ? `${n} ${n === 1 ? 'day' : 'days'}` : DASH;
}

const ET_TIME = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const ET_DAY = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

/** The New York time of a UTC time in ms: "10:30 ET". */
export function fmtET(utcMs: number): string {
  return shown(utcMs) ? `${ET_TIME.format(utcMs)} ET` : DASH;
}

/** The New York day of a UTC time in ms: "Fri 27 Nov". */
export function fmtETDay(utcMs: number): string {
  if (!shown(utcMs)) return DASH;
  const parts = ET_DAY.formatToParts(utcMs);
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? '';
  return `${part('weekday')} ${part('day')} ${part('month')}`;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A session date as a day: "2026-11-27" is "Fri 27 Nov". A date is a day, so no zone applies. */
export function fmtSession(session: string | null): string {
  const m = session === null ? null : /^(\d{4})-(\d{2})-(\d{2})$/.exec(session);
  if (!m) return session ?? DASH;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return `${WEEKDAYS[d.getUTCDay()] ?? ''} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()] ?? ''}`;
}

/** The age of the feed: "just now", "12 min ago", "3 h ago", "2 days ago". */
export function fmtAge(ms: number): string {
  if (!shown(ms)) return DASH;
  if (ms < MS_MIN) return 'just now';
  if (ms < MS_HOUR) return `${Math.floor(ms / MS_MIN)} min ago`;
  if (ms < 2 * MS_DAY) return `${Math.floor(ms / MS_HOUR)} h ago`;
  return `${Math.floor(ms / MS_DAY)} days ago`;
}
