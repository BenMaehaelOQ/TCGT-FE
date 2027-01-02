import { describe, expect, it, vi } from 'vitest';
import { MatchState } from './MatchState';

describe('MatchState', () => {
  it('player HP-zero awards enemy a round then respawns', () => {
    const onRound = vi.fn();
    const m = new MatchState({
      roundsToWin: 3,
      roundEndPause: 0.5,
      respawnDuration: 1,
      onRoundStart: onRound,
    });
    m.forceNewMatch();
    expect(m.phase).toBe('playing');
    expect(onRound).toHaveBeenCalledTimes(1);

    m.onPlayerHpZero();
    expect(m.phase).toBe('round_end');
    expect(m.enemyScore).toBe(1);
    expect(m.lastDefeated).toBe('player');

    m.update(0.6);
    expect(m.phase).toBe('respawning');
    expect(m.respawnCountdown).toBeGreaterThan(0);

    m.update(1.1);
    expect(m.phase).toBe('playing');
    expect(m.round).toBe(2);
    expect(onRound).toHaveBeenCalledTimes(2);
  });

  it('gives a defeated player a longer wait, which can be cut short', () => {
    const m = new MatchState({
      roundEndPause: 0.5,
      respawnDuration: 1,
      playerRespawnDuration: 12,
    });
    m.forceNewMatch();
    m.onEnemyHpZero();
    m.update(0.6);
    expect(m.respawnCountdown).toBe(1);
    expect(m.isPlayerAway).toBe(false);
    m.update(1.1);

    m.onPlayerHpZero();
    m.update(0.6);
    expect(m.respawnCountdown).toBe(12);
    expect(m.isPlayerAway).toBe(true);
    m.skipRespawn();
    m.update(0.01);
    expect(m.phase).toBe('playing');
    expect(m.isPlayerAway).toBe(false);
  });

  it('first to 3 ends the match', () => {
    const onEnd = vi.fn();
    const m = new MatchState({ roundsToWin: 3, onMatchEnd: onEnd });
    m.forceNewMatch();
    m.onEnemyHpZero();
    m.forceNewRound(); // skip pause
    m.onEnemyHpZero();
    m.forceNewRound();
    m.onEnemyHpZero();
    expect(m.phase).toBe('match_end');
    expect(m.winner).toBe('player');
    expect(m.playerScore).toBe(3);
    expect(onEnd).toHaveBeenCalledWith('player');
  });

  it('ignores defeat outside playing', () => {
    const m = new MatchState();
    m.suspendToMenu();
    m.onPlayerHpZero();
    expect(m.enemyScore).toBe(0);
    expect(m.phase).toBe('menu');
  });
});
