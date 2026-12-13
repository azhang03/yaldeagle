// The sizes of the open corkboard in design pixels (corkboard.ts and corkboard.css). The board
// has one design size and one scale. corkboard.ts puts these values on the board as CSS custom
// properties, so the CSS and the test use the same numbers. No DOM, no Three.js.

/** The design size of the board (frame and cork). It fits 1280 by 720 at scale 1. */
export const DESIGN_W = 1240;
export const DESIGN_H = 580;

export const COLS = 4;
export const ROWS = 2;

/** The frame, the head with the title, the cork, and the gaps between the places. */
export const FRAME_PAD_TOP = 6;
export const FRAME_PAD_BOTTOM = 14;
export const FRAME_PAD_X = 22;
export const HEAD_H = 36;
/** The cork has more room above the notes, for the tape and the stickers. */
export const CORK_PAD_TOP = 15;
export const CORK_PAD_BOTTOM = 9;
export const CORK_PAD_X = 20;
export const ROW_GAP = 14;
export const COL_GAP = 18;

/** The height and the width of one place. */
export const ROW_H =
  (DESIGN_H -
    FRAME_PAD_TOP -
    FRAME_PAD_BOTTOM -
    HEAD_H -
    CORK_PAD_TOP -
    CORK_PAD_BOTTOM -
    ROW_GAP) /
  ROWS;
export const PLACE_W = (DESIGN_W - 2 * FRAME_PAD_X - 2 * CORK_PAD_X - (COLS - 1) * COL_GAP) / COLS;

/** The type of a note: font size and line height of the text, the name, and the reply. */
export const TEXT_LINE = 12 * 1.36;
export const REPLY_LINE = 12 * 1.34;
/** The padding of the paper (top and bottom) and the name line under the text. */
export const PAPER_PAD = 13 + 12;
export const NAME_H = 5 + 15 * 1.1;
/** The space between the paper and the reply tag, and the padding of the tag (top and bottom). */
export const TAG_GAP = 7;
export const TAG_PAD = 6 + 8;

/** The largest turn of a note on the board (degrees) and its largest offset down (px). */
export const MAX_TURN = 3;
export const MAX_DY = 9 * 0.6 * 0.4;
/**
 * How far the turn and the offset can move the bottom of a note under its place. The paper and
 * the tag turn about 3 degrees at most, and each is at most as wide as the place.
 */
export const TILT = (PLACE_W / 2) * Math.sin((MAX_TURN * Math.PI) / 180) + MAX_DY;

/** The caps of a note with a reply: the paper, its text, and the body of the tag. */
export const PAPER_CAP_REPLY = 129;
export const TEXT_CAP_REPLY = PAPER_CAP_REPLY - PAPER_PAD - NAME_H;
export const REPLY_BODY_CAP = 82;
/** The caps of a note with no reply. */
export const PAPER_CAP = Math.floor(ROW_H - TILT);
export const TEXT_CAP = PAPER_CAP - PAPER_PAD - NAME_H;

/** The height that a note with a reply can take at most, with its turn and its offset. */
export const NOTE_MAX_H_REPLY = PAPER_CAP_REPLY + TAG_GAP + TAG_PAD + REPLY_BODY_CAP + TILT;
/** The height that a note with no reply can take at most. */
export const NOTE_MAX_H = PAPER_CAP + TILT;

/** The values that corkboard.ts puts on the board as CSS custom properties. */
export const LAYOUT_VARS: Readonly<Record<string, string>> = {
  '--kb-frame-pad': `${FRAME_PAD_TOP}px ${FRAME_PAD_X}px ${FRAME_PAD_BOTTOM}px`,
  '--kb-head-h': `${HEAD_H}px`,
  '--kb-cork-pad': `${CORK_PAD_TOP}px ${CORK_PAD_X}px ${CORK_PAD_BOTTOM}px`,
  '--kb-gap': `${ROW_GAP}px ${COL_GAP}px`,
  '--kb-tag-gap': `${TAG_GAP}px`,
  '--kb-paper-cap': `${PAPER_CAP}px`,
  '--kb-text-cap': `${TEXT_CAP}px`,
  '--kb-paper-cap-reply': `${PAPER_CAP_REPLY}px`,
  '--kb-text-cap-reply': `${TEXT_CAP_REPLY}px`,
  '--kb-reply-cap': `${REPLY_BODY_CAP}px`,
};
