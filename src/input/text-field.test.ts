import { describe, expect, it } from 'vitest';
import { fromTextField } from './text-field';

const from = (target: unknown) => fromTextField({ target });

describe('fromTextField', () => {
  it('is true for an input for text, a text area, a select, and an editable element', () => {
    expect(from({ tagName: 'INPUT', type: 'text' })).toBe(true);
    expect(from({ tagName: 'INPUT', type: 'search' })).toBe(true);
    expect(from({ tagName: 'INPUT' })).toBe(true);
    expect(from({ tagName: 'TEXTAREA' })).toBe(true);
    expect(from({ tagName: 'SELECT' })).toBe(true);
    expect(from({ tagName: 'DIV', isContentEditable: true })).toBe(true);
  });

  it('is false for the page, a button, a check box, and no target', () => {
    expect(from({ tagName: 'BODY', isContentEditable: false })).toBe(false);
    expect(from({ tagName: 'BUTTON' })).toBe(false);
    expect(from({ tagName: 'INPUT', type: 'checkbox' })).toBe(false);
    expect(from({ tagName: 'INPUT', type: 'submit' })).toBe(false);
    expect(from(null)).toBe(false);
    // The window as a target: it has no tag name.
    expect(from({ location: {} })).toBe(false);
  });
});
