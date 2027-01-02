/**
 * How long a dead player waits. GUESS: 10 s at the start, a second more for
 * each minute of the match, 40 s at most.
 */
export const respawnSeconds = (matchSeconds: number): number =>
  Math.min(40, 10 + Math.floor(Math.max(0, matchSeconds) / 60));
