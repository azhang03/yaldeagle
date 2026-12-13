// The pick order of a click in Nick's room: the eagle or an item. No DOM, no Three.js.

/**
 * True if the eagle takes the click: the pick of the eagle is on, and the eagle comes before each
 * shown item in `hits` (nearest first). A hidden item does not stop the ray. `hits` runs only
 * when the pick is on.
 */
export function eagleInFront<T>(
  canPick: boolean,
  hits: () => readonly T[],
  isEagle: (hit: T) => boolean,
  isShownItem: (hit: T) => boolean,
): boolean {
  if (!canPick) return false;
  for (const hit of hits()) {
    if (isEagle(hit)) return true;
    if (isShownItem(hit)) return false;
  }
  return false;
}
