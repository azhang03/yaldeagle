import './style.css';
import './switch.css';
import { startSwitch } from './switch';

const firmHost = document.getElementById('yaldaq');
const skyHost = document.getElementById('yaldawn');
const params = new URLSearchParams(location.search);

/** Dev only: shows one host alone, in place of the site. */
function alone(host: HTMLElement): void {
  document.getElementById('nick')?.setAttribute('data-active', 'false');
  document.getElementById('view-toggle')?.setAttribute('hidden', '');
  host.dataset.active = 'true';
}

// Dev only: ?badges shows all 16 staff badges of the YALDAQ firm. ?cast shows each figure of the
// YALDAWN sky with buttons for its acts. ?pages lists each document of the record (with its own
// options ?open= and ?stale). ?crash=<names> shows models of the crash view. ?firm shows the old
// YALDAQ firm, as it was before the crash (it needs YALDAQ_FEED_DIR).
if (import.meta.env.DEV && firmHost && params.has('badges')) {
  alone(firmHost);
  void import('./yaldaq/badge/gallery').then((m) => m.mountGallery(firmHost));
} else if (import.meta.env.DEV && skyHost && params.has('cast')) {
  alone(skyHost);
  void import('./yaldawn/scene/cast/gallery').then((m) => m.mountCastGallery(skyHost));
} else if (import.meta.env.DEV && skyHost && params.has('pages')) {
  alone(skyHost);
  void import('./yaldawn/pages/gallery').then((m) => m.mountPagesGallery(skyHost));
} else if (import.meta.env.DEV && firmHost && params.has('crash')) {
  alone(firmHost);
  void import('./yaldair/scene/gallery').then((m) => m.mountCrashGallery(firmHost));
} else if (import.meta.env.DEV && firmHost && params.has('firm')) {
  alone(firmHost);
  void import('./yaldaq/entry').then((m) =>
    m.mountFirm(firmHost, { onVisitChange() {} }).setActive(true),
  );
} else {
  startSwitch();
}
