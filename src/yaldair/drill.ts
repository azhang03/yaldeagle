// The drill: the address option ?malediction shows what happens when a PC needs a person, while
// nothing is wrong. The words on the page say that it is a drill. A real call during it comes
// first. No DOM and no Three.js, so Vitest tests it.
import type { ScenePort } from './director';

export const DRILL_WORD = 'This is only a drill.';
/** He rises after this time in the view (s). The lift ends first, and the room shows for a moment. */
export const DRILL_WAIT_S = 5;
/** He stays up for this time (s). Then he sits down, and the room comes back. */
export const DRILL_STAY_S = 60;

export interface Drill {
  /** He is up for the drill. */
  readonly on: boolean;
  /** What the feed says: a PC needs a person. */
  help(called: boolean, still: boolean): void;
  /** The words of a real call. null: there is none. */
  say(text: string | null): void;
  update(dt: number): void;
  /** The view closed, so the drill starts from the beginning at the next look. */
  restart(): void;
}

export function createDrill(asked: boolean, scene: Pick<ScenePort, 'help' | 'say'>): Drill {
  let on = false;
  let age = 0;
  let called = false;
  let call: string | null = null;

  const speak = (): void =>
    scene.say('peerless', call ?? (on ? DRILL_WORD : null), Number.POSITIVE_INFINITY);
  function set(next: boolean, still: boolean): void {
    if (next === on) return;
    on = next;
    scene.help(called || on, still);
    speak();
  }

  return {
    get on() {
      return on;
    },
    help(want, still) {
      called = want;
      scene.help(called || on, still);
    },
    say(text) {
      call = text;
      speak();
    },
    update(dt) {
      if (!asked) return;
      age += dt;
      set(age >= DRILL_WAIT_S && age < DRILL_WAIT_S + DRILL_STAY_S, false);
    },
    restart() {
      age = 0;
      set(false, true);
    },
  };
}
