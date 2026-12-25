// The parts that the upload checks of the store's tracks share. No imports, so the Worker, the
// dev server, and Node can load it.

export type CheckResult = { ok: true } | { ok: false; rule: string };

/** True for an object from a JSON object literal (not an array, not a class instance). */
export function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const proto: unknown = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

/** Visits every object key at any depth. The visitor returns a rule to stop the walk. */
export function findKey(
  v: unknown,
  visit: (key: string, value: unknown) => string | null,
): string | null {
  if (Array.isArray(v)) {
    for (const item of v) {
      const found = findKey(item, visit);
      if (found) return found;
    }
    return null;
  }
  if (typeof v !== 'object' || v === null) return null;
  for (const [key, value] of Object.entries(v)) {
    const rule = visit(key, value) ?? findKey(value, visit);
    if (rule) return rule;
  }
  return null;
}
