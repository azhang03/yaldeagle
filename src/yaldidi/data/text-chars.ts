// The character patterns of a Yaldidi text. The upload check (check.ts) and the note function
// (../note.ts) both use them, so the two cannot drift. This module imports nothing, so the note
// function on Vercel loads no more than it needs.

/**
 * `text:chars`: a line break, a control character (C0, DEL, C1), or an invisible format or
 * bidi character. U+200D passes, because emoji need it.
 */
export const YALDIDI_TEXT_CHARS =
  /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b\u200c\u200e\u200f\u2028-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/;

/**
 * A text that only looks blank: white space and the filler characters that show nothing (Hangul
 * fillers U+115F, U+1160, U+3164, and the blank Braille pattern U+2800).
 */
export const YALDIDI_BLANK = /^[\s\u115f\u1160\u2800\u3164]*$/u;
