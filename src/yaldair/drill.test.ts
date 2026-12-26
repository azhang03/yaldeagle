import { describe, expect, it } from 'vitest';
import { DRILL_STAY_S, DRILL_WAIT_S, DRILL_WORD, createDrill } from './drill';

function setup(asked = true) {
  const seen = { up: false, still: false, text: null as string | null };
  const drill = createDrill(asked, {
    help(on, still) {
      seen.up = on;
      seen.still = still;
    },
    say(_who, text) {
      seen.text = text;
    },
  });
  return { drill, seen };
}
const REAL = 'Left needs a person.';

describe('the drill', () => {
  it('never starts without the address option', () => {
    const { drill, seen } = setup(false);
    drill.update(DRILL_WAIT_S + 1);
    expect(seen.up).toBe(false);
    expect(seen.text).toBeNull();
  });

  it('raises him, says that it is a drill, and ends by itself', () => {
    const { drill, seen } = setup();
    drill.update(DRILL_WAIT_S - 1);
    expect(seen.up).toBe(false);
    drill.update(1);
    expect(seen).toEqual({ up: true, still: false, text: DRILL_WORD });
    // The feed says "nobody" some times each second. That does not end the drill.
    drill.help(false, false);
    drill.say(null);
    expect(seen).toEqual({ up: true, still: false, text: DRILL_WORD });
    drill.update(DRILL_STAY_S);
    expect(seen).toEqual({ up: false, still: false, text: null });
  });

  it('lets a real call come first, and keeps him up after the drill', () => {
    const { drill, seen } = setup();
    drill.update(DRILL_WAIT_S);
    drill.help(true, false);
    drill.say(REAL);
    expect(seen.text).toBe(REAL);
    drill.update(DRILL_STAY_S);
    expect(drill.on).toBe(false);
    expect(seen.up).toBe(true);
    expect(seen.text).toBe(REAL);
  });

  it('starts again after the view closed', () => {
    const { drill, seen } = setup();
    drill.update(DRILL_WAIT_S);
    drill.restart();
    expect(seen).toEqual({ up: false, still: true, text: null });
    drill.update(DRILL_WAIT_S);
    expect(seen.up).toBe(true);
  });
});
