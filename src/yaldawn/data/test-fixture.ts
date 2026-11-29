// A small made-up feed for the tests. It is not YALDAWN data and not the sample. The symbols,
// texts, and numbers are invented.
//
// Three arms: R, R20, and A-owl (an arm that the feed's code does not know, so it has no text).
// Three sessions in New York summer time (ET is UTC-4):
// - 2026-07-01 (Wed): settled.
// - 2026-07-02 (Thu): a half day (close 13:00 ET), settled. A-owl starts here and pushes late.
// - 2026-07-06 (Mon): decided, not settled.

import type {
  ArmDay,
  ArmFile,
  CompareFile,
  DayFile,
  DecisionBlock,
  Fill,
  HealthFile,
  HedgeParts,
  LiveArm,
  LiveFile,
  Read,
  ReviewFile,
  ReviewName,
  ReviewReturnKey,
  TradesFile,
} from './contract';
import { YALDAWN_PATH, YALDAWN_PREFIX } from './feed-paths';

export const S1 = '2026-07-01';
export const S2 = '2026-07-02';
export const S3 = '2026-07-06';
export const MONTH = '2026-07';
export const BUILT_AT = '2026-07-03T09:00:00Z';

const head = { schema: 1, track: 'yaldawn', built_at: BUILT_AT } as const;

const R_TEXT = 'The test researcher. A few names, each with a hold, or cash.';
const R20_TEXT = 'The top names of R at a fixed size. Built by code.';
const R20_COMPARE = 'A book that a small account can hold.';

// ------------------------------------------------------------------ arm files

const parts = (hedge: number): HedgeParts => ({
  fund_mkt: hedge / 2,
  fund_sector: hedge / 4,
  fund_size: hedge / 4,
  fund_mom: 0,
  fund_value: 0,
  xs_level: 0,
  xs_sector: 0,
  size: 0,
  size2: 0,
  mom: 0,
  rev: 0,
  vol: 0,
});

/** One settled day of an arm. `net = hedge + hedged`. */
function day(
  session: string,
  net: number,
  hedged: number,
  nav: number,
  asOf: { scored_days: number; mean_bp: number; t: number | null; c_rand_p: number },
): ArmDay {
  const hedge = Number((net - hedged).toFixed(8));
  return {
    session,
    net_return: net,
    hedge_return: hedge,
    hedged_return: hedged,
    parts: parts(hedge),
    bench_universe: 0.001,
    bench_spy: 0.0008,
    positions: 3,
    in_stocks: 0.6,
    turnover: 0.2,
    cost_spread_bp: 1.5,
    cost_fees_bp: 0.25,
    fees_usd: 0.03,
    fills: 4,
    misses: 0,
    nav,
    ...asOf,
  };
}

const R_DAYS: ArmDay[] = [
  day(S1, 0.003, 0.002, 1003, { scored_days: 1, mean_bp: 20, t: null, c_rand_p: 0.3 }),
  day(S2, -0.001, -0.0005, 1002, { scored_days: 2, mean_bp: 7.5, t: 0.6, c_rand_p: 0.4 }),
];
const R20_DAYS: ArmDay[] = [
  day(S1, -0.002, -0.001, 998, { scored_days: 1, mean_bp: -10, t: null, c_rand_p: 0.7 }),
  day(S2, 0.001, -0.0004, 999, { scored_days: 2, mean_bp: -7, t: -2.5, c_rand_p: 0.8 }),
];
const OWL_DAYS: ArmDay[] = [
  day(S2, 0.0012, 0.0007, 1001.2, { scored_days: 1, mean_bp: 7, t: null, c_rand_p: 0.45 }),
];

const NEXT = { session: S3, deadline: '2026-07-06T13:00:00Z' };

const LIVE_ARMS: LiveArm[] = [
  {
    arm: 'R',
    text: R_TEXT,
    compare_text: null,
    built_by: 'research',
    first_scored_day: S1,
    decision_arm: 'R',
    through: S2,
    scored_days: 2,
    nav: 1002,
    nav_session: S2,
    total_net_bp: 20,
    total_hedged_bp: 15,
    mean_bp: 7.5,
    t: 0.6,
    c_rand_p: 0.4,
    hit_rate: 0.5,
    mean_in_stocks: 0.6,
    next_decision: {
      ...NEXT,
      decision_arm: 'R',
      pushed: true,
      pushed_at: '2026-07-02T21:30:00Z',
      on_time: true,
    },
  },
  {
    arm: 'R20',
    text: R20_TEXT,
    compare_text: R20_COMPARE,
    built_by: 'code',
    first_scored_day: S1,
    decision_arm: 'R',
    through: S2,
    scored_days: 2,
    nav: 999,
    nav_session: S2,
    total_net_bp: -10,
    total_hedged_bp: -14,
    mean_bp: -7,
    t: -2.5,
    c_rand_p: 0.8,
    hit_rate: 0,
    mean_in_stocks: 0.6,
    next_decision: {
      ...NEXT,
      decision_arm: 'R',
      pushed: true,
      pushed_at: '2026-07-02T21:30:00Z',
      on_time: true,
    },
  },
  {
    arm: 'A-owl',
    text: null,
    compare_text: null,
    built_by: null,
    first_scored_day: S2,
    decision_arm: 'A-owl',
    through: S2,
    scored_days: 1,
    nav: 1001.2,
    nav_session: S2,
    total_net_bp: 12,
    total_hedged_bp: 7,
    mean_bp: 7,
    t: null,
    c_rand_p: 0.45,
    hit_rate: 1,
    mean_in_stocks: 0.6,
    next_decision: {
      ...NEXT,
      decision_arm: 'A-owl',
      pushed: false,
      pushed_at: null,
      on_time: null,
    },
  },
];

function armFile(row: LiveArm, days: ArmDay[], newest: string): ArmFile {
  const { next_decision: _, ...numbers } = row;
  void _;
  const total = row.total_hedged_bp ?? 0;
  return {
    ...head,
    ...numbers,
    newest_decision_session: newest,
    sd_bp: 12.5,
    cs_lower_bp: null,
    average_win_bp: 20,
    average_loss_bp: row.arm === 'A-owl' ? null : -5,
    turnover_mean: 0.2,
    cost_spread_bp_total: 3,
    cost_fees_bp_total: 0.5,
    fees_usd_total: 0.06,
    totals_bp: {
      net: row.total_net_bp ?? 0,
      hedge: (row.total_net_bp ?? 0) - total,
      hedged_net: total,
      bench_universe: 20,
      bench_spy: 16,
      bench_cash: 0,
      timing: 0,
    },
    split_bp: { ...parts(0), residual: total },
    days,
    by_edge_class: [
      { label: 'flow', rows: 2, hedged_net_bp: total, mean_row_bp: total / 2, hit_rate: 0.5 },
    ],
    by_hold: [{ label: '1', rows: 2, hedged_net_bp: total, mean_row_bp: total / 2, hit_rate: 0.5 }],
    open_positions: [
      {
        symbol: 'BRDG',
        qty: 1.5,
        value: 150,
        weight: 0.15,
        entry_session: S2,
        entry_price: 99,
        mark: 100,
        mark_session: S2,
        price_return_since_entry: 0.01010101,
        exit_session: S3,
        exit_time_et: '15:58',
        edge_class: 'flow',
        thesis: 'A made-up thesis about a bridge firm.',
      },
    ],
    closed_trades: 1,
    histogram: {
      edges_bp: [-100, 0, 100],
      bins: [
        { low_bp: null, high_bp: -100, count: 0 },
        { low_bp: -100, high_bp: 0, count: 0 },
        { low_bp: 0, high_bp: 100, count: 1 },
        { low_bp: 100, high_bp: null, count: 0 },
      ],
      trades: 1,
      missing: 0,
    },
  };
}

const [LIVE_R, LIVE_R20, LIVE_OWL] = LIVE_ARMS as [LiveArm, LiveArm, LiveArm];

// ------------------------------------------------------------------ live.json

const READS: Read[] = [
  { day: 20, date: '2026-07-29', threshold: 1.5, r_t: null, r20_net: null, passed: null },
  { day: 60, date: '2026-09-24', threshold: 1.75, r_t: null, r20_net: null, passed: null },
  { day: 120, date: '2026-12-18', threshold: 2, r_t: null, r20_net: null, passed: null },
  { day: 250, date: '2027-06-28', threshold: 2.25, r_t: null, r20_net: null, passed: null },
];

const LIVE: LiveFile = {
  ...head,
  last_settled_session: S2,
  next_session: S3,
  first_scored_day: S1,
  sessions: [
    { session: S1, decided: true, settled: true, day_file: true },
    { session: S2, decided: true, settled: true, day_file: true },
    { session: S3, decided: true, settled: false, day_file: true },
  ],
  months: [{ month: MONTH, trades: 3 }],
  reviews: [{ session: S2, arm: 'R' }],
  arms: LIVE_ARMS,
  read: {
    arm: 'R',
    scored_days: 2,
    through: S2,
    t: 0.6,
    next_read_day: 20,
    days_to_next_read: 18,
    next_read_date: '2026-07-29',
    next_threshold: 1.5,
    cash_check_arm: 'R20',
    cash_check_nav: 999,
    cash_check_net_usd: -1,
    cash_check_net_return: -0.001,
    cash_check_session: S2,
  },
  reads: READS,
  calendar: [
    {
      session: S3,
      open_at: '2026-07-06T13:30:00Z',
      close_at: '2026-07-06T20:00:00Z',
      half_day: false,
    },
    {
      session: '2026-07-07',
      open_at: '2026-07-07T13:30:00Z',
      close_at: '2026-07-07T20:00:00Z',
      half_day: false,
    },
    {
      session: '2026-07-08',
      open_at: '2026-07-08T13:30:00Z',
      close_at: '2026-07-08T20:00:00Z',
      half_day: false,
    },
  ],
};

/** The live file after the first read: R passed it. */
const LIVE_READ_DONE: LiveFile = {
  ...LIVE,
  built_at: '2026-07-30T09:00:00Z',
  read: { ...LIVE.read, next_read_day: 60, next_read_date: '2026-09-24', next_threshold: 1.75 },
  reads: READS.map((r) => (r.day === 20 ? { ...r, r_t: 1.8, r20_net: 0.004, passed: true } : r)),
};

// ------------------------------------------------------------------ day files

const research = (
  arm: string,
  text: string | null,
  pushedAt: string,
  deadline: string,
  onTime: boolean,
  symbol: string,
  entry: string,
): DecisionBlock => ({
  arm,
  text,
  compare_text: null,
  built_by: text === null ? null : 'research',
  decision_arm: arm,
  counts: onTime,
  pushed_at: pushedAt,
  deadline,
  on_time: onTime,
  commit: '0123456789abcdef0123456789abcdef01234567',
  lines: null,
  book_note: 'A made-up note on the book.',
  cash_fraction: 0.4,
  abstained: false,
  abstain_reason: null,
  candidates: [
    {
      rank: 1,
      symbol,
      action: 'open_long',
      edge_class: 'flow',
      thesis: 'A made-up thesis.',
      entry_time_et: entry,
      exit_session: S3,
      exit_time_et: '15:58',
      exit_conditions: ['Sell if the made-up event fails.'],
      abstain_reason: null,
    },
    {
      rank: null,
      symbol: 'PILE',
      action: 'reject',
      edge_class: null,
      thesis: null,
      entry_time_et: null,
      exit_session: null,
      exit_time_et: null,
      exit_conditions: [],
      abstain_reason: 'A made-up reason to reject.',
    },
  ],
  sources: [
    {
      source_id: 'S1',
      title: 'A made-up report',
      url: 'https://example.com/r',
      published_at: null,
    },
    { source_id: 'N12', title: null, url: null, published_at: '2026-06-30T12:00:00Z' },
  ],
  run: { model_id: 'test-model', duration_s: 300.5, turns: 12, cost_usd: 1.25 },
  verdicts: null,
});

const code = (
  pushedAt: string,
  deadline: string,
  symbol: string,
  entry: string,
): DecisionBlock => ({
  arm: 'R20',
  text: R20_TEXT,
  compare_text: R20_COMPARE,
  built_by: 'code',
  decision_arm: 'R',
  counts: true,
  pushed_at: pushedAt,
  deadline,
  on_time: true,
  commit: '0123456789abcdef0123456789abcdef01234567',
  lines: [
    { symbol, weight: 0.05, entry_time_et: entry, exit_session: S3, exit_time_et: '15:58' },
    { symbol: 'GRDR', weight: null, entry_time_et: null, exit_session: S3, exit_time_et: '10:30' },
  ],
});

const fill = (slot: string, at: string, side: string, symbol: string, usd: number): Fill => ({
  slot_et: slot,
  intent_slot_et: slot,
  at,
  side,
  symbol,
  price: 50,
  qty: usd / 50,
  usd,
});

const DAY1: DayFile = {
  ...head,
  session: S1,
  complete: true,
  open_at: '2026-07-01T13:30:00Z',
  close_at: '2026-07-01T20:00:00Z',
  half_day: false,
  slots: [
    { slot_et: '10:30', at: '2026-07-01T14:30:00Z' },
    { slot_et: '14:00', at: '2026-07-01T18:00:00Z' },
    { slot_et: '15:50', at: '2026-07-01T19:50:00Z' },
    { slot_et: '15:58', at: '2026-07-01T19:58:00Z' },
  ],
  deadline: '2026-07-01T13:00:00Z',
  settled_at: '2026-07-01T22:00:00Z',
  decisions: [
    research('R', R_TEXT, '2026-06-30T22:10:00Z', '2026-07-01T13:00:00Z', true, 'BEAM', '10:30'),
    code('2026-06-30T22:10:00Z', '2026-07-01T13:00:00Z', 'BEAM', '10:30'),
  ],
  results: [
    {
      arm: 'R',
      fills: [fill('10:30', '2026-07-01T14:30:05Z', 'buy', 'BEAM', 300)],
      misses: [],
      net_return: 0.003,
      hedge_return: 0.001,
      hedged_return: 0.002,
      nav: 1003,
      in_stocks: 0.6,
    },
    {
      arm: 'R20',
      fills: [fill('10:30', '2026-07-01T14:30:07Z', 'buy', 'BEAM', 50)],
      misses: [],
      net_return: -0.002,
      hedge_return: -0.001,
      hedged_return: -0.001,
      nav: 998,
      in_stocks: 0.05,
    },
  ],
  steps: [],
};

const DAY2: DayFile = {
  ...head,
  session: S2,
  complete: true,
  open_at: '2026-07-02T13:30:00Z',
  close_at: '2026-07-02T17:00:00Z',
  half_day: true,
  slots: [
    { slot_et: '10:30', at: '2026-07-02T14:30:00Z' },
    { slot_et: '15:50', at: '2026-07-02T16:50:00Z' },
    { slot_et: '15:58', at: '2026-07-02T16:58:00Z' },
  ],
  deadline: '2026-07-02T13:00:00Z',
  settled_at: '2026-07-02T19:30:00Z',
  decisions: [
    research('R', R_TEXT, '2026-07-01T22:05:00Z', '2026-07-02T13:00:00Z', true, 'TRUS', '15:58'),
    code('2026-07-01T22:05:00Z', '2026-07-02T13:00:00Z', 'TRUS', '15:58'),
    research('A-owl', null, '2026-07-02T13:20:00Z', '2026-07-02T13:00:00Z', false, 'BRDG', '10:30'),
  ],
  results: [
    {
      arm: 'R',
      fills: [
        fill('10:30', '2026-07-02T14:30:04Z', 'sell', 'BEAM', 301),
        fill('15:58', '2026-07-02T16:58:03Z', 'buy', 'TRUS', 250),
      ],
      misses: [],
      net_return: -0.001,
      hedge_return: -0.0005,
      hedged_return: -0.0005,
      nav: 1002,
      in_stocks: 0.25,
    },
    {
      arm: 'R20',
      fills: [fill('10:30', '2026-07-02T14:30:06Z', 'sell', 'BEAM', 50.2)],
      misses: [
        {
          slot_et: '15:58',
          intent_slot_et: '15:58',
          side: 'buy',
          symbol: 'TRUS',
          reason: 'A made-up miss.',
        },
      ],
      net_return: 0.001,
      hedge_return: 0.0014,
      hedged_return: -0.0004,
      nav: 999,
      in_stocks: 0,
    },
    {
      arm: 'A-owl',
      fills: [fill('10:30', '2026-07-02T14:30:09Z', 'buy', 'BRDG', 148.5)],
      misses: [],
      net_return: 0.0012,
      hedge_return: 0.0005,
      hedged_return: 0.0007,
      nav: 1001.2,
      in_stocks: 0.15,
    },
  ],
  steps: [
    {
      stage: 'decide',
      step: 'push',
      arm: 'A-owl',
      outcome: 'failed',
      detail: 'A made-up failure.',
      at: '2026-07-02T12:00:00Z',
    },
  ],
};

const DAY3: DayFile = {
  ...head,
  session: S3,
  complete: false,
  open_at: '2026-07-06T13:30:00Z',
  close_at: '2026-07-06T20:00:00Z',
  half_day: false,
  slots: [
    { slot_et: '10:30', at: '2026-07-06T14:30:00Z' },
    { slot_et: '14:00', at: '2026-07-06T18:00:00Z' },
    { slot_et: '15:50', at: '2026-07-06T19:50:00Z' },
    { slot_et: '15:58', at: '2026-07-06T19:58:00Z' },
  ],
  deadline: '2026-07-06T13:00:00Z',
  settled_at: null,
  decisions: [
    research('R', R_TEXT, '2026-07-02T21:30:00Z', '2026-07-06T13:00:00Z', true, 'GRDR', '14:00'),
    code('2026-07-02T21:30:00Z', '2026-07-06T13:00:00Z', 'GRDR', '14:00'),
  ],
  results: [],
  steps: [],
};

// ------------------------------------------------------------------ the other files

const TRADES: TradesFile = {
  ...head,
  month: MONTH,
  trades: [
    {
      arm: 'R',
      symbol: 'BEAM',
      entry_session: S1,
      entry_price: 50,
      entry_usd: 300,
      exit_session: S2,
      exit_price: 50.1667,
      exit_usd: 301,
      sessions_held: 2,
      net_usd: 0.95,
      net_return: 0.00316667,
      hedged_return: 0.0021,
      hedged_return_bp: 21,
      edge_class: 'flow',
      thesis: 'A made-up thesis.',
      ended_by: 'planned_exit',
    },
    {
      arm: 'R20',
      symbol: 'BEAM',
      entry_session: S1,
      entry_price: 50,
      entry_usd: 50,
      exit_session: S2,
      exit_price: 50.2,
      exit_usd: 50.2,
      sessions_held: 2,
      net_usd: 0.19,
      net_return: 0.0038,
      hedged_return: null,
      hedged_return_bp: null,
      edge_class: null,
      thesis: null,
      ended_by: 'close_line',
    },
    {
      arm: 'A-owl',
      symbol: 'PILE',
      entry_session: S2,
      entry_price: 20,
      entry_usd: 40,
      exit_session: S2,
      exit_price: 19.9,
      exit_usd: 39.8,
      sessions_held: 1,
      net_usd: -0.21,
      net_return: -0.00525,
      hedged_return: -0.004,
      hedged_return_bp: -40,
      edge_class: 'reading',
      thesis: 'Another made-up thesis.',
      ended_by: null,
    },
  ],
};

const COMPARE: CompareFile = {
  ...head,
  base_arm: 'R',
  arms: [
    {
      arm: 'R20',
      compare_text: R20_COMPARE,
      shared_days: 2,
      first_shared: S1,
      total_hedged_bp: -14,
      r_total_hedged_bp: 15,
      difference_bp: -29,
      mean_in_stocks: 0.025,
      r_mean_in_stocks: 0.425,
      days: [
        { session: S1, hedged_return: -0.001, r_hedged_return: 0.002, difference: -0.003 },
        { session: S2, hedged_return: -0.0004, r_hedged_return: -0.0005, difference: 0.0001 },
      ],
    },
    {
      arm: 'A-owl',
      compare_text: null,
      shared_days: 1,
      first_shared: S2,
      total_hedged_bp: 7,
      r_total_hedged_bp: -5,
      difference_bp: 12,
      mean_in_stocks: 0.15,
      r_mean_in_stocks: 0.25,
      days: [{ session: S2, hedged_return: 0.0007, r_hedged_return: -0.0005, difference: 0.0012 }],
    },
  ],
};

function returns(value: number | null): Record<ReviewReturnKey, number | null> {
  const out = {} as Record<ReviewReturnKey, number | null>;
  for (const kind of ['raw', 'hedged'] as const) {
    for (const entry of ['1030', '1558'] as const) {
      for (const h of [1, 3, 5] as const) out[`${kind}_return_${entry}_h${h}_bp`] = value;
    }
  }
  return out;
}

const NAMES: ReviewName[] = [
  {
    session: S2,
    symbol: 'TRUS',
    action: 'open_long',
    group: 'bought',
    edge_class: 'flow',
    rank: 1,
    thesis: 'A made-up thesis.',
    reason: null,
    hedge_flag: false,
    ...returns(12.5),
  },
  {
    session: S2,
    symbol: 'PILE',
    action: 'reject',
    group: 'rejected',
    edge_class: null,
    rank: null,
    thesis: null,
    reason: 'A made-up reason to reject.',
    hedge_flag: true,
    ...returns(null),
  },
];

const REVIEW: ReviewFile = {
  ...head,
  session: S2,
  arm: 'R',
  first_session: S1,
  decision_sessions: 2,
  rows: 4,
  week_sessions: [S1, S2],
  gaps: [
    {
      entry_time_et: '10:30',
      horizon: 1,
      bought_rows: 2,
      bought_mean_bp: 12.5,
      bought_t: null,
      rejected_rows: 2,
      rejected_mean_bp: -3,
      rejected_t: null,
      gap_bp: 15.5,
    },
  ],
  groups: [
    {
      group: 'bought',
      entry_time_et: '10:30',
      horizon: 1,
      rows: 2,
      mean_bp: 12.5,
      t: null,
      share_positive: 1,
    },
  ],
  names: NAMES,
};

const HEALTH: HealthFile = {
  ...head,
  last_settled_session: S2,
  sessions: [
    {
      session: S1,
      settled: true,
      runs: [
        {
          started_at: '2026-07-01T21:00:00Z',
          ended_at: '2026-07-01T22:00:00Z',
          steps: 10,
          failed: 0,
          skipped: 0,
        },
      ],
      decisions: [{ arm: 'R', pushed_at: '2026-06-30T22:10:00Z', on_time: true }],
      fills: 2,
      misses: 0,
      failed_steps: [],
    },
    {
      session: S2,
      settled: true,
      runs: [
        {
          started_at: '2026-07-02T18:30:00Z',
          ended_at: '2026-07-02T19:30:00Z',
          steps: 12,
          failed: 1,
          skipped: 0,
        },
      ],
      decisions: [
        { arm: 'R', pushed_at: '2026-07-01T22:05:00Z', on_time: true },
        { arm: 'A-owl', pushed_at: '2026-07-02T13:20:00Z', on_time: false },
      ],
      fills: 4,
      misses: 1,
      failed_steps: DAY2.steps,
    },
    {
      session: S3,
      settled: false,
      runs: [],
      decisions: [{ arm: 'R', pushed_at: '2026-07-02T21:30:00Z', on_time: true }],
      fills: null,
      misses: null,
      failed_steps: [],
    },
  ],
  missing_scores: [],
  arms_without_text: ['A-owl'],
  hedge_checks: [{ arm: 'R', used: true, rows: 4, max_gap_bp: 0.001, problem: null }],
  text_checks: [{ session: S2, urls_removed: 1, texts_withheld: 0, news_titles_removed: 1 }],
  notes: [],
};

// ------------------------------------------------------------------ exports

/** The fixture as typed objects. */
export const FIXTURE: {
  live: LiveFile;
  liveReadDone: LiveFile;
  arms: Record<string, ArmFile>;
  days: Record<string, DayFile>;
  trades: TradesFile;
  compare: CompareFile;
  review: ReviewFile;
  health: HealthFile;
} = {
  live: LIVE,
  liveReadDone: LIVE_READ_DONE,
  arms: {
    R: armFile(LIVE_R, R_DAYS, S3),
    R20: armFile(LIVE_R20, R20_DAYS, S3),
    'A-owl': armFile(LIVE_OWL, OWL_DAYS, S2),
  },
  days: { [S1]: DAY1, [S2]: DAY2, [S3]: DAY3 },
  trades: TRADES,
  compare: COMPARE,
  review: REVIEW,
  health: HEALTH,
};

/** The fixture as the store's files, by path below the `yaldawn/` folder. */
export const FIXTURE_FILES: Record<string, unknown> = {
  'live.json': FIXTURE.live,
  ...Object.fromEntries(Object.entries(FIXTURE.arms).map(([a, f]) => [`arms/${a}.json`, f])),
  ...Object.fromEntries(Object.entries(FIXTURE.days).map(([s, f]) => [`days/${s}.json`, f])),
  [`trades/${MONTH}.json`]: FIXTURE.trades,
  'compare.json': FIXTURE.compare,
  [`reviews/${S2}.json`]: FIXTURE.review,
  'health.json': FIXTURE.health,
};

/**
 * A fetch on a set of files, by path below the `yaldawn/` folder. A known path with no file
 * answers 204, as the store does. Any other path answers 404.
 */
export function fixtureFetch(files: Record<string, unknown>): typeof fetch {
  const fake = async (input: RequestInfo | URL): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const at = url.lastIndexOf(`/${YALDAWN_PREFIX}`);
    const path = at < 0 ? url : url.slice(at + YALDAWN_PREFIX.length + 1);
    const data = files[path];
    if (data !== undefined) {
      return new Response(JSON.stringify(data), {
        status: 200,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }
    if (YALDAWN_PATH.test(YALDAWN_PREFIX + path)) return new Response(null, { status: 204 });
    return new Response(JSON.stringify({ error: 'not-found' }), { status: 404 });
  };
  return fake as typeof fetch;
}
