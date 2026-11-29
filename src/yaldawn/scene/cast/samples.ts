// The acts of each figure with sample options. The cast gallery shows a button for each one,
// and the clash test plays each one.
import type { FigureId } from './index';

export interface SampleAct {
  readonly label: string;
  readonly act: string;
  readonly opts?: Readonly<Record<string, unknown>>;
}

const COMMON: readonly SampleAct[] = [
  { label: 'arrive', act: 'arrive' },
  { label: 'seal', act: 'seal', opts: { late: false } },
  { label: 'seal late', act: 'seal', opts: { late: true } },
  { label: 'unseal', act: 'unseal' },
];

const OWN: Readonly<Record<FigureId, readonly SampleAct[]>> = {
  pythia: [
    { label: 'speak', act: 'speak' },
    { label: 'order', act: 'order' },
  ],
  acolyte: [
    { label: 'order', act: 'order' },
    { label: 'coins', act: 'coins' },
  ],
  tiresias: [{ label: 'order', act: 'order' }],
  hermes: [{ label: 'order', act: 'order' }],
  dodona: [{ label: 'order', act: 'order' }],
  momus: [
    { label: 'order', act: 'order' },
    { label: 'keep', act: 'verdict', opts: { verdict: 'keep' } },
    { label: 'cut', act: 'verdict', opts: { verdict: 'cut' } },
    { label: 'veto', act: 'verdict', opts: { verdict: 'veto' } },
  ],
  hesperus: [
    { label: 'order', act: 'order' },
    { label: 'light', act: 'light' },
    { label: 'dim', act: 'dim' },
  ],
  themis: [
    { label: 't -1.77', act: 'weigh', opts: { t: -1.77, threshold: 2.54 } },
    { label: 't 4.1', act: 'weigh', opts: { t: 4.1, threshold: 2.54 } },
    { label: 'level', act: 'weigh', opts: { t: null, threshold: 2.54 } },
  ],
  tyche: [
    { label: 'spin 0.25', act: 'spin', opts: { share: 0.25 } },
    { label: 'spin 0.7', act: 'spin', opts: { share: 0.7 } },
    { label: 'spin none', act: 'spin', opts: { share: null } },
  ],
  eagle: [
    { label: 'squawk', act: 'squawk' },
    { label: 'look', act: 'look' },
    { label: 'loop', act: 'loop', opts: { radius: 1.6, height: 1.4, seconds: 3.2 } },
  ],
  unknown: [{ label: 'order', act: 'order' }],
};

export function sampleActs(id: FigureId): readonly SampleAct[] {
  return [...OWN[id], ...COMMON];
}
