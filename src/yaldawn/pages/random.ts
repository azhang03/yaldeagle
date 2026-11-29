// Page A, the random books (Tyche): for each arm, in the feed's order, the share of the 1,000
// random books that did as well as the arm or better, with the arm's scored days.
import type { ArmNumbers, LiveFile } from '../data/contract';
import { fmtDays, fmtSession, fmtShare } from '../data/format';
import { armColor } from './chart';
import { docLink, h, num, section } from './dom';
import type { PageDef } from './shell';

/** The line of one arm: "96.8% of the random books did as well as R or better, over 10 days." */
export function randomLine(a: ArmNumbers): string {
  if (a.c_rand_p === null) return `The feed has no share for ${a.arm} yet.`;
  const through = a.through ? `, through ${fmtSession(a.through)}` : '';
  return `${fmtShare(a.c_rand_p)} of the random books did as well as ${a.arm} or better, over ${fmtDays(a.scored_days)}${through}.`;
}

export const randomPage: PageDef<LiveFile> = {
  frame: 'stele',
  head: () => ({ kicker: 'Tyche turns the wheel', title: 'The random books' }),
  load: (feed) => Promise.resolve(feed.live),
  missing: () => 'No record yet.',
  build(live, ctx) {
    const rows = live.arms.map((a) => {
      const gauge = h('div', 'yd-gauge-fill');
      gauge.style.transform = `scaleX(${a.c_rand_p ?? 0})`;
      gauge.style.background = armColor(a.arm);
      return h(
        'li',
        'yd-rand',
        h('div', 'yd-rand-head', h('span', 'yd-rand-arm', a.arm), num(fmtShare(a.c_rand_p))),
        h('div', { class: 'yd-gauge', attrs: { 'aria-hidden': 'true' } }, gauge),
        h(
          'p',
          'yd-rand-line',
          randomLine(a),
          ' ',
          docLink(`Open ${a.arm}`, () => ctx.open({ page: 'arm', arm: a.arm })),
        ),
      );
    });
    return h(
      'div',
      'yd-page-random',
      h(
        'p',
        'yd-lead',
        "Tyche draws 1,000 books of random stocks, matched to R's names. For each arm, the feed gives the share of these books that did as well as the arm, or better.",
      ),
      h(
        'p',
        'yd-note',
        'A small share means that few random books did as well. The arms keep the order of the feed.',
      ),
      section('Each arm', h('ol', 'yd-rands', ...rows)),
      section(
        'More',
        h(
          'p',
          'yd-links',
          docLink('The read', () => ctx.open({ page: 'read' })),
          docLink('About the test', () => ctx.open({ page: 'about' })),
        ),
      ),
    );
  },
};
