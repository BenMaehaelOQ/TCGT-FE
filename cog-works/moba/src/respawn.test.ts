import { expect, it } from 'vitest';
import { respawnSeconds } from './respawn';

it('keeps a player away longer as the match goes on, up to a limit', () => {
  expect([0, 59, 60, 600, 1800, 9999].map(respawnSeconds)).toEqual([10, 10, 11, 20, 40, 40]);
});
