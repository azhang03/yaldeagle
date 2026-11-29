// The dev gallery of the record (dev server only): a list of each document and each target
// (each arm, each session, each review) that opens it through createRecord, over a plain sky.
// No 3D. It reads the dev feed.
//
// URL options: `?open=<page>[:<arm or session>]` opens a document at the start (for example
// `?open=arm:R`), and `?stale` sets the stale mark of the footers.
import { createFeed } from '../data/feed';
import { DEV_YALDAWN_FEED_URL } from '../data/feed-paths';
import { fmtSession } from '../data/format';
import { armColor } from './chart';
import { button, clear, h } from './dom';
import { createRecord, pageHead, type PageId, type PageTarget } from './shell';

/** The figures of the scene for each arm, as the dev gallery shows them. The scene has its own. */
const CAST: Readonly<Record<string, { name: string; line: string }>> = {
  R: {
    name: 'The Pythia',
    line: "Apollo's priestess on the tripod at Delphi. She is the primary arm, and the trial tests her.",
  },
  R20: {
    name: 'The acolyte',
    line: 'A young helper with a purse of 20 coins: the 20 top names of the Pythia, at $50 each.',
  },
  'A-nosearch': {
    name: 'Tiresias',
    line: 'The blind seer. He does the same task with no web tools.',
  },
  'A-headline': {
    name: 'Hermes',
    line: 'The messenger. Here a prompt scores the headlines in place of the research.',
  },
  'A-opus': {
    name: 'The oracle of Dodona',
    line: 'A second shrine. The same process runs with a different model.',
  },
  'A-critic': {
    name: 'Momus',
    line: 'The god of blame. He attacks each pick of the Pythia: keep, cut, or veto.',
  },
  'R-late': {
    name: 'Hesperus',
    line: 'The evening star. Each new buy of the Pythia waits until 15:58 ET.',
  },
};

const CSS = `
#yaldawn.yd-gallery { position: fixed; inset: 0; overflow: auto;
  background: linear-gradient(#9ec9ee, #cfe6f7 45%, #fbe6cf); font: 14px/1.4 system-ui, sans-serif; color: #2f2730; }
#yaldawn .gal { position: relative; z-index: 1; width: 300px; margin: 14px; padding: 14px 14px 18px;
  border-radius: 8px; background: rgba(255, 252, 246, 0.92); box-shadow: 0 8px 24px rgba(40, 50, 80, 0.18); }
#yaldawn .gal h1 { margin: 0 0 2px; font: 700 20px Palatino, Georgia, serif; letter-spacing: 0.1em; color: #a8572f; }
#yaldawn .gal h2 { margin: 14px 0 6px; font: 700 11px Palatino, Georgia, serif; letter-spacing: 0.14em;
  text-transform: uppercase; color: #8a6420; }
#yaldawn .gal-status { color: #6d6370; font-size: 12px; }
#yaldawn .gal-list { display: flex; flex-wrap: wrap; gap: 5px; }
#yaldawn .gal-list button { min-height: 32px; padding: 3px 10px; border: 1px solid #d8c9a8; border-radius: 16px;
  background: #fffdf8; font: 600 12px system-ui, sans-serif; color: #2f2730; cursor: pointer; }
#yaldawn .gal-list button:hover { background: #fff3d6; }
#yaldawn .gal-list .dot { display: inline-block; width: 8px; height: 8px; margin-right: 5px; border-radius: 50%; }
@media (max-width: 699px) { #yaldawn .gal { width: auto; margin: 8px; } }
`;

function parseOpen(v: string | null): PageTarget | null {
  if (!v) return null;
  const [page, key] = v.split(':') as [PageId, string | undefined];
  if (page === 'arm') return { page, arm: key };
  if (page === 'session' || page === 'review') return { page, session: key };
  return { page };
}

/** Fills `host` (#yaldawn) with the gallery. */
export function mountPagesGallery(host: HTMLElement): void {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  host.classList.add('yd-gallery');
  host.dataset.active = 'true';

  const status = h('div', 'gal-status', 'Loading the feed...');
  const lists = h('div');
  const panel = h(
    'nav',
    { class: 'gal', attrs: { 'aria-label': 'Documents' } },
    h('h1', null, 'The record'),
    status,
    lists,
  );
  host.appendChild(panel);

  const feed = createFeed(DEV_YALDAWN_FEED_URL, { pollMs: 3600e3 });
  const params = new URLSearchParams(location.search);
  let stale = params.has('stale');
  let opened = false;

  const record = createRecord(host, {
    feed,
    figureLine: (arm) => (Object.hasOwn(CAST, arm) ? (CAST[arm] ?? null) : null),
    onOpenChange: (open) => host.classList.toggle('gal-open', open),
  });
  // For checks from the browser's console.
  Object.assign(window, { ydRecord: record });

  const item = (target: PageTarget, text?: string, color?: string): HTMLButtonElement => {
    const b = button(
      text ?? pageHead(target, { live: feed.live, figureLine: () => null }).title,
      () => record.open(target),
      '',
    );
    if (color) {
      const dot = h('span', 'dot');
      dot.style.background = color;
      b.insertBefore(dot, b.firstChild);
    }
    return b;
  };

  const render = (): void => {
    const live = feed.live;
    status.textContent = `Feed: ${feed.status}${live ? `, built ${live.built_at}` : ''}`;
    clear(lists);
    const docs: PageId[] = ['overview', 'read', 'random', 'trades', 'compare', 'health', 'about'];
    lists.append(
      h('h2', null, 'Documents'),
      h('div', 'gal-list', ...docs.map((p) => item({ page: p }))),
    );
    if (live) {
      lists.append(
        h('h2', null, 'Arms'),
        h(
          'div',
          'gal-list',
          ...live.arms.map((a) => item({ page: 'arm', arm: a.arm }, a.arm, armColor(a.arm))),
        ),
        h('h2', null, 'Sessions'),
        h(
          'div',
          'gal-list',
          ...live.sessions
            .filter((s) => s.day_file)
            .map((s) => item({ page: 'session', session: s.session }, fmtSession(s.session))),
        ),
        h('h2', null, 'Weekly reviews'),
        h(
          'div',
          'gal-list',
          ...live.reviews.map((r) =>
            item({ page: 'review', session: r.session }, fmtSession(r.session)),
          ),
        ),
      );
    }
    const staleBtn = button(
      stale ? 'Stale mark: on' : 'Stale mark: off',
      () => {
        stale = !stale;
        applyStale();
        render();
      },
      '',
    );
    lists.append(h('h2', null, 'Checks'), h('div', 'gal-list', staleBtn));
  };

  const applyStale = (): void => {
    const live = feed.live;
    record.setStale({ stale, session: live?.calendar[0]?.session ?? live?.next_session ?? null });
  };

  feed.onChange(() => {
    render();
    applyStale();
    if (!opened && feed.status !== 'connecting') {
      opened = true;
      const t = parseOpen(params.get('open'));
      if (t) record.open(t);
    }
  });
  render();
  feed.start();
}
