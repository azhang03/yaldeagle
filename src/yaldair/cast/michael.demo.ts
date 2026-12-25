// The gallery page of Michael (dev server only). Freddy's page uses `leadDemo` too.
// With `&hold` in the address, the figure stands still, and `leads.M(seconds)` in the console
// moves it on by that time.
import { PC_STATES } from '../data/contract';
import type { Layout, Spot } from '../scene/layout';
import type { Demo, LeadAct } from '../scene/types';
import type { LeadModel } from './lead-kit';
import { buildMichael } from './michael';

const ACTS: readonly LeadAct[] = ['step', 'task', 'batch', 'restart'];

export function leadDemo(key: string, lead: LeadModel, [u, v, turn = 0]: Spot): Demo {
  lead.root.position.set(u, 0, v);
  lead.root.rotation.y = turn;
  lead.setState('working', true);
  const buttons: Record<string, () => void> = {};
  for (const state of PC_STATES) buttons[`${key} ${state}`] = () => lead.setState(state);
  for (const act of ACTS) buttons[`${key} ${act}!`] = () => lead.act(act);
  let still = 0;
  buttons[`${key} next, at once`] = () => {
    still = (still + 1) % PC_STATES.length;
    lead.setState(PC_STATES[still] ?? 'working', true);
  };
  [0, 0.3, 1].forEach((k) => (buttons[`${key} pace ${k}`] = () => lead.setPace(k)));
  buttons[`${key} look left`] = () => lead.lookAt(-6, 1);
  buttons[`${key} look right`] = () => lead.lookAt(6, 1);
  const hold = new URLSearchParams(location.search).has('hold');
  const all = (Reflect.get(window, 'leads') ?? {}) as Record<string, (seconds: number) => void>;
  Reflect.set(window, 'leads', all);
  all[key] = (seconds) => {
    for (let t = 0; t < seconds - 0.001; t += 1 / 60) lead.update(1 / 60, t);
  };
  return {
    root: lead.root,
    update(dt, t) {
      if (!hold) lead.update(dt, t);
    },
    buttons,
    focus: { u, v: v - 0.35, span: 3 },
  };
}

export const demo = (layout: Layout): Demo => leadDemo('M', buildMichael(), layout.still.michael);
