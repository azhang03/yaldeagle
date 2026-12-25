// The flight map, the status pill, and the black box with the dev feed: /?crash=displays.
// ?t=<ISO time> starts a replay there. ?map and ?box start with that part open.
import { Group } from 'three';
import { createClock, type Clock } from '../../lib/clock';
import { DEV_YALDAIR_FEED_URL } from '../data/feed-paths';
import { createFeed } from '../data/feed';
import { LIVE_DELAY_MS, buildModel, ms, staleSince, type Model } from '../data/model';
import { wallNow } from '../now';
import type { Demo } from '../scene/types';
import { createMap } from './map';
import { createReplay, type Replay } from './replay';
import { createStatus } from './status';

export function demo(): Demo {
  const host = document.getElementById('yaldaq');
  if (!host) throw new Error('No #yaldaq.');
  host.classList.add('ya-ui');
  const q = new URLSearchParams(location.search);
  const feed = createFeed(DEV_YALDAIR_FEED_URL, { now: wallNow });
  const map = createMap(host);
  const pill = createStatus(host);
  let model: Model | null = null;
  let clock: Clock | null = null;
  let box: Replay | null = null;

  feed.onChange(() => {
    model = feed.files ? buildModel(feed.files) : null;
    if (box) box.root.hidden = !model;
    if (!model) return;
    if (!clock) {
      const t = q.get('t');
      clock = createClock(
        () => ({ start: model?.start ?? 0, end: model?.end ?? 0 }),
        { t: t ? ms(t) : null, speed: null, paused: false },
        () => wallNow() - LIVE_DELAY_MS,
      );
    }
    if (box) box.setModel(model);
    else {
      box = createReplay(host, {
        clock,
        model: () => {
          if (!model) throw new Error('No model.');
          return model;
        },
        loadDay: (d) => feed.loadDay(d),
        now: wallNow,
      });
      if (q.has('box')) box.setOpen(true);
    }
    map.update(model.files.route, wallNow());
    if (q.has('map')) map.open();
  });
  feed.start();

  return {
    root: new Group(),
    update(dt) {
      const now = wallNow();
      map.update(model?.files.route ?? null, now);
      if (!model || !clock || !box) {
        const kind = feed.status === 'live' ? 'connecting' : feed.status;
        pill.update({ kind, t: null, since: null, recordingSince: null });
        return;
      }
      clock.tick(dt);
      const since = staleSince(model, now);
      const rec = model.files.live.recording_since;
      pill.update({
        kind: clock.live ? (since === null ? 'live' : 'stale') : 'replay',
        t: clock.t,
        since,
        recordingSince: rec ? ms(rec) : null,
      });
      box.update();
    },
  };
}
