// The short plain definitions that a tap on a term shows (dom.ts, term()). The words follow the
// YALDAWN brief (VIZ-BRIEF section 2) and its desk brief. A code word of the feed with no written
// meaning there has no entry here: the page shows the word and no definition, never a guess.
// No DOM, so the tests read it in Node.

export const GLOSSARY: Readonly<Record<string, string>> = {
  // The words of the record.
  'hedged return':
    'The net return less the hedge. This is the main number. It takes the move of the market, the sector, and the style out of the net return.',
  'net return':
    "The day's change of the book value, after spread and fees. Also called the raw result.",
  hedge:
    'What the market, the sector, and the style of the held stocks earned over the same hours. Code computes it for each position.',
  bp: 'One hundredth of one percent. 100 bp is 1%.',
  t: 'The mean of the daily hedged return over its standard error.',
  'book value':
    'Cash plus positions at the official close. Each arm starts with $1,000 of paper money.',
  'scored day':
    "Each session from an arm's first scored day. Each one counts, also a day with no decision.",
  read: 'The formal test of arm R. It comes after 20, 60, 120, and 250 scored days.',
  'random books':
    "1,000 books of random stocks matched to R's names. The feed gives the share of them that did as well as the arm, or better.",
  benchmarks:
    "The equal-weight universe and SPY over the same hours as the arm's positions. They scale with how much of the book is in stocks.",
  arm: 'One strategy with its own paper book. Each arm starts with $1,000.',
  session: 'One trading day in New York. Each date in the record is a session.',
  fill: 'A paper trade at a fixed time of the day, priced from the real quote with the spread.',
  decision:
    'The book that an arm writes for the next session. It must be pushed before 09:00 ET of the session. The push time is the proof.',

  // The edge classes that the researcher names. `flow` has no written meaning, so no entry.
  reading:
    'Text that the number does not carry: the earnings call against the earnings number, a filing after hours, a change in guidance language.',
  joined_sources:
    "Sources that only tell something when they are joined: index rules with fund holdings, or a supplier's filing with a customer's call.",
  news_label:
    'The label on a large move: was there news? With no news, a move tends to reverse. With news, it tends to continue.',

  // The actions of a candidate. `watch_short` has no written meaning, so no entry.
  open_long: 'Buy a name that the book does not hold.',
  hold: 'Keep a name that the book holds, until its written exit.',
  close: 'Sell a name that the book holds.',
  reject: 'A name that the researcher looked at and did not buy.',
  no_reliable_evidence:
    'The data for the name looked wrong (for example a stale price or a missed split), so the researcher did not trade it.',
};

/** A code word of the feed in words: "news_label" is "news label". */
export function words(code: string): string {
  return code.replace(/_/g, ' ');
}

/** The definition of a term or a code word, or null when the record has none. */
export function define(key: string): string | null {
  return Object.hasOwn(GLOSSARY, key) ? (GLOSSARY[key] ?? null) : null;
}
