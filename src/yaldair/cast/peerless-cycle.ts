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

/**
 * The aura that has its turn at a time, and the seconds since its show began. Below 0 is the
 * pause before the show. `seconds` is any clock in seconds, for example the wall clock.
 */
export function auraAt(seconds: number): { name: AuraName; s: number } {
  let left = ((seconds % PERIOD) + PERIOD) % PERIOD;
  for (const name of AURAS) {
    const span = GAP + SHOW[name];
    if (left < span) return { name, s: left - GAP };
    left -= span;
  }
  // The sum of the spans can be one rounding step below PERIOD.
  return { name: AURAS[0], s: -GAP };
}
