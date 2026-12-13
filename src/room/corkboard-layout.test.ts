import { describe, expect, it } from 'vitest';
import {
  NOTE_MAX_H,
  NOTE_MAX_H_REPLY,
  REPLY_BODY_CAP,
  REPLY_LINE,
  ROW_H,
  TEXT_CAP,
  TEXT_CAP_REPLY,
  TEXT_LINE,
  TILT,
} from './corkboard-layout';

describe('the layout of the open corkboard, in design pixels', () => {
  it('has rows of about 243 px', () => {
    expect(ROW_H).toBe(243);
  });

  it('keeps a note with a reply inside its place, with the turn and the offset', () => {
    expect(TILT).toBeGreaterThan(9);
    expect(NOTE_MAX_H_REPLY).toBeLessThanOrEqual(ROW_H);
  });

  it('keeps a note with no reply inside its place', () => {
    expect(NOTE_MAX_H).toBeLessThanOrEqual(ROW_H);
  });

  it('has room for the normal worst case: 5 lines of text and 5 lines of reply', () => {
    // A text of 160 characters with words takes 5 lines on the board, and a reply of 120
    // characters with the name "Yaldidi" at its start takes 5 lines.
    expect(TEXT_CAP_REPLY).toBeGreaterThanOrEqual(5 * TEXT_LINE);
    expect(REPLY_BODY_CAP).toBeGreaterThanOrEqual(5 * REPLY_LINE);
    expect(TEXT_CAP).toBeGreaterThanOrEqual(10 * TEXT_LINE);
  });
});
