// Page G, health (tablet): one row for each session (the runs, the decisions on time or late,
// the fills and the misses, the failed steps), the age of the feed, and the feed's own findings.
import type { HealthFile, HealthSession, LiveFile, Step } from '../data/contract';
import { DASH, fmtAge, fmtBp, fmtET, fmtETDay, fmtSession } from '../data/format';
import { fact, facts, feedText, h, list, note, section, sessionYear } from './dom';
import type { PageDef } from './shell';
import { createTable } from './table';

/** A UTC time as "17:08 ET, Fri 27 Nov", or a dash. */
export function etWhen(iso: string | null): string {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? `${fmtET(t)}, ${fmtETDay(t)}` : DASH;
}

/** One failed or skipped step in words. */
export function stepLine(s: Step): string {
  const who = s.arm ? `, ${s.arm}` : '';
  return `${s.stage} / ${s.step}${who}: ${s.outcome}, ${etWhen(s.at)}`;
}

interface HealthData {
  live: LiveFile;
  health: HealthFile;
}

function runsCell(s: HealthSession): HTMLElement | string {
  if (!s.runs.length) return DASH;
  return h(
    'div',
    'yd-cell-lines',
    ...s.runs.map((r) => {
      const a = Date.parse(r.started_at);
      const b = Date.parse(r.ended_at);
      return h(
        'div',
        null,
        `${fmtET(a).replace(' ET', '')} to ${fmtET(b)}, ${fmtETDay(a)}`,
        h('div', 'yd-muted', `${r.steps} steps, ${r.failed} failed, ${r.skipped} skipped`),
      );
    }),
  );
}

function decisionsCell(s: HealthSession): HTMLElement | string {
  if (!s.decisions.length) return DASH;
  return h(
    'div',
    'yd-cell-lines',
    ...s.decisions.map((d) =>
      h(
        'div',
        d.on_time === false ? 'yd-late' : null,
        h('b', null, d.arm),
        ` ${d.pushed_at ? etWhen(d.pushed_at) : 'not pushed'}`,
        d.pushed_at
          ? d.on_time === true
            ? ', on time'
            : d.on_time === false
              ? ', late'
              : ', with no receipt'
          : '',
      ),
    ),
  );
}

function failedCell(s: HealthSession): HTMLElement | string {
  if (!s.failed_steps.length) return '0';
  return h(
    'details',
    'yd-steps',
    h(
      'summary',
      null,
      `${s.failed_steps.length} ${s.failed_steps.length === 1 ? 'step' : 'steps'}`,
    ),
    h(
      'ul',
      'yd-list',
      ...s.failed_steps.map((st) =>
        h('li', null, stepLine(st), st.detail ? h('div', 'yd-muted', feedText(st.detail)) : null),
      ),
    ),
  );
}

export const healthPage: PageDef<HealthData> = {
  frame: 'tablet',
  head: () => ({ kicker: 'The hearth and its flame', title: 'Health' }),
  async load(feed) {
    const live = feed.live;
    const health = await feed.health();
    return live && health ? { live, health } : null;
  },
  missing: () => 'The store has no health file yet.',
  build({ live, health }, ctx) {
    const built = Date.parse(live.built_at);
    const sessions = createTable<HealthSession>({
      caption: 'One row for each session',
      rows: health.sessions,
      sort: { key: 'session', dir: 'desc' },
      columns: [
        {
          key: 'session',
          label: 'Session',
          cell: (s) => sessionYear(s.session),
          sort: (s) => s.session,
        },
        {
          key: 'settled',
          label: 'Settled',
          cell: (s) => (s.settled ? 'yes' : 'no'),
          sort: (s) => (s.settled ? 1 : 0),
        },
        { key: 'runs', label: 'Runs that settled it (ET)', cell: runsCell },
        { key: 'decisions', label: 'Decisions for it', cell: decisionsCell },
        {
          key: 'fills',
          label: 'Fills',
          align: 'right',
          cell: (s) => (s.fills === null ? DASH : String(s.fills)),
          sort: (s) => s.fills,
        },
        {
          key: 'misses',
          label: 'Misses',
          align: 'right',
          cell: (s) => (s.misses === null ? DASH : String(s.misses)),
          sort: (s) => s.misses,
        },
        {
          key: 'failed',
          label: 'Failed steps',
          cell: failedCell,
          sort: (s) => s.failed_steps.length,
        },
      ],
    });
    const hedge = createTable({
      caption: "The check of each arm's trade hedge against its score file",
      rows: health.hedge_checks,
      columns: [
        { key: 'arm', label: 'Arm', cell: (c) => h('b', null, c.arm) },
        { key: 'used', label: 'Used', cell: (c) => (c.used ? 'yes' : 'no') },
        { key: 'rows', label: 'Rows', align: 'right', cell: (c) => String(c.rows) },
        {
          key: 'gap',
          label: 'Largest daily gap',
          align: 'right',
          cell: (c) => fmtBp(c.max_gap_bp, 2),
        },
        {
          key: 'problem',
          label: 'Problem',
          cls: 'yd-wrap',
          cell: (c) => (c.problem === null ? 'none' : feedText(c.problem)),
        },
      ],
      sortable: false,
      empty: 'No hedge checks.',
    });
    const text = createTable({
      caption: 'The text checks of each session',
      rows: health.text_checks,
      sort: { key: 'session', dir: 'desc' },
      columns: [
        {
          key: 'session',
          label: 'Session',
          cell: (c) => sessionYear(c.session),
          sort: (c) => c.session,
        },
        {
          key: 'urls',
          label: 'Links removed',
          align: 'right',
          cell: (c) => String(c.urls_removed),
          sort: (c) => c.urls_removed,
        },
        {
          key: 'texts',
          label: 'Texts withheld',
          align: 'right',
          cell: (c) => String(c.texts_withheld),
          sort: (c) => c.texts_withheld,
        },
        {
          key: 'news',
          label: 'News titles removed',
          align: 'right',
          cell: (c) => String(c.news_titles_removed),
          sort: (c) => c.news_titles_removed,
        },
      ],
      empty: 'No text checks.',
    });
    return h(
      'div',
      'yd-page-health',
      section(
        'The feed',
        facts(
          fact(
            'Feed built',
            Number.isFinite(built) ? etWhen(live.built_at) : DASH,
            Number.isFinite(built) ? fmtAge(Math.max(0, ctx.now - built)) : null,
            { key: true },
          ),
          fact(
            'Last settled session',
            health.last_settled_session ? sessionYear(health.last_settled_session) : DASH,
          ),
          fact('Next session', sessionYear(live.next_session)),
        ),
      ),
      section(
        'Each session',
        sessions.el,
        note(
          'A run of the day settles the session that closed, then each arm decides for the next one. Tap a header to sort.',
        ),
      ),
      section(
        'Missing scores',
        list(
          health.missing_scores.map((m) => `${m.arm}, ${fmtSession(m.session)}`),
          'None: each settled session has a score file.',
        ),
      ),
      section(
        'Arms with no text',
        list(
          health.arms_without_text.map((a) => a),
          'None: each arm has its text.',
        ),
      ),
      section('Hedge checks', hedge.el),
      section(
        'Text checks',
        text.el,
        note(
          "The feed's check removes a link or a text that fails its rules, and the licensed news titles.",
        ),
      ),
      section(
        'Notes of the build',
        list(
          health.notes.map((n) => feedText(n)),
          'None.',
        ),
      ),
    );
  },
};
