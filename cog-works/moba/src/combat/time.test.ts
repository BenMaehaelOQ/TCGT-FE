import { describe, expect, it } from 'vitest';
import { StepClock, TICK_RATE, toTicks } from './time';

describe('time', () => {
  it.each([30, 60, 144])('runs 30 steps a second at %i fps', (fps) => {
    const clock = new StepClock();
    let steps = 0;
    for (let i = 0; i < fps * 10; i++) steps += clock.advance(1 / fps);
    expect(steps).toBe(TICK_RATE * 10);
  });

  it('drops time after a long pause', () => {
    const clock = new StepClock(5);
    expect(clock.advance(60)).toBe(5);
    expect(clock.advance(0.001)).toBe(0);
  });

  it('a duration is at least one step', () => {
    expect(toTicks(0.001)).toBe(1);
    expect(toTicks(2)).toBe(60);
  });
});
