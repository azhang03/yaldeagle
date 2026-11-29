// The public files of the YALDAWN feed, schema 1. YALDAWN's build (`yaldawn feed build`) writes
// them and uploads them to the store under `yaldawn/`. The page only reads them. The field
// reference is FEED.md of the YALDAWN docs.
//
// Each type holds only the keys that the view uses, with the feed's key names. A value that the
// feed can write as null is `T | null`. A key that the view does not know is ignored. Each file
// kind has one guard. A file that fails its guard counts as missing.

export const SCHEMA = 1;
export const TRACK = 'yaldawn';

/** Keys that each file has. `built_at` changes only when the content of the file changes. */
export interface FileHead {
  schema: 1;
  track: 'yaldawn';
  built_at: string;
}

// ------------------------------------------------------------------ live.json

export interface SessionRow {
  session: string;
  /** A decision for the session is pushed. */
  decided: boolean;
  settled: boolean;
  /** A `days/` file exists. */
  day_file: boolean;
}

export interface MonthRow {
  month: string;
  trades: number;
}

export interface ReviewRow {
  session: string;
  arm: string;
}

export interface NextDecision {
  session: string;
  decision_arm: string;
  pushed: boolean;
  pushed_at: string | null;
  deadline: string | null;
  on_time: boolean | null;
}

/** The numbers of the table of page A. Each number is null before the arm's first score. */
export interface ArmNumbers {
  arm: string;
  /** What the arm is. Null for an arm with no text row in the feed's code. */
  text: string | null;
  /** What the difference to R measures. Null for R and for an arm with no text row. */
  compare_text: string | null;
  /** `research` or `code`. Null for an arm that the feed's code does not know. */
  built_by: string | null;
  first_scored_day: string | null;
  /** The arm whose decision feeds this arm (`R` for R20 and R-late). */
  decision_arm: string;
  /** The session of the newest score file. */
  through: string | null;
  scored_days: number | null;
  nav: number | null;
  nav_session: string | null;
  total_net_bp: number | null;
  total_hedged_bp: number | null;
  mean_bp: number | null;
  /** Null below 2 scored days. */
  t: number | null;
  c_rand_p: number | null;
  hit_rate: number | null;
  mean_in_stocks: number | null;
}

export interface LiveArm extends ArmNumbers {
  next_decision: NextDecision;
}

/** R against the next read, and R20's net (condition 2). */
export interface ReadNow {
  arm: string;
  scored_days: number | null;
  through: string | null;
  t: number | null;
  /** The next read: null after the last one. */
  next_read_day: number | null;
  days_to_next_read: number | null;
  next_read_date: string | null;
  next_threshold: number | null;
  cash_check_arm: string;
  cash_check_nav: number | null;
  cash_check_net_usd: number | null;
  cash_check_net_return: number | null;
  cash_check_session: string | null;
}

/** One of the four reads. `r_t`, `r20_net`, and `passed` are null before the read. */
export interface Read {
  day: number;
  date: string | null;
  threshold: number;
  r_t: number | null;
  r20_net: number | null;
  /** The scorer's verdict. It can stay null after a read when the scorer had no R20 NAV. */
  passed: boolean | null;
}

export interface CalendarRow {
  session: string;
  open_at: string;
  close_at: string;
  half_day: boolean;
}

export interface LiveFile extends FileHead {
  last_settled_session: string | null;
  next_session: string;
  first_scored_day: string;
  sessions: SessionRow[];
  months: MonthRow[];
  reviews: ReviewRow[];
  arms: LiveArm[];
  read: ReadNow;
  reads: Read[];
  /** The next 10 sessions from `next_session`. */
  calendar: CalendarRow[];
}

// ------------------------------------------------------------------ arms/<arm>.json

/** The 12 parts of the hedge, fractions of the book. Their sum is `hedge_return`. */
export interface HedgeParts {
  fund_mkt: number;
  fund_sector: number;
  fund_size: number;
  fund_mom: number;
  fund_value: number;
  xs_level: number;
  xs_sector: number;
  size: number;
  size2: number;
  mom: number;
  rev: number;
  vol: number;
}

/** The sum of each part in bp, and `residual` (the hedged total). */
export interface SplitBp extends HedgeParts {
  residual: number;
}

export interface TotalsBp {
  net: number;
  hedge: number;
  hedged_net: number;
  bench_universe: number;
  bench_spy: number;
  bench_cash: number;
  timing: number;
}

/** One settled session of an arm. A key is null when its source (score or NAV row) is missing. */
export interface ArmDay {
  session: string;
  net_return: number | null;
  hedge_return: number | null;
  hedged_return: number | null;
  parts: HedgeParts | null;
  bench_universe: number | null;
  bench_spy: number | null;
  positions: number | null;
  in_stocks: number | null;
  turnover: number | null;
  cost_spread_bp: number | null;
  cost_fees_bp: number | null;
  fees_usd: number | null;
  fills: number | null;
  misses: number | null;
  nav: number | null;
  /** As of this session, from the score file of this session. */
  scored_days: number | null;
  mean_bp: number | null;
  t: number | null;
  c_rand_p: number | null;
}

/** A score group: the position rows by edge class or by length of hold. */
export interface GroupRow {
  label: string;
  rows: number;
  hedged_net_bp: number;
  mean_row_bp: number | null;
  hit_rate: number | null;
}

export interface OpenPosition {
  symbol: string;
  qty: number;
  value: number | null;
  weight: number | null;
  entry_session: string;
  entry_price: number;
  mark: number | null;
  mark_session: string | null;
  price_return_since_entry: number | null;
  exit_session: string | null;
  exit_time_et: string | null;
  edge_class: string | null;
  thesis: string | null;
}

/** A bin holds `low_bp <= x < high_bp`. The first bin has no low end, the last no high end. */
export interface HistogramBin {
  low_bp: number | null;
  high_bp: number | null;
  count: number;
}

export interface Histogram {
  edges_bp: number[];
  bins: HistogramBin[];
  trades: number;
  /** Closed trades with no hedged return. */
  missing: number;
}

/** The score keys of an arm file are null before the arm's first score. */
export interface ArmFile extends FileHead, ArmNumbers {
  newest_decision_session: string | null;
  sd_bp: number | null;
  /** The 95% lower bound. Null before day 10. */
  cs_lower_bp: number | null;
  average_win_bp: number | null;
  average_loss_bp: number | null;
  turnover_mean: number | null;
  cost_spread_bp_total: number | null;
  cost_fees_bp_total: number | null;
  fees_usd_total: number;
  totals_bp: TotalsBp | null;
  split_bp: SplitBp | null;
  days: ArmDay[];
  by_edge_class: GroupRow[];
  by_hold: GroupRow[];
  open_positions: OpenPosition[];
  closed_trades: number;
  histogram: Histogram;
}

// ------------------------------------------------------------------ days/<session>.json

export interface Slot {
  /** The menu label: "10:30", "14:00", "15:50", "15:58". It stays the same on a half day. */
  slot_et: string;
  /** The real time of the slot. */
  at: string;
}

export type CandidateAction =
  'open_long' | 'hold' | 'close' | 'reject' | 'watch_short' | 'no_reliable_evidence';

export interface Candidate {
  rank: number | null;
  symbol: string;
  /** One of `CandidateAction`, or a new word that the view shows as it is. */
  action: string;
  edge_class: string | null;
  thesis: string | null;
  entry_time_et: string | null;
  exit_session: string | null;
  exit_time_et: string | null;
  exit_conditions: string[];
  /** The reason of a reject. */
  abstain_reason: string | null;
}

export interface Source {
  source_id: string;
  /** Null for an item of the packet's news feed (a licensed headline). */
  title: string | null;
  /** Null when it fails the store's text rules. */
  url: string | null;
  published_at: string | null;
}

export interface RunFacts {
  model_id: string | null;
  duration_s: number | null;
  turns: number | null;
  /** API-equivalent cost. The runs are on a subscription. */
  cost_usd: number | null;
}

export interface Verdict {
  symbol: string;
  /** `keep`, `cut`, or `veto`. */
  verdict: string;
  /** Only a veto has a reason in the record. */
  reason: string | null;
}

/** A code arm's line. A null weight moves the exit of a held name. Weight 0 closes it. */
export interface CodeLine {
  symbol: string;
  weight: number | null;
  entry_time_et: string | null;
  exit_session: string | null;
  exit_time_et: string | null;
}

/**
 * One arm's decision for the session. The receipt keys are null with no receipt. The keys after
 * `lines` are in the blocks of research arms only; a block of a code arm does not have them.
 */
export interface DecisionBlock {
  arm: string;
  text: string | null;
  compare_text: string | null;
  built_by: string | null;
  decision_arm: string;
  /** On time and the hash in meta and receipt. Null for a code arm with no source decision. */
  counts: boolean | null;
  pushed_at: string | null;
  deadline: string | null;
  on_time: boolean | null;
  commit: string | null;
  /** Code arms only. Null for a research arm. */
  lines: CodeLine[] | null;
  book_note?: string | null;
  cash_fraction?: number;
  abstained?: boolean;
  abstain_reason?: string | null;
  candidates?: Candidate[];
  sources?: Source[];
  run?: RunFacts;
  /** A critic arm only. Null for other research arms. */
  verdicts?: Verdict[] | null;
}

export interface Fill {
  /** The slot that filled. */
  slot_et: string;
  /** The slot of the order. `slot_et` is later after a roll. */
  intent_slot_et: string;
  at: string | null;
  side: string;
  symbol: string;
  price: number;
  qty: number;
  usd: number;
}

export interface Miss {
  /** The last slot tried. */
  slot_et: string;
  intent_slot_et: string;
  side: string;
  symbol: string;
  reason: string | null;
}

export interface ResultBlock {
  arm: string;
  fills: Fill[];
  misses: Miss[];
  net_return: number;
  hedge_return: number | null;
  hedged_return: number | null;
  nav: number;
  in_stocks: number;
}

/** A failed or skipped step of the settle of the session or of a decide for it. */
export interface Step {
  stage: string;
  step: string;
  arm: string | null;
  outcome: string;
  detail: string | null;
  at: string;
}

export interface DayFile extends FileHead {
  session: string;
  /** True when each arm in force has a NAV row. A complete file does not change again. */
  complete: boolean;
  open_at: string;
  close_at: string;
  half_day: boolean;
  slots: Slot[];
  /** 09:00 ET of the session. */
  deadline: string;
  settled_at: string | null;
  decisions: DecisionBlock[];
  /** Empty before the settle. */
  results: ResultBlock[];
  steps: Step[];
}

// ------------------------------------------------------------------ trades/<YYYY-MM>.json

export interface Trade {
  arm: string;
  symbol: string;
  entry_session: string;
  entry_price: number;
  entry_usd: number;
  exit_session: string;
  exit_price: number;
  exit_usd: number;
  sessions_held: number | null;
  net_usd: number;
  net_return: number;
  hedged_return: number | null;
  hedged_return_bp: number | null;
  edge_class: string | null;
  thesis: string | null;
  ended_by: string | null;
}

export interface TradesFile extends FileHead {
  month: string;
  trades: Trade[];
}

// ------------------------------------------------------------------ compare.json

export interface CompareDay {
  session: string;
  hedged_return: number;
  r_hedged_return: number;
  /** The arm less R. */
  difference: number;
}

/** Each total is null with no shared day. */
export interface CompareArm {
  arm: string;
  compare_text: string | null;
  shared_days: number;
  first_shared: string | null;
  total_hedged_bp: number | null;
  r_total_hedged_bp: number | null;
  difference_bp: number | null;
  mean_in_stocks: number | null;
  r_mean_in_stocks: number | null;
  days: CompareDay[];
}

export interface CompareFile extends FileHead {
  base_arm: string;
  arms: CompareArm[];
}

// ------------------------------------------------------------------ reviews/<session>.json

export type ReviewEntry = '1030' | '1558';
export type ReviewHorizon = 1 | 3 | 5;
export type ReviewReturnKey = `${'raw' | 'hedged'}_return_${ReviewEntry}_h${ReviewHorizon}_bp`;

/** Bought less rejected, hedged. A t needs 5 rows, else it is null. */
export interface ReviewGap {
  entry_time_et: string;
  horizon: number;
  bought_rows: number;
  bought_mean_bp: number | null;
  bought_t: number | null;
  rejected_rows: number;
  rejected_mean_bp: number | null;
  rejected_t: number | null;
  gap_bp: number | null;
}

export interface ReviewGroup {
  group: string;
  entry_time_et: string;
  horizon: number;
  rows: number;
  mean_bp: number | null;
  t: number | null;
  share_positive: number | null;
}

/** One name of the review's week. A return is null when its exit is after the review. */
export type ReviewName = {
  session: string;
  symbol: string;
  action: string;
  group: string;
  edge_class: string | null;
  rank: number | null;
  thesis: string | null;
  reason: string | null;
  hedge_flag: boolean;
} & Record<ReviewReturnKey, number | null>;

export interface ReviewFile extends FileHead {
  /** The last session of the review. */
  session: string;
  arm: string;
  first_session: string | null;
  decision_sessions: number;
  rows: number;
  week_sessions: string[];
  gaps: ReviewGap[];
  groups: ReviewGroup[];
  names: ReviewName[];
}

// ------------------------------------------------------------------ health.json

export interface HealthRun {
  started_at: string;
  ended_at: string;
  steps: number;
  failed: number;
  skipped: number;
}

export interface HealthDecision {
  arm: string;
  pushed_at: string | null;
  on_time: boolean | null;
}

export interface HealthSession {
  session: string;
  settled: boolean;
  runs: HealthRun[];
  decisions: HealthDecision[];
  /** Sums over the arms. Null before a NAV row of the session. */
  fills: number | null;
  misses: number | null;
  failed_steps: Step[];
}

export interface HedgeCheck {
  arm: string;
  used: boolean;
  rows: number;
  max_gap_bp: number | null;
  problem: string | null;
}

export interface TextCheck {
  session: string;
  urls_removed: number;
  texts_withheld: number;
  news_titles_removed: number;
}

export interface HealthFile extends FileHead {
  last_settled_session: string | null;
  sessions: HealthSession[];
  missing_scores: { arm: string; session: string }[];
  arms_without_text: string[];
  hedge_checks: HedgeCheck[];
  text_checks: TextCheck[];
  notes: string[];
}

// ------------------------------------------------------------------ guards

type Obj = Record<string, unknown>;

const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);

/** The object with the head of each file, and each named key of the right kind. */
function hasKeys(
  x: unknown,
  strings: readonly string[],
  arrays: readonly string[],
  objects: readonly string[] = [],
): x is Obj {
  if (!isObj(x)) return false;
  if (x.schema !== SCHEMA || x.track !== TRACK || typeof x.built_at !== 'string') return false;
  return (
    strings.every((k) => typeof x[k] === 'string') &&
    arrays.every((k) => Array.isArray(x[k])) &&
    objects.every((k) => isObj(x[k]))
  );
}

export const isLive = (x: unknown): x is LiveFile =>
  hasKeys(
    x,
    ['next_session'],
    ['sessions', 'months', 'reviews', 'arms', 'reads', 'calendar'],
    ['read'],
  );

export const isArmFile = (x: unknown): x is ArmFile =>
  hasKeys(
    x,
    ['arm', 'decision_arm'],
    ['days', 'by_edge_class', 'by_hold', 'open_positions'],
    ['histogram'],
  );

export const isDayFile = (x: unknown): x is DayFile =>
  hasKeys(
    x,
    ['session', 'open_at', 'close_at', 'deadline'],
    ['slots', 'decisions', 'results', 'steps'],
  ) && typeof x.complete === 'boolean';

export const isTradesFile = (x: unknown): x is TradesFile => hasKeys(x, ['month'], ['trades']);

export const isCompareFile = (x: unknown): x is CompareFile => hasKeys(x, [], ['arms']);

export const isReviewFile = (x: unknown): x is ReviewFile =>
  hasKeys(x, ['session', 'arm'], ['week_sessions', 'gaps', 'groups', 'names']);

export const isHealthFile = (x: unknown): x is HealthFile =>
  hasKeys(
    x,
    [],
    ['sessions', 'missing_scores', 'arms_without_text', 'hedge_checks', 'text_checks', 'notes'],
  );
