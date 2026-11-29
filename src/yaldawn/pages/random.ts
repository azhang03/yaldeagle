// Page A, the random books (Tyche): for each arm, in the feed's order, the share of the 1,000
// random books that did as well as the arm or better, with the arm's scored days.
import type { ArmNumbers, LiveFile } from '../data/contract';
import { fmtDays, fmtSession, fmtShare } from '../data/format';
import { armColor } from './chart';
import { docLink, h, num, section, term } from './dom';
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
      // A neutral scale from 0% to 100% with one mark at the share: a place, not a score. A
      // null share has no mark.
      const marker = a.c_rand_p === null ? null : h('span', 'yd-scale-mark');
      if (marker) marker.style.left = `${Math.max(0, Math.min(1, a.c_rand_p ?? 0)) * 100}%`;
      const dot = h('span', 'yd-dot');
      dot.style.background = armColor(a.arm);
      return h(
        'li',
        'yd-rand',
        h('div', 'yd-rand-head', h('span', 'yd-rand-arm', dot, a.arm), num(fmtShare(a.c_rand_p))),
        h(
          'div',
          { class: 'yd-scale', attrs: { 'aria-hidden': 'true' } },
          ...[0, 25, 50, 75, 100].map((p) => {
            const t = h('span', 'yd-scale-tick');
            t.style.left = `${p}%`;
            return t;
          }),
          marker,
        ),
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
        "Tyche draws 1,000 books of random stocks, matched to R's names: the ",
        term('random books'),
        '. For each arm, the feed gives the share of these books that did as well as the arm, or better.',
      ),
      h(
        'p',
        'yd-note',
        'A lower share means fewer random books did as well as the arm. The arms keep the order of the feed.',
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
