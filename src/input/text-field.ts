// The shared test of the room's key handlers on `window`: a key press that comes from a text
// field (an input for text, a text area, a select, or an editable element) is for that field, so
// the room does nothing with it. No DOM types are needed, so Vitest can test it.

/** The input types that take no typing. A key press on them can still move the room. */
const NOT_TEXT = [
  'button',
  'checkbox',
  'color',
  'file',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
];

/** True when the event comes from a text field. */
export function fromTextField(event: { readonly target: unknown }): boolean {
  const t = event.target;
  if (typeof t !== 'object' || t === null) return false;
  const el = t as { tagName?: unknown; type?: unknown; isContentEditable?: unknown };
  if (el.isContentEditable === true) return true;
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag !== 'INPUT') return false;
  const type = typeof el.type === 'string' ? el.type.toLowerCase() : 'text';
  return !NOT_TEXT.includes(type);
}
