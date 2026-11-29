// Page H, about (stele): what YALDAWN is in plain words, the words that the record uses, the arms
// (from the feed's texts), the cast of the scene, the pass rule, and the dates of the four reads.
// It shows with no live.json too: then it says that the record is not here yet.
import type { LiveFile } from '../data/contract';
import { fmtT } from '../data/format';
import { armColor } from './chart';
import { docLink, feedText, h, note, plural, section, sessionYear } from './dom';
import { FAIL_LINE, passRule } from './read';
import type { PageDef } from './shell';

/** The words of the record and what each one means. */
const WORDS: readonly (readonly [string, string])[] = [
  ['Session', 'One trading day in New York. Each date in the record is a session.'],
  ['Arm', 'One way to trade, with its own paper book. Each arm starts with $1,000.'],
  [
    'Decision',
    'The book that an arm writes for the next session. It must be pushed to GitHub before 09:00 ET of that session. The push time is the proof.',
  ],
  [
    'Fill',
    'A paper trade at a fixed time of the day (10:30, 14:00, 15:50, or 15:58 ET), priced from the real quote with the spread.',
  ],
  ['Book value', 'Cash plus the positions at the close.'],
  ['Net return', "The day's change of the book value, after spread and fees."],
  [
    'Hedge',
    'What the market, the sector, and the style of the held stocks earned over the same hours.',
  ],
  [
    'Hedged return',
    'The net return less the hedge. This is the main number. It takes the move of the market, the sector, and the style out of the net return.',
  ],
  ['bp', 'One hundredth of one percent.'],
  [
    'Scored day',
    "Each session from an arm's first scored day. Each one counts, also a day with no decision.",
  ],
  ['t', 'The mean of the daily hedged return over its standard error.'],
  ['Read', 'The formal test of arm R, after 20, 60, 120, and 250 scored days.'],
  [
    'Random books',
    "1,000 books of random stocks matched to R's names. The record gives the share of them that did as well as an arm, or better.",
  ],
  [
    'Benchmarks',
    'The equal-weight universe and SPY over the same hours as the positions of an arm.',
  ],
];

/** The figures of the scene that stand for no arm. */
const OTHER_FIGURES: readonly (readonly [string, string])[] = [
  ['Themis', 'She holds the scales of the read: the test that was fixed before the first trade.'],
  ['Tyche', 'She turns the wheel of the random books: chance, to compare each arm with.'],
  ['The eagle', 'It sits on the omphalos, the navel stone of Delphi. It is the eagle of the site.'],
  ['An unknown god', 'A new arm stands on a plain plinth until it gets a figure.'],
];

export const aboutPage: PageDef<{ live: LiveFile | null }> = {
  frame: 'stele',
  noLive: true,
  head: () => ({ kicker: 'The stele of Delphi', title: 'About YALDAWN' }),
  load: (feed) => Promise.resolve({ live: feed.live }),
  missing: () => 'Not in the record.',
  build({ live }, ctx) {
    const arms = live?.arms ?? [];
    const reads = live?.reads ?? [];
    const [rule1, rule2] = passRule(reads);
    const armItems = arms.map((a) => {
      const fig = ctx.figureLine(a.arm);
      const dot = h('span', 'yd-dot');
      dot.style.background = armColor(a.arm);
      return h(
        'li',
        'yd-about-arm',
        h(
          'div',
          'yd-about-arm-head',
          dot,
          h('b', null, a.arm),
          a.first_scored_day
            ? h('span', 'yd-muted yd-from', `from ${sessionYear(a.first_scored_day)}`)
            : null,
        ),
        feedText(a.text, 'p'),
        h(
          'p',
          'yd-figure',
          fig
            ? `${fig.name}. ${fig.line}`
            : 'An unknown god on a plain plinth: the scene has no figure for this arm yet.',
        ),
        docLink(`Open ${a.arm}`, () => ctx.open({ page: 'arm', arm: a.arm })),
      );
    });
    return h(
      'div',
      'yd-page-about',
      h(
        'p',
        'yd-lead',
        'YALDAWN is a research desk that trades US stocks with paper money. No real order is ever sent. Each evening after the close, a researcher reads the day and writes a book of stocks for the next session. Code fills the book at fixed times against real quotes, keeps a ledger, and scores each day.',
      ),
      h(
        'p',
        null,
        'The question: does the researcher earn a consistent profit, by a test that was fixed before the first trade? Here Delphi stands above the clouds, and the oracle is on trial.',
      ),
      live
        ? h(
            'p',
            'yd-fixed',
            `The rules of the score were fixed before the first scored day, ${sessionYear(live.first_scored_day)}.`,
          )
        : h(
            'p',
            'yd-fixed',
            'The rules of the score were fixed before the first scored day. The record is not in the store yet.',
          ),
      section(
        'A day',
        h(
          'p',
          null,
          'The run starts at 16:30 ET after each session. It first settles the session that closed: the fills, the book values, and the scores. Then each arm decides for the next session. The record changes once on each trading day, at about 18:00 ET. Nothing changes on a weekend or a market holiday.',
        ),
      ),
      section(
        'The words',
        h('dl', 'yd-words', ...WORDS.flatMap(([w, m]) => [h('dt', null, w), h('dd', null, m)])),
      ),
      section(
        'The arms',
        arms.length
          ? h('ul', 'yd-about-arms', ...armItems)
          : h('p', 'yd-muted', 'The record has no arms yet.'),
        arms.length
          ? note(
              `${plural(arms.length, 'arm')} ${arms.length === 1 ? 'runs' : 'run'} now, in the order of the feed. A new arm shows here when the feed has it.`,
            )
          : null,
      ),
      section(
        'The other figures',
        h(
          'dl',
          'yd-words',
          ...OTHER_FIGURES.flatMap(([w, m]) => [h('dt', null, w), h('dd', null, m)]),
        ),
      ),
      section(
        'The pass rule',
        h('p', null, 'YALDAWN has a consistent profit when both are true at a read:'),
        h('ol', 'yd-rule', h('li', null, rule1), h('li', null, rule2)),
        h('p', null, FAIL_LINE),
      ),
      section(
        'The four reads',
        reads.length
          ? h(
              'ul',
              'yd-list',
              ...reads.map((r) =>
                h(
                  'li',
                  null,
                  h('b', null, `Day ${r.day}`),
                  `: ${sessionYear(r.date)}, t needs ${fmtT(r.threshold)} or more`,
                ),
              ),
            )
          : h('p', 'yd-muted', 'The dates come with the record.'),
      ),
      section(
        'More',
        h(
          'p',
          'yd-links',
          live ? docLink('The record', () => ctx.open({ page: 'overview' })) : null,
          live ? docLink('The read', () => ctx.open({ page: 'read' })) : null,
          live ? docLink('Health', () => ctx.open({ page: 'health' })) : null,
        ),
      ),
    );
  },
};
