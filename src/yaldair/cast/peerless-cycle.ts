// The idle cycle of Peerless: which aura shows at a time of the wall clock. All visitors see the
// same aura at the same moment, and a visitor who comes in can find any aura in the middle of its
// show. No Three.js, so Vitest can test it.

export const AURAS = ['centipede', 'spider', 'bee'] as const;
export type AuraName = (typeof AURAS)[number];

/** The seconds of one show of each aura, its start and its end included. */
export const SHOW: Readonly<Record<AuraName, number>> = { centipede: 17, spider: 26, bee: 15 };
/** The pause before each aura, in seconds. */
export const GAP = 1.4;
/** The seconds of one whole cycle. */
export const PERIOD = AURAS.reduce((sum, name) => sum + GAP + SHOW[name], 0);

/** The second of the cycle at which the show of an aura starts. */
export function startOf(aura: AuraName): number {
  let at = GAP;
  for (const name of AURAS) {
    if (name === aura) break;
    at += SHOW[name] + GAP;
  }
  return at;
}

/** The aura that has its turn, and the seconds since its show began. Below 0: the pause before it. */
export interface Turn {
  name: AuraName;
  s: number;
}

/**
 * Finds the turn at a time. `seconds` is any clock in seconds, for example the wall clock. It
 * writes into `out`, so a caller that asks in each frame gives its own object.
 */
export function auraAt(seconds: number, out: Turn = { name: AURAS[0], s: 0 }): Turn {
  let left = ((seconds % PERIOD) + PERIOD) % PERIOD;
  // The sum of the spans can be one rounding step below PERIOD. Then the first pause starts.
  out.name = AURAS[0];
  out.s = -GAP;
  for (const name of AURAS) {
    const span = GAP + SHOW[name];
    if (left < span) {
      out.name = name;
      out.s = left - GAP;
      break;
    }
    left -= span;
  }
  return out;
}
