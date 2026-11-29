// The text of the HUD's record cards: the read card, the status line, and the list of the menu
// "The record". Pure functions of the feed and the scene, so the tests can read them.
import type { LiveFile } from '../data/contract';
import type { FeedStatus } from '../data/feed';
import { DASH, fmtAge, fmtBp, fmtET, fmtETDay, fmtSession, fmtT, fmtUsd } from '../data/format';
import type { Scene } from '../data/model';
import { signWords } from '../pages/read';
import { staleText, type PageTarget, type StaleInfo } from '../pages/shell';
import type { LandmarkId } from '../scene/set';

export const WAITING_LINE = 'Reading the record.';
export const EMPTY_LINE = 'No record yet.';
export const OFFLINE_LINE = 'The record could not be loaded.';

/** The read card: two short lines. A folded card on a phone shows the first one. */
export interface ReadCard {
  lines: string[];
  /** False when there is no record to open (the card is a plain note then). */
  opens: boolean;
}

const note = (line: string): ReadCard => ({ lines: [line], opens: false });

/** The read card when the feed has no record in memory: waiting, empty, or not reached. */
export function noRecordCard(status: FeedStatus): ReadCard {
  if (status === 'empty') return note(EMPTY_LINE);
  if (status === 'offline') return note(OFFLINE_LINE);
  return note(WAITING_LINE);
}

/**
 * The read card from live.json, or from the scene at the clock's time when there is one:
 * "R: 10 of 20 scored days. t −1.77, the read needs 2.54." and "R20 net −$27.71, hedged
 * −200.2 bp: below zero. Next read Fri 11 Dec." The net has its hedged total beside it.
 */
export function readCard(live: LiveFile, scene: Scene | null): ReadCard {
  const r = live.read;
  const s = scene?.read ?? null;
  const days = s ? s.scored_days : r.scored_days;
  const t = s ? s.t : r.t;
  const nextDay = s ? (s.next?.day ?? null) : r.next_read_day;
  const nextDate = s ? (s.next?.date ?? null) : r.next_read_date;
  const threshold = s ? (s.next?.threshold ?? null) : r.next_threshold;
  const cashArm = r.cash_check_arm;
  const net = s ? s.cash_check_net_usd : r.cash_check_net_usd;
  let hedgedBp: number | null;
  if (scene) {
    const a = scene.arms.find((x) => x.arm === cashArm);
    hedgedBp = a?.total_hedged == null ? null : a.total_hedged * 1e4;
  } else hedgedBp = live.arms.find((x) => x.arm === cashArm)?.total_hedged_bp ?? null;

  const n = days === null ? DASH : String(days);
  const first =
    nextDay === null
      ? `${r.arm}: ${n} scored days. t ${fmtT(t)}. All four reads are done.`
      : `${r.arm}: ${n} of ${nextDay} scored days. t ${fmtT(t)}${threshold === null ? '.' : `, the read needs ${fmtT(threshold)}.`}`;
  const next = nextDay !== null && nextDate ? ` Next read ${fmtSession(nextDate)}.` : '';
  const second = `${cashArm} net ${fmtUsd(net, { signed: true })}, hedged ${fmtBp(hedgedBp)}: ${signWords(net)}.${next}`;
  return { lines: [first, second], opens: true };
}

/**
 * The line at the top of the card in a replay. It does not repeat the time: a fast replay
 * would make a second clock lag the bar's.
 */
export const REPLAY_LINE = 'Replay: the numbers are as of the time in the bar below.';
/** The same on a phone. */
export const REPLAY_LINE_SHORT = "Replay: as of the bar's time.";

/** The legend of the glow. */
export const GLOW_LINE = 'A glow marks an arm with a hedged total above zero.';

/** The name tag of each landmark: its name, and what it opens. */
export const LANDMARK_TAGS: Readonly<Record<LandmarkId, { name: string; sub: string }>> = {
  treasury: { name: 'Treasury', sub: 'closed trades' },
  stele: { name: 'Stele', sub: 'about' },
  hearth: { name: 'Hearth', sub: 'health' },
};

/** The status line's facts. */
export interface StatusCard {
  /** "Settled to Fri 27 Nov. Mon 30 Nov is next: 7 of 7 decisions are in." Null in a replay. */
  sessions: string | null;
  /** "Feed updated 04:17 ET, Sun 29 Nov, 1 h ago." */
  feed: string;
  /** The stale mark, or null. */
  stale: string | null;
}

/**
 * The state of the newest session in the bar picker's words (`sessionWord` of day.ts: 'next',
 * 'open', 'closed, not settled', or '' when no source knows it).
 */
export function sessionLine(session: string, word: string, pushed: number, total: number): string {
  const day = fmtSession(session);
  if (word === 'open') return `${day} is open: the results come with the settle.`;
  if (word.startsWith('closed')) return `${day} is closed and not settled yet.`;
  return `${day} is next: ${pushed} of ${total} ${total === 1 ? 'decision is' : 'decisions are'} in.`;
}

/**
 * The status line. `word` is the state of `live.next_session` by the wall clock. `sealed` is
 * the count of decisions in at the clock's time for it, or null to count the pushes in
 * live.json. In a replay (`replay`) the sessions part hides, because it tells today's state;
 * the feed's time stays.
 */
export function statusCard(
  live: LiveFile,
  status: FeedStatus,
  stale: StaleInfo,
  nowMs: number,
  opts: { word?: string; sealed?: number | null; replay?: boolean } = {},
): StatusCard {
  const total = live.arms.length;
  const pushed =
    opts.sealed ??
    live.arms.filter((a) => a.next_decision.session === live.next_session && a.next_decision.pushed)
      .length;
  const last = live.last_settled_session
    ? `Settled to ${fmtSession(live.last_settled_session)}.`
    : 'No session is settled yet.';
  const sessions = opts.replay
    ? null
    : `${last} ${sessionLine(live.next_session, opts.word ?? '', pushed, total)}`;
  const at = Date.parse(live.built_at);
  const feed = Number.isFinite(at)
    ? `Feed updated ${fmtET(at)}, ${fmtETDay(at)}, ${fmtAge(Math.max(0, nowMs - at))}.`
    : 'The feed gives no time of its last update.';
  let mark = staleText(stale);
  if (status === 'offline')
    mark = `The feed could not be reached. ${mark ?? 'These numbers are from the last update.'}`;
  return { sessions, feed, stale: mark };
}

/** One entry of the menu "The record". */
export interface MenuItem {
  label: string;
  /** A small second word: the figure, or the state of a session. */
  sub?: string;
  target: PageTarget;
}

export interface MenuGroup {
  title: string;
  items: MenuItem[];
  /** More entries, shown with a button "Older". */
  more?: MenuItem[];
}

/** How many of the newest sessions and reviews show before "Older". */
export const MENU_NEWEST = 5;

/**
 * The menu "The record". With no record, only "About". `figureName` names the figure of an arm.
 * The arms keep the feed's order.
 */
export function menuGroups(
  live: LiveFile | null,
  figureName: (arm: string) => string | null,
): MenuGroup[] {
  const about: MenuItem = { label: 'About this page', target: { page: 'about' } };
  if (!live) return [{ title: 'The record', items: [about] }];
  const arms: MenuItem[] = live.arms.map((a) => {
    const name = figureName(a.arm);
    return { label: a.arm, ...(name ? { sub: name } : {}), target: { page: 'arm', arm: a.arm } };
  });
  const sessions: MenuItem[] = live.sessions
    .filter((s) => s.day_file)
    .map((s) => s.session)
    .sort()
    .reverse()
    .map((session) => {
      const row = live.sessions.find((s) => s.session === session);
      return {
        label: `${fmtSession(session)} ${session.slice(0, 4)}`,
        sub: row?.settled ? 'settled' : row?.decided ? 'decided' : 'open',
        target: { page: 'session', session },
      };
    });
  const reviews: MenuItem[] = [...new Set(live.reviews.map((r) => r.session))]
    .sort()
    .reverse()
    .map((session) => ({
      label: `Week to ${fmtSession(session)} ${session.slice(0, 4)}`,
      target: { page: 'review', session },
    }));
  const split = (items: MenuItem[]): { items: MenuItem[]; more?: MenuItem[] } =>
    items.length > MENU_NEWEST
      ? { items: items.slice(0, MENU_NEWEST), more: items.slice(MENU_NEWEST) }
      : { items };
  const groups: MenuGroup[] = [
    {
      title: 'The record',
      items: [
        { label: 'Overview', target: { page: 'overview' } },
        { label: 'The read', sub: 'Themis', target: { page: 'read' } },
        { label: 'The random books', sub: 'Tyche', target: { page: 'random' } },
      ],
    },
    { title: 'The arms', items: arms },
  ];
  if (sessions.length) groups.push({ title: 'Sessions', ...split(sessions) });
  groups.push({
    title: 'Across the days',
    items: [
      { label: 'Closed trades', target: { page: 'trades' } },
      { label: 'Arm against arm', target: { page: 'compare' } },
    ],
  });
  if (reviews.length) groups.push({ title: 'Weekly reviews', ...split(reviews) });
  groups.push({
    title: 'The desk',
    items: [{ label: 'Health of the record', target: { page: 'health' } }, about],
  });
  return groups;
}

/** The fact line of an arm's tag: its hedged total. */
export function tagFact(totalHedgedBp: number | null): string | null {
  return totalHedgedBp === null ? null : `hedged ${fmtBp(totalHedgedBp)}`;
}

/**
 * Reads `?page=<id>[:<arm or session>]`: `arm:R`, `session:2026-11-27`, `review:2026-11-27`, or
 * a page id. Null for no option or an unknown page.
 */
export function parsePage(v: string | null): PageTarget | null {
  if (!v) return null;
  const i = v.indexOf(':');
  const page = i < 0 ? v : v.slice(0, i);
  const key = i < 0 ? '' : v.slice(i + 1);
  switch (page) {
    case 'arm':
      return key ? { page, arm: key } : null;
    case 'session':
    case 'review':
      return /^\d{4}-\d{2}-\d{2}$/.test(key) ? { page, session: key } : null;
    case 'overview':
    case 'read':
    case 'random':
    case 'trades':
    case 'compare':
    case 'health':
    case 'about':
      return { page };
    default:
      return null;
  }
}
