// The departures board on the back wall: flaps on a canvas texture. When a letter changes, its
// flap turns through some other letters to the new one. The canvas is drawn only while a flap
// turns, at most 30 times a second.
import { CanvasTexture, SRGBColorSpace } from 'three';
import { COLS, ROWS, type BoardPage, type Tone } from './board-content';

const COLOR: Readonly<Record<Tone, string>> = {
  ink: '#f4f0e2',
  number: '#ffd45c',
  ok: '#6fe08a',
  warn: '#ffb347',
  err: '#ff7a6b',
  off: '#a9b1bd',
};
const BACK = '#0b0e14';
const FLAP = '#1c212b';
const LETTERS = 'ABCDEFGHIKLMNOPRSTUW0123456789';
const FONT = '"Arial Narrow", "Helvetica Neue", Arial, sans-serif';
/** The letters are stretched by this. */
const WIDE = 1.35;
/** One turn of a flap, in seconds. */
const TURN = 0.075;
const FRAME = 1 / 30;

interface Cell {
  /** The letter that shows, and the one that comes. */
  from: string;
  to: string;
  fromTone: Tone;
  /** The letter and the color at the end. */
  goal: string;
  tone: Tone;
  /** Turns left, and the time before the first one. */
  turns: number;
  wait: number;
  /** How far the present turn is, 0 to 1. */
  k: number;
}

export interface BoardTexture {
  readonly texture: CanvasTexture;
  update(rows: BoardPage, dt: number): void;
}

/** Makes the texture. `size` is the canvas in px, in the shape of the board (3.2 by 1.35). */
export function createBoardTexture(size: { w: number; h: number }): BoardTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size.w;
  canvas.height = size.h;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('The board has no 2D canvas.');
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  const pad = size.w * 0.02;
  const head = size.h * 0.2;
  const cw = (size.w - 2 * pad) / COLS;
  const ch = (size.h - head - pad) / ROWS;
  const gap = Math.max(1, cw * 0.06);
  const cells: Cell[] = Array.from({ length: COLS * ROWS }, () => ({
    from: ' ',
    to: ' ',
    fromTone: 'ink',
    goal: ' ',
    tone: 'ink',
    turns: 0,
    wait: 0,
    k: 0,
  }));
  let title = '';
  let side = '';
  let page: BoardPage | null = null;
  let since = 0;
  let moving = false;

  function drawHead(): void {
    if (!g) return;
    g.fillStyle = '#ffc233';
    g.fillRect(0, 0, size.w, head * 0.9);
    g.fillStyle = '#17130a';
    g.font = `900 ${head * 0.74}px ${FONT}`;
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillText(title, pad * 1.5, head * 0.48);
    g.textAlign = 'right';
    g.fillText(side, size.w - pad * 1.5, head * 0.48);
  }

  /** Half a flap with its letter. `fold` squeezes it toward the middle line. */
  function half(x: number, y: number, c: string, tone: Tone, up: boolean, fold: number): void {
    if (!g) return;
    const w = cw - gap;
    const h = ch - gap;
    const mid = y + h / 2;
    g.save();
    g.translate(0, mid);
    g.scale(1, fold);
    g.beginPath();
    g.rect(x, up ? -h / 2 : 0, w, h / 2);
    g.clip();
    g.fillStyle = FLAP;
    g.fillRect(x, -h / 2, w, h);
    if (c !== ' ') {
      // The flaps are wide, so the letters are too.
      g.fillStyle = COLOR[tone];
      g.translate(x + w / 2, h * 0.04);
      g.scale(WIDE, 1);
      g.fillText(c, 0, 0, (w * 0.96) / WIDE);
      g.scale(1 / WIDE, 1);
      g.translate(-x - w / 2, -h * 0.04);
    }
    if (fold < 1) {
      g.fillStyle = `rgba(0, 0, 0, ${(0.55 * (1 - fold)).toFixed(2)})`;
      g.fillRect(x, -h / 2, w, h);
    }
    g.restore();
  }

  function drawCell(i: number): void {
    const cell = cells[i];
    if (!cell || !g) return;
    const x = pad + (i % COLS) * cw + gap / 2;
    const y = head + Math.floor(i / COLS) * ch + gap / 2;
    g.fillStyle = BACK;
    g.fillRect(x - gap / 2, y - gap / 2, cw, ch);
    g.font = `900 ${ch * 0.98}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const { from, to, k } = cell;
    half(x, y, to, cell.tone, true, 1);
    half(x, y, k > 0.5 ? to : from, k > 0.5 ? cell.tone : cell.fromTone, false, 1);
    if (k > 0 && k <= 0.5) half(x, y, from, cell.fromTone, true, Math.max(0.02, 1 - 2 * k));
    if (k > 0.5 && k < 1) {
      half(x, y, from, cell.fromTone, false, 1);
      half(x, y, to, cell.tone, false, 2 * k - 1);
    }
    g.fillStyle = BACK;
    g.fillRect(x, y + (ch - gap) / 2 - Math.max(1, ch * 0.012), cw - gap, Math.max(2, ch * 0.024));
  }

  function setGoals(next: BoardPage): void {
    next.lines.forEach(({ text, tone, ink }, row) => {
      const letters = [...text];
      for (let col = 0; col < COLS; col++) {
        const cell = cells[row * COLS + col];
        if (!cell) continue;
        const goal = letters[col] ?? ' ';
        const color: Tone = col < (ink ?? 0) ? 'ink' : tone;
        if (goal === cell.goal && (goal === ' ' || color === cell.tone)) continue;
        cell.fromTone = cell.tone;
        cell.goal = goal;
        cell.tone = color;
        if (calm.matches) {
          cell.from = cell.to = goal;
          cell.turns = cell.k = 0;
        } else {
          cell.turns = 3 + ((col * 5 + row * 3) % 4);
          cell.wait = col * 0.028 + row * 0.05;
        }
        drawCell(row * COLS + col);
        moving = true;
      }
    });
  }

  function turn(i: number, dt: number): boolean {
    const cell = cells[i];
    if (!cell || cell.turns === 0) return false;
    if (cell.wait > 0) {
      cell.wait -= dt;
      return true;
    }
    if (cell.k === 0) {
      cell.to =
        cell.turns === 1
          ? cell.goal
          : (LETTERS[Math.floor(Math.random() * LETTERS.length)] ?? cell.goal);
    }
    cell.k += dt / TURN;
    if (cell.k >= 1) {
      cell.from = cell.to;
      cell.fromTone = cell.tone;
      cell.k = 0;
      cell.turns--;
    }
    drawCell(i);
    return cell.turns > 0;
  }

  g.fillStyle = BACK;
  g.fillRect(0, 0, size.w, size.h);
  cells.forEach((_, i) => drawCell(i));

  return {
    texture,
    update(next, dt) {
      since += dt;
      if (next !== page) {
        page = next;
        if (next.title !== title || next.side !== side) {
          ({ title, side } = next);
          drawHead();
          texture.needsUpdate = true;
        }
        setGoals(next);
      }
      if (!moving || since < FRAME) return;
      const step = Math.min(since, 0.1);
      since = 0;
      moving = false;
      for (let i = 0; i < cells.length; i++) if (turn(i, step)) moving = true;
      texture.needsUpdate = true;
    },
  };
}
