import { afterEach, describe, expect, it, vi } from 'vitest';
import { agoWords, statusWords, type Status } from './status';

// The wall clock of the page reads the address, and a test has none.
vi.mock('../now', () => ({ wallNow: () => 0 }));

const at = (iso: string): number => Date.parse(iso);
const now = at('2026-06-02T12:00:00Z');
const words = (s: Partial<Status>) =>
  statusWords({ kind: 'live', t: null, since: null, recordingSince: null, ...s }, now);
afterEach(() => vi.unstubAllEnvs());

describe('statusWords', () => {
  it('shows the times in the time of the visitor', () => {
    vi.stubEnv('TZ', 'America/Los_Angeles');
    expect(words({ t: at('2026-06-02T07:05:09Z') }).big).toBe('00:05:09');
    expect(words({ kind: 'stale', since: at('2026-06-02T11:12:00Z') })).toEqual({
      big: 'No news since 04:12',
      small: '48 minutes ago',
    });
  });
  it('names the day when the last news is from another day', () => {
    vi.stubEnv('TZ', 'America/Los_Angeles');
    expect(words({ kind: 'stale', since: at('2026-06-02T06:30:00Z') }).big).toBe(
      'No news since Jun 1, 23:30',
    );
  });
});

describe('agoWords', () => {
  it('rounds down and never says a longer time than the true one', () => {
    expect(agoWords(119e3)).toBe('1 minute ago');
    expect(agoWords(119 * 60e3)).toBe('1 hour ago');
    expect(agoWords(47.9 * 3600e3)).toBe('47 hours ago');
    expect(agoWords(71 * 3600e3)).toBe('2 days ago');
  });
});
