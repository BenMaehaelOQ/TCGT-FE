/** Steps per second. Every step covers the same time, whatever the screen's frame rate. */
export const TICK_RATE = 30;
export const STEP_SECONDS = 1 / TICK_RATE;

/** Duration in whole steps, at least one. */
export function toTicks(seconds: number): number {
  return Math.max(1, Math.round(seconds * TICK_RATE));
}

/**
 * Turns uneven frame times into a whole number of steps.
 * After a long pause it drops time instead of racing through a backlog.
 */
export class StepClock {
  private left = 0;
  private readonly maxSteps: number;

  constructor(maxSteps = 5) {
    this.maxSteps = maxSteps;
  }

  /** Steps to run now, given the real seconds since the last call. */
  advance(seconds: number): number {
    if (!(seconds > 0)) return 0;
    this.left += seconds * TICK_RATE;
    // Tolerance: 1/60 + 1/60 must make one full step.
    const due = Math.floor(this.left + 1e-9);
    if (due > this.maxSteps) {
      this.left = 0;
      return this.maxSteps;
    }
    this.left = Math.max(0, this.left - due);
    return due;
  }

  /** 0..1 part of the next step that has passed, for smooth drawing between steps. */
  get fraction(): number {
    return Math.min(1, this.left);
  }
}
