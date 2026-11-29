import { describe, expect, it } from 'vitest';
import { createSessionClock, readOptions } from './clock';
import type { DayFile } from './contract';
import { momentsOf, storyOf } from './story';
import { FIXTURE, S1, S3 } from './test-fixture';

const ms = (iso: string): number => Date.parse(iso);
const DAY1 = FIXTURE.days[S1] as DayFile;
const DAY3 = FIXTURE.days[S3] as DayFile;
const NONE = { session: null, at: null, speed: null, paused: false };

describe('readOptions', () => {
  it('reads the session, the New York time, the speed, and the pause (winter)', () => {
    expect(readOptions('?session=2026-11-27&at=10:30&speed=2&paused')).toEqual({
      session: '2026-11-27',
      at: ms('2026-11-27T15:30:00Z'),
      speed: 2,
      paused: true,
    });
  });

  it('reads a New York time in summer', () => {
    expect(readOptions('?session=2026-07-01&at=9:30').at).toBe(ms('2026-07-01T13:30:00Z'));
  });

  it('ignores a bad session, a time with no session, and a bad speed', () => {
    expect(readOptions('?session=friday&at=10:30&speed=10')).toEqual(NONE);
    expect(readOptions('?at=10:30')).toEqual(NONE);
  });

  it('works with no location', () => {
    expect(readOptions()).toEqual(NONE);
  });
});

describe('createSessionClock', () => {
  const story = storyOf(momentsOf(DAY1));
  const open = ms('2026-07-01T13:30:00Z');

  it('follows the wall clock in live mode and ignores the replay controls', () => {
    let now = ms('2026-07-01T15:00:00Z');
    const clock = createSessionClock(() => now);
    expect([clock.live, clock.t, clock.s, clock.session]).toEqual([true, now, null, null]);
    clock.tick(0.016);
    now += 1000;
    expect(clock.tick(1)).toEqual({ from: now - 1000, to: now, jumped: false });
    clock.pause();
    clock.seek(3);
    expect([clock.live, clock.playing]).toEqual([true, true]);
  });

  it('gives a jump when the live time moves much more than the frame time', () => {
    let now = ms('2026-07-01T15:00:00Z');
    const clock = createSessionClock(() => now);
    clock.tick(0.016);
    now += 3600e3;
    expect(clock.tick(0.05)).toEqual({ from: now, to: now, jumped: true });
  });

  it('starts a replay at a New York time, jumps once, then moves the story second', () => {
    const clock = createSessionClock(() => 0);
    let changes = 0;
    clock.onChange(() => changes++);
    clock.startReplay(S1, story, { at: open, speed: 2 });
    expect(changes).toBe(1);
    expect([clock.live, clock.session, clock.speed, clock.playing]).toEqual([false, S1, 2, true]);
    expect(clock.t).toBe(open);
    const s0 = story.toStory(open);
    expect(clock.tick(1)).toEqual({ from: open, to: open, jumped: true });
    const step = clock.tick(1);
    expect(step.jumped).toBe(false);
    expect(step.from).toBe(open);
    expect(clock.s).toBeCloseTo(s0 + 2);
    expect(step.to).toBeCloseTo(story.toTime(s0 + 2));
  });

  it('stops at the end of the story and starts again from 0 on play', () => {
    const clock = createSessionClock(() => 0);
    clock.startReplay(S1, story, { speed: 4 });
    clock.seek(story.duration - 1);
    clock.tick(0.016);
    clock.tick(1);
    expect([clock.s, clock.playing, clock.t]).toEqual([story.duration, false, story.end]);
    clock.play();
    expect([clock.s, clock.playing]).toEqual([0, true]);
  });

  it('seeks to a real time and steps between the beats', () => {
    const clock = createSessionClock(() => 0);
    clock.startReplay(S1, story, { paused: true });
    expect(clock.s).toBe(0);
    clock.step(1);
    // The first beat: the pushes of R and R20.
    expect(clock.t).toBe(ms('2026-06-30T22:10:00Z'));
    clock.step(1);
    expect(clock.t).toBe(ms('2026-07-01T13:00:00Z'));
    clock.step(-1);
    expect(clock.t).toBe(ms('2026-06-30T22:10:00Z'));
    clock.step(-1);
    expect(clock.s).toBe(0);
    clock.seekTime(open);
    expect(clock.t).toBe(open);
    expect(clock.tick(1).jumped).toBe(true);
    expect(clock.t).toBe(open);
  });

  it('keeps its real time when the story grows', () => {
    const t0 = ms('2026-07-06T13:05:00Z');
    const clock = createSessionClock(() => 0);
    clock.startReplay(S3, storyOf(momentsOf(DAY3), t0 + 60e3), { at: t0, paused: true });
    clock.setStory(storyOf(momentsOf(DAY3), ms('2026-07-06T16:00:00Z')));
    expect(clock.t).toBeCloseTo(t0, -1);
  });

  it('goes back to live mode', () => {
    const now = ms('2026-07-03T12:00:00Z');
    const clock = createSessionClock(() => now);
    clock.startReplay(S1, story, { speed: 4, paused: true });
    clock.goLive();
    expect([clock.live, clock.t, clock.speed, clock.playing, clock.story]).toEqual([
      true,
      now,
      1,
      true,
      null,
    ]);
    expect(clock.tick(0.016).jumped).toBe(true);
  });
});
