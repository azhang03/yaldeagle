// The flight map: the small screen in the back of an airplane seat. It shows how far the project
// is on its way: the route, the stops, the plane at today's place, and two bars, the time and the
// work. A tap opens the large map with all stops. Style: hud.css.
import './hud.css';
import type { RouteFile } from '../data/contract';
import { progress, type Progress } from '../data/model';
import { num, pct } from '../data/text';
import {
  arc,
  arcPath,
  dateWords,
  dayWords,
  headingTo,
  joke,
  layLabels,
  passed,
  placeStops,
  type Place,
} from './map-layout';

export interface FlightMap {
  readonly root: HTMLElement;
  /** The small screen, which always shows. The room of the view starts under it. */
  readonly screen: HTMLElement;
  /** Call it as often as you like. It draws only for a new route or a new day. */
  update(route: RouteFile | null, nowMs: number): void;
  open(): void;
  close(): void;
  /** The large map shows. */
  isOpen(): boolean;
}

/** The labels of the large map. A smaller screen gets the list. */
const LABEL = { min: 132, max: 190, gap: 8 };
/** The least and the most height of the sky between the two label rows. */
const SKY = { min: 130, max: 370 };

/** Makes an element with a class and a text. The text of the feed goes in only this way. */
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}
/** Makes an SVG from our own markup. No text of the feed goes in here. */
function svg(cls: string, viewBox: string, inner: string, stretch = false): SVGSVGElement {
  const e = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  e.setAttribute('class', cls);
  e.setAttribute('viewBox', viewBox);
  e.setAttribute('aria-hidden', 'true');
  if (stretch) e.setAttribute('preserveAspectRatio', 'none');
  e.innerHTML = inner;
  return e;
}

/** The YaldAir plane from above, nose to the right, with a plaster on one wing. */
const plane = (): SVGSVGElement =>
  svg(
    'ya-plane',
    '-24 -24 48 48',
    `<path class="ya-plane-w" d="M5-3-6-22h-5l5 19zM5 3-6 22h-5L-6 3zM-15-2l-5-8h-3l2 8zM-15 2l-5 8h-3l2-8z"/>
     <path class="ya-plane-b" d="M23 0c0 2.6-4 4-9 4h-29c-4 0-7-1.600-7-4s3-4 7-4h29c5 0 9 1.400 9 4z"/>
     <path class="ya-plane-t" d="M-15-4h4v8h-4zM15-3.900c4 .400 7 1.700 7.800 3.900h-7.800z"/>
     <path class="ya-plane-p" d="m-6.500-17 6 4-1.300 2.400-6-4z"/>`,
  );

/** The land under the route: plain blobs on a map that is 600 by 200. */
const LAND = `<path d="M-10 40q30-40 80-34t70 30q30 30-6 44t-48 40q-24 34-56 22T-10 120z"/>
  <path d="M196 214q-10-44 28-58t62 6 50 20 22 40z"/>
  <path d="M262-12q14 40 60 34t60 18q26 26 58 6t30-60z"/>
  <path d="M452 150q-6-38 34-40t42-34 60-26 40 40v80q-40 44-94 36t-82-56z"/>
  <path d="M170 82q14-16 30-4t-4 22-26-18zM408 176q12-10 22 0t-8 14-14-14z"/>`;

/** The flown part of the route, the part ahead, and the way past the landing. */
function route(
  today: number,
  x: (s: number) => number,
  y: (h: number) => number,
  after: { from: number; to: number } | null,
): string {
  const whole = arcPath(1, x, y);
  return `<path class="ya-way" d="${whole}"/>
    <path class="ya-flown" d="${arcPath(today, x, y)}"/>
    ${after === null ? '' : `<path class="ya-after" d="M${after.from} ${y(0)}H${after.to}"/>`}`;
}

/** One bar with its words. The work bar also marks the way that the time is ahead of the work. */
function bar(kind: 'time' | 'work', p: Progress): HTMLElement {
  const share = kind === 'time' ? p.time : p.work;
  const row = el('span', `ya-bar ya-bar-${kind}`);
  const words = el('span', 'ya-bar-w', kind === 'time' ? 'Time ' : 'Work ');
  words.append(el('b', '', pct(share)));
  // An empty bar would say that nothing is done.
  if (share === null) {
    row.append(words);
    return row;
  }
  const track = el('span', 'ya-bar-t');
  const fill = el('i', 'ya-bar-f');
  fill.style.width = `${(share * 100).toFixed(2)}%`;
  track.append(fill);
  if (kind === 'work' && p.work !== null && p.time > p.work) {
    const gap = el('i', 'ya-bar-gap', p.time - p.work > 0.2 ? 'Mind the gap' : '');
    gap.style.left = `${(p.work * 100).toFixed(2)}%`;
    gap.style.width = `${((p.time - p.work) * 100).toFixed(2)}%`;
    track.append(gap);
  }
  row.append(words, track);
  return row;
}

const dotClass = (p: Place): string =>
  `ya-dot ya-k-${p.kind} ya-s-${p.state ?? 'none'}${p.on ? '' : ' ya-undated'}`;

/** The state and the date of a place in plain words: `Done, Dec 23`, `Next, Date open`. */
function stateWords(p: Place, ref: string): string {
  const date = p.on ? dateWords(p.on, ref) : 'Date open';
  if (p.kind === 'start') return `Takeoff, ${date}`;
  if (p.kind === 'end') return `Landing, ${date}`;
  if (p.state === 'done') return p.on ? `Done, ${date}` : 'Done';
  if (p.state === 'late') return p.on ? `Late, was due ${date}` : 'Late';
  if (p.kind === 'bonus') return `After landing, ${date}`;
  return `${p.state === 'next' ? 'Next' : 'Ahead'}, ${date}`;
}

const logo = (): HTMLElement => {
  const e = el('span', 'ya-logo', 'Yald');
  e.append(el('i', '', 'Air'));
  return e;
};

export function createMap(host: HTMLElement): FlightMap {
  const root = el('div', 'ya-map');
  const small = el('button', 'ya-mm ya-dark');
  small.type = 'button';
  small.setAttribute('aria-haspopup', 'dialog');
  const veil = el('div', 'ya-veil');
  veil.hidden = true;
  root.append(small, veil);
  host.append(root);

  let shown: { route: RouteFile; places: Place[]; p: Progress } | null = null;
  let key: string | null = null;

  function drawSmall(): void {
    const screen = el('span', 'ya-mm-screen');
    screen.append(svg('ya-land', '0 0 600 200', LAND, true));
    const lip = el('span', 'ya-mm-lip');
    small.disabled = !shown;
    if (!shown) {
      small.setAttribute('aria-label', 'No flight plan yet');
      const none = el('span', 'ya-mm-none', 'No flight plan yet');
      none.prepend(plane());
      screen.append(none);
      lip.append(logo(), el('span', 'ya-joke', 'Please stay in your seat'));
      small.replaceChildren(screen, lip);
      return;
    }
    const { places, p } = shown;
    const words = dayWords(p);
    const to = headingTo(places);
    const late = to?.state === 'late';

    const top = el('span', 'ya-mm-top');
    top.append(el('b', '', words.day), el('span', 'ya-mm-left', words.left));
    const next = el('span', 'ya-mm-next');
    next.append(
      el('i', late ? 'ya-late' : '', late ? 'Late' : 'Next stop'),
      el('span', '', to?.title),
    );

    // All places are shares of the way, so this map needs no size from the page.
    const sky = el('span', 'ya-mm-sky');
    const way = el('span', 'ya-mm-way');
    const high = (h: number): number => 86 - h * 44;
    way.append(
      svg(
        'ya-route',
        '0 0 100 100',
        route(p.time, (s) => s * 100, high, null),
        true,
      ),
    );
    for (const q of places) {
      if (q.kind === 'bonus') continue;
      const dot = el('i', dotClass(q));
      dot.style.left = `${(q.s * 100).toFixed(2)}%`;
      dot.style.top = `${high(arc(q.s)).toFixed(1)}%`;
      way.append(dot);
    }
    if (places.some((q) => q.kind === 'bonus')) way.append(el('i', 'ya-mm-bonus'));
    const here = el('span', 'ya-here');
    here.style.left = `${(p.time * 100).toFixed(2)}%`;
    here.style.top = `${high(arc(p.time)).toFixed(1)}%`;
    const jet = plane();
    // The route is about 15 times as wide as it is high, so the plane turns only a little.
    jet.style.rotate = `${((p.time - 0.5) * 28).toFixed(1)}deg`;
    here.append(jet);
    way.append(here);
    sky.append(logo(), way);

    screen.append(top, sky, bar('time', p), bar('work', p), next);
    lip.append(el('span', 'ya-joke', joke(p.day)), el('span', 'ya-mm-tap', 'Tap for the map'));
    small.setAttribute(
      'aria-label',
      `Flight map. ${words.day}, ${words.left}. Time ${pct(p.time)}, work ${pct(p.work)}. ` +
        `${late ? 'Late' : 'Next stop'}: ${to?.title ?? ''}. Opens the large map.`,
    );
    small.replaceChildren(screen, lip);
  }

  /** The large map with a label at each place, or null when the labels do not fit. */
  function drawSky(sky: HTMLElement): boolean {
    if (!shown) return false;
    const { places, p, route: file } = shown;
    const W = sky.clientWidth;
    const H = sky.clientHeight;
    const bonus = places.filter((q) => q.kind === 'bonus').length;
    const x0 = 46;
    const x1 = W - 46 - (bonus ? 34 + bonus * 56 : 0);
    const x = (s: number): number => x0 + s * (x1 - x0);
    let nth = 0;
    const across = places.map((q) => (q.kind === 'bonus' ? x1 + 34 + ++nth * 56 : x(q.s)));
    const labels = layLabels(across, W, LABEL);
    if (!labels) return false;
    const cards = places.map((q, i) => {
      const card = label(q, file.start.on);
      card.style.left = `${labels.at[i]?.left ?? 0}px`;
      card.style.width = `${labels.width}px`;
      return card;
    });
    sky.replaceChildren(...cards);
    // A note makes a label higher, so the page measures the labels once and gives the rest to
    // the sky.
    const high = cards.map((c) => c.offsetHeight);
    const row = (over: boolean): number =>
      Math.max(0, ...high.filter((_, i) => labels.at[i]?.over === over));
    const free = H - row(true) - row(false);
    if (free < SKY.min) return false;
    const mid = Math.min(SKY.max, free);
    const edgeOver = row(true) + (free - mid) / 2;
    const edgeUnder = edgeOver + mid;
    const base = edgeUnder - 34;
    const lift = Math.min(200, mid - 34 - 58);
    const y = (h: number): number => base - h * lift;
    const spots = places.map((q, i) => ({
      x: across[i] ?? 0,
      y: y(q.kind === 'bonus' ? 0 : arc(q.s)),
    }));

    const lines = spots.map((q, i) => {
      const l = labels.at[i];
      const card = cards[i];
      if (!l || !card) return '';
      card.style.top = `${l.over ? edgeOver - (high[i] ?? 0) : edgeUnder}px`;
      const cx = l.left + labels.width / 2;
      const bend = l.over ? base - lift - 16 : base + 14;
      return `<path class="ya-lead" d="M${q.x.toFixed(1)} ${q.y.toFixed(1)}V${bend}L${cx.toFixed(1)} ${l.over ? edgeOver : edgeUnder}"/>`;
    });
    const end = spots.at(-1)?.x ?? x1;
    const land = svg('ya-land', '0 0 600 200', LAND, true);
    const way = svg(
      'ya-route',
      `0 0 ${W} ${H}`,
      `${lines.join('')}<path class="ya-runway" d="M${x1 - 6} ${base}h50"/>
       <path class="ya-runway-c" d="M${x1 + 10} ${base}h30"/>
       ${route(p.time, x, y, bonus ? { from: x1 + 48, to: end } : null)}`,
    );
    sky.prepend(land, way);
    spots.forEach((q, i) => {
      const place = places[i];
      if (!place) return;
      const dot = el('i', dotClass(place));
      dot.style.left = `${q.x}px`;
      dot.style.top = `${q.y}px`;
      sky.append(dot);
    });
    const here = el('span', 'ya-here');
    here.style.left = `${x(p.time)}px`;
    here.style.top = `${y(arc(p.time))}px`;
    const jet = plane();
    const slope = (4 * lift * (2 * p.time - 1)) / (x1 - x0);
    jet.style.rotate = `${((Math.atan(slope) * 180) / Math.PI).toFixed(1)}deg`;
    here.append(jet, el('b', '', 'Today'));
    sky.append(here);
    return true;
  }

  function label(q: Place, ref: string): HTMLElement {
    const card = el('div', `ya-stop ya-k-${q.kind} ya-s-${q.state ?? 'none'}`);
    card.append(el('span', 'ya-stop-s', stateWords(q, ref)), el('b', '', q.title));
    if (q.note) card.append(el('p', '', q.note));
    return card;
  }

  /** The route from top to bottom, with the plane between two stops. */
  function drawList(box: HTMLElement): HTMLElement | null {
    if (!shown) return null;
    const { places, p, route: file } = shown;
    const list = el('ol', 'ya-list');
    const flown = passed(places, p.time);
    const rows = places.map((q, i) => {
      const li = el('li', i < flown ? 'ya-past' : '');
      li.append(el('i', dotClass(q)), label(q, file.start.on));
      return li;
    });
    const here = el('li', 'ya-list-here');
    const jet = plane();
    jet.style.rotate = '90deg';
    here.append(jet, el('b', '', `Today, ${dayWords(p).day}`));
    rows.splice(flown, 0, here);
    list.append(...rows);
    box.replaceChildren(list);
    return here;
  }

  function drawLarge(): void {
    if (!shown) return;
    const { p, route: file } = shown;
    const words = dayWords(p);
    const box = el('div', 'ya-seat ya-dark');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'Flight map');

    const head = el('div', 'ya-seat-head');
    const facts = el('div', 'ya-seat-facts');
    facts.append(el('b', '', words.day), el('span', '', words.left));
    const x = el('button', 'ya-x', '×');
    x.type = 'button';
    x.setAttribute('aria-label', 'Close the map');
    x.onclick = close;
    head.append(logo(), facts, el('span', 'ya-joke', joke(p.day)), x);

    const body = el('div', 'ya-seat-body');
    const sky = el('div', 'ya-sky');
    const bars = el('div', 'ya-seat-bars');
    bars.append(bar('time', p), bar('work', p), legs(file));
    body.append(sky, bars);
    box.append(head, body, el('span', 'ya-jack'));
    veil.replaceChildren(box);

    if (!drawSky(sky)) {
      box.classList.add('ya-tall');
      const here = drawList(sky);
      body.prepend(bars);
      // The list starts at the plane, with the last stops still in view.
      if (here) body.scrollTop = here.offsetTop - body.clientHeight * 0.45;
    }
    x.focus({ preventScroll: true });
  }

  function legs(file: RouteFile): HTMLElement {
    const box = el('div', 'ya-legs');
    if (!file.legs.length) box.append(el('span', '', 'Work: Not known yet'));
    for (const leg of file.legs) {
      const item = el('span', `ya-leg ya-leg-${leg.state}`);
      const word = { done: 'Done', now: 'Now', ahead: 'Ahead' }[leg.state];
      item.append(
        el('i', '', word),
        el('b', '', leg.title),
        // The feed spreads the runs evenly over the steps, so the number is not exact.
        el(
          'span',
          '',
          `${leg.state === 'now' ? 'about ' : ''}${num(leg.done)} of ${num(leg.of)} runs`,
        ),
      );
      box.append(item);
    }
    return box;
  }

  function onKey(ev: KeyboardEvent): void {
    // A page that is not in view keeps its hands off the keys.
    if (veil.closest('[data-active="false"]')) return;
    if (ev.key === 'Escape') {
      ev.stopPropagation();
      close();
    } else if (ev.key === 'Tab') {
      // The close button is the only control of the open map.
      ev.preventDefault();
      veil.querySelector<HTMLElement>('.ya-x')?.focus();
    }
  }
  const onResize = (): void => drawLarge();

  function open(): void {
    if (!shown || !veil.hidden) return;
    veil.hidden = false;
    drawLarge();
    addEventListener('keydown', onKey, true);
    addEventListener('resize', onResize);
  }
  function close(): void {
    if (veil.hidden) return;
    veil.hidden = true;
    veil.replaceChildren();
    removeEventListener('keydown', onKey, true);
    removeEventListener('resize', onResize);
    small.focus({ preventScroll: true });
  }
  small.onclick = open;
  veil.onclick = (ev) => {
    if (ev.target === veil) close();
  };

  return {
    root,
    screen: small,
    update(file, nowMs) {
      const next = file ? `${file.built_at} ${new Date(nowMs).toDateString()}` : '';
      if (next === key) return;
      key = next;
      shown = file
        ? { route: file, places: placeStops(file, nowMs), p: progress(file, nowMs) }
        : null;
      drawSmall();
      if (!shown) close();
      else if (!veil.hidden) drawLarge();
    },
    open,
    close,
    isOpen: () => !veil.hidden,
  };
}
