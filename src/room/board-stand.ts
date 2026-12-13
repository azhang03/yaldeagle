// The small corkboard on a stand at the edge of Nick's room: a walnut frame on an A-frame easel,
// with a paper square for each taken place of the board file, so the room shows how full the board
// is. It is an obstacle for the eagle, as an item is. A click on it opens the board. A see-through
// button over it opens the board from the keyboard.
import { BoxGeometry, Group, Mesh, Vector3, type Camera } from 'three';
import { ROOM_AZIMUTH, roomPoint } from '../lib/room';
import { YALDIDI_BOARD_PLACES, type YaldidiPin } from '../yaldidi/data/contract';
import { noteLook } from '../yaldidi/note-look';
import { createKit, createPaint, type Kit } from './kit';
import './board-stand.css';

/** The place of the stand in room coordinates: the back right corner of the floor. */
export const BOARD_SPOT = { u: 6.5, v: -5.9 } as const;
/** The eagle does not land closer than this to the middle of the stand. */
export const BOARD_CLEARANCE = 1.0;

/** The cork is W by H, its middle at BOARD_Y, in the units of the model before its scale. */
const W = 1.1;
const H = 0.82;
const BOARD_Y = 1.0;
const FRAME = 0.12;
const COLS = 4;
const ROWS = YALDIDI_BOARD_PLACES / COLS;
const SCALE = 0.95;
/** The stand turns a little toward the middle of the room. */
const TURN = ROOM_AZIMUTH - 0.4;

const WALNUT = '#5a3320';
const LEG = '#7a4a2a';
const TAPE = '#efe3c6';
const FLAGS = ['#e86f52', '#f3c74f', '#9cc58a', '#e86f52', '#f3c74f', '#9cc58a', '#e86f52'];

const paint = createPaint();
const deg = (d: number): number => (d * Math.PI) / 180;

export interface BoardStand {
  readonly root: Group;
  /** An invisible box around the stand, for the pointer. */
  readonly hit: Mesh;
  /** The circle on the ground that the eagle keeps out of. */
  readonly obstacle: { readonly x: number; readonly z: number; readonly radius: number };
  /** Puts one paper square on each taken place, in the colour of its note. */
  setPins(pins: readonly YaldidiPin[]): void;
}

/** The middle of a place on the cork, from 0 (top left) to 7 (bottom right). */
function placeCenter(place: number): [number, number] {
  const pad = 0.06;
  const c = place % COLS;
  const r = Math.floor(place / COLS);
  const cw = (W - 2 * pad) / COLS;
  const ch = (H - 2 * pad) / ROWS;
  return [-W / 2 + pad + cw * (c + 0.5), BOARD_Y + H / 2 - pad - ch * (r + 0.5)];
}

/** The board, the frame, the easel, and the flags. They do not change, so they merge once. */
function buildFrame(k: Kit): void {
  k.box([W, H, 0.04], [0, BOARD_Y, 0], '#b27b47');
  const t = FRAME;
  k.box([W + 2 * t, t, 0.1], [0, BOARD_Y + H / 2 + t / 2, 0], WALNUT);
  k.box([W + 2 * t, t, 0.1], [0, BOARD_Y - H / 2 - t / 2, 0], WALNUT);
  for (const s of [-1, 1]) k.box([t, H, 0.1], [s * (W / 2 + t / 2), BOARD_Y, 0], WALNUT);
  // An A-frame easel: two front legs, one back leg, and the ledge under the board.
  const top = BOARD_Y + H / 2 + 0.25;
  for (const s of [-1, 1]) k.beam([s * 0.62, 0, -0.08], [s * 0.22, top, -0.09], 0.06, LEG);
  k.beam([0, 0, -0.68], [0, top - 0.05, -0.12], 0.06, '#6a3e22');
  k.box([W + 0.36, 0.05, 0.16], [0, BOARD_Y - H / 2 - t - 0.02, 0.06], LEG);
  // A string of paper flags over the top.
  const y0 = BOARD_Y + H / 2 + t + 0.1;
  const sag = (x: number): number => y0 - 0.1 * (1 - (x / (W / 2 + 0.1)) ** 2);
  for (let i = 0; i < 12; i++) {
    const x1 = -W / 2 - 0.1 + (i * (W + 0.2)) / 12;
    const x2 = -W / 2 - 0.1 + ((i + 1) * (W + 0.2)) / 12;
    k.beam([x1, sag(x1), 0.06], [x2, sag(x2), 0.06], 0.012, '#d8c29a');
  }
  FLAGS.forEach((color, i) => {
    const x = -W / 2 + 0.05 + (i * (W - 0.1)) / (FLAGS.length - 1);
    k.box([0.07, 0.07, 0.01], [x, sag(x) - 0.05, 0.06], color, [0, 0, Math.PI / 4]);
  });
}

export function createBoardStand(): BoardStand {
  const root = new Group();
  const p = roomPoint(BOARD_SPOT.u, BOARD_SPOT.v);
  root.position.set(p.x, 0, p.z);
  root.rotation.y = TURN;
  root.scale.setScalar(SCALE);

  const frame = createKit(paint);
  buildFrame(frame);
  frame.fuse();
  root.add(frame.group);

  // The hit box reads the sizes of the model, not of its meshes.
  const hit = new Mesh(new BoxGeometry(W + 0.5, BOARD_Y + H / 2 + 0.45, 0.7));
  hit.visible = false;
  hit.position.set(0, (BOARD_Y + H / 2 + 0.45) / 2, -0.15);
  root.add(hit);

  // The paper squares take the same share of a place as in the open board.
  const pw = ((W - 0.12) / COLS) * 0.694;
  const ph = ((H - 0.12) / ROWS) * 0.6;
  let papers: Group | null = null;

  return {
    root,
    hit,
    obstacle: { x: p.x, z: p.z, radius: BOARD_CLEARANCE },
    setPins(pins) {
      if (papers) {
        root.remove(papers);
        // The merged meshes have their own geometry. The unit box of the kit stays.
        papers.traverse((o) => {
          if (o instanceof Mesh && !(o.geometry instanceof BoxGeometry)) o.geometry.dispose();
        });
        papers = null;
      }
      if (pins.length === 0) return;
      const k = createKit(paint);
      for (const pin of pins) {
        const v = noteLook(pin.id);
        const [x, y] = placeCenter(pin.place);
        const cx = x + v.dx / 300;
        const cy = y + v.dy / 300;
        k.box([pw, ph, 0.012], [cx, cy - 0.01, 0.026], v.paper, [0, 0, deg(v.turn * 2.2)]);
        k.box([pw * 0.53, 0.03, 0.008], [cx, cy + ph * 0.406, 0.034], TAPE, [
          0,
          0,
          deg(v.tapeTurn),
        ]);
      }
      k.fuse();
      papers = k.group;
      root.add(papers);
    },
  };
}

export interface BoardButton {
  /** False hides the button. True only while the eagle wanders. */
  setAvailable(available: boolean): void;
  /** Moves the button over the stand while it has the focus. Call it each frame. */
  update(): void;
  focus(): void;
}

/**
 * A see-through button over the stand, so the keyboard can open the board. Tab reaches it; Enter
 * or Space opens the board. A click with the mouse goes to the canvas under it.
 */
export function createBoardButton(
  host: HTMLElement,
  opts: {
    camera: Camera;
    stand: BoardStand;
    viewport: () => { width: number; height: number };
    onOpen: () => void;
  },
): BoardButton {
  const { camera, stand, viewport, onOpen } = opts;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'nick-board-button';
  button.setAttribute('aria-label', 'The notes board: open it');
  host.append(button);

  const p = new Vector3();
  function place(): void {
    camera.updateMatrixWorld();
    const { width, height } = viewport();
    const at = (y: number): { x: number; y: number } => {
      p.set(0, y, 0);
      stand.root.localToWorld(p).project(camera);
      return { x: ((p.x + 1) / 2) * width, y: ((1 - p.y) / 2) * height };
    };
    const top = at(BOARD_Y + H / 2 + FRAME + 0.2);
    const base = at(0);
    const h = Math.max(24, base.y - top.y);
    const w = h * 0.9;
    button.style.width = `${w.toFixed(1)}px`;
    button.style.height = `${h.toFixed(1)}px`;
    button.style.transform = `translate(${(top.x - w / 2).toFixed(1)}px, ${top.y.toFixed(1)}px)`;
  }
  button.addEventListener('focus', place);
  button.addEventListener('click', onOpen);

  return {
    setAvailable(available) {
      if (button.hidden === !available) return;
      button.hidden = !available;
    },
    update() {
      if (document.activeElement === button) place();
    },
    focus() {
      if (!button.hidden) button.focus({ preventScroll: true });
    },
  };
}

export interface BoardChip {
  /** False hides the chip. True while the eagle wanders and no board or card is open. */
  setAvailable(available: boolean): void;
}

/**
 * A small "Notes" chip in the bottom right corner that opens the board. It shows only on a tall
 * screen (board-stand.css), where the stand is off screen at the start.
 */
export function createBoardChip(host: HTMLElement, onOpen: () => void): BoardChip {
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.className = 'nick-board-chip';
  chip.textContent = 'Notes';
  host.append(chip);
  chip.addEventListener('click', onOpen);
  return {
    setAvailable(available) {
      if (chip.hidden === !available) return;
      chip.hidden = !available;
    },
  };
}
