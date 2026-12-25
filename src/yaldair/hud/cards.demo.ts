// The dev page of the cards and the departures board: /?crash=cards. The buttons open each card,
// the board to read, and a replay time. &open=<subject|panel> opens one at the start.
import { Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { createClock } from '../../lib/clock';
import { DEV_YALDAIR_FEED_URL } from '../data/feed-paths';
import { createFeed } from '../data/feed';
import { LIVE_DELAY_MS, buildModel, stateAt, type Model } from '../data/model';
import { wallNow } from '../now';
import { DEAD, STILL, type Layout } from '../scene/layout';
import type { Demo } from '../scene/types';
import { createBoardTexture } from './board';
import { boardPage, type BoardPage } from './board-content';
import { createBoardPanel } from './board-panel';
import type { HudContext, Subject } from './card-content';
import { createCard } from './cards';

export function demo(layout: Layout): Demo {
  const host = document.querySelector<HTMLElement>('#yaldaq');
  if (!host) throw new Error('No #yaldaq.');
  host.classList.add('ya-ui');
  const card = createCard(host, { onClose: () => {} });
  const panel = createBoardPanel(host, { onClose: () => {} });
  const board = createBoardTexture({ w: 768, h: 324 });

  const { u, y, w, h } = layout.board;
  const mesh = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ map: board.texture }));
  mesh.position.set(u, y, layout.bounds.v0);
  const root = new Group();
  root.add(mesh);

  const feed = createFeed(DEV_YALDAIR_FEED_URL, { now: wallNow });
  let model: Model | null = null;
  const live = (): number => wallNow() - LIVE_DELAY_MS;
  const clock = createClock(
    () => ({ start: model?.start ?? 0, end: model?.end ?? wallNow() }),
    { t: null, speed: null, paused: false },
    live,
  );
  feed.onChange(() => {
    model = feed.files ? buildModel(feed.files) : null;
    clock.goLive();
  });
  feed.start();

  let ctx: HudContext | null = null;
  let page: BoardPage | null = null;
  let sinceRead = 1;
  const open = (name: string): void => {
    if (name === 'panel') panel.open();
    else card.show(name as Subject);
  };
  const first = new URLSearchParams(location.search).get('open');
  if (first) open(first);

  const subjects: Subject[] = [...STILL, 'dragon', 'camel', ...DEAD];
  const back = (hours: number) => () => clock.seek(clock.t - hours * 3600_000);
  return {
    root,
    buttons: {
      ...Object.fromEntries(subjects.map((s) => [s, () => card.show(s)])),
      panel: () => panel.open(),
      'close card': () => card.hide(),
      '3 h back': back(3),
      live: () => clock.goLive(),
    },
    update(dt, t) {
      clock.tick(dt);
      sinceRead += dt;
      if (sinceRead > 0.25) {
        sinceRead = 0;
        ctx = model ? { view: stateAt(model, clock.t), model, nowMs: wallNow(), old: null } : null;
        page = boardPage(ctx, t);
        card.update(ctx);
        panel.update(ctx);
      }
      if (page) board.update(page, dt);
    },
  };
}
