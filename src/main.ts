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
// YALDAWN sky with buttons for its acts.
if (import.meta.env.DEV && firmHost && params.has('badges')) {
  alone(firmHost);
  void import('./yaldaq/badge/gallery').then((m) => m.mountGallery(firmHost));
} else if (import.meta.env.DEV && skyHost && params.has('cast')) {
  alone(skyHost);
  void import('./yaldawn/scene/cast/gallery').then((m) => m.mountCastGallery(skyHost));
} else if (import.meta.env.DEV && skyHost && params.has('sky')) {
  // Temporary, until the switch knows the view: the sky alone.
  alone(skyHost);
  void import('./yaldawn/entry').then((m) =>
    m.mountSky(skyHost, { onVisitChange: () => {} }).setActive(true),
  );
} else {
  startSwitch();
}
