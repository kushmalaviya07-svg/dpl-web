import { describe, it, expect } from 'vitest';
import {
  ALL_OUT_WICKETS, MAX_PLAYING_9, MAX_PLAYERS_PER_TEAM, MAX_TOTAL_PLAYERS,
  formatOvers, calculateCRR, calculateRRR, shouldInningsEnd, isTargetReached,
  calculateWinningMargin, updateStrikeRotation, applyBall, validatePlayingNines,
  incrementGullyChance, calculateNRR, calculatePoints,
} from '../scoringEngine';

describe('DPL constants', () => {
  it('all-out is at 8 wickets (9 playing players)', () => {
    expect(ALL_OUT_WICKETS).toBe(8);
  });
  it('playing nine is 9 with 1 reserve', () => {
    expect(MAX_PLAYING_9).toBe(9);
    expect(MAX_PLAYERS_PER_TEAM).toBe(10);
    expect(MAX_TOTAL_PLAYERS).toBe(40);
  });
});

describe('formatOvers (quotient.remainder)', () => {
  it('0 balls = 0.0', () => expect(formatOvers(0)).toBe('0.0'));
  it('14 balls = 2.2', () => expect(formatOvers(14)).toBe('2.2'));
  it('6 balls = 1.0', () => expect(formatOvers(6)).toBe('1.0'));
  it('120 balls = 20.0', () => expect(formatOvers(120)).toBe('20.0'));
  it('7 balls = 1.1', () => expect(formatOvers(7)).toBe('1.1'));
});

describe('run rates', () => {
  it('CRR from legal balls only', () => {
    expect(calculateCRR(60, 36)).toBe(10);   // 60 runs in 6 overs
    expect(calculateCRR(85, 74)).toBeCloseTo(6.89, 2); // 85/12.2 ov
    expect(calculateCRR(10, 0)).toBe(0);
  });
  it('RRR', () => {
    expect(calculateRRR(35, 46)).toBeCloseTo(4.57, 2);
    expect(calculateRRR(35, 0)).toBe(0);
  });
});

describe('innings end conditions (8 wickets)', () => {
  const base = { totalWickets: 0, legalBalls: 0, maxOvers: 20 };
  it('not ended at 7 wickets', () => {
    expect(shouldInningsEnd({ ...base, totalWickets: 7 })).toBe(false);
  });
  it('ends at 8 wickets (all out)', () => {
    expect(shouldInningsEnd({ ...base, totalWickets: 8 })).toBe(true);
  });
  it('ends when overs exhausted', () => {
    expect(shouldInningsEnd({ ...base, legalBalls: 120 })).toBe(true);
  });
});

describe('target and margins', () => {
  it('target reached', () => expect(isTargetReached(120, 120)).toBe(true));
  it('chasing team wins by wickets (8-wicket base)', () => {
    const m = calculateWinningMargin(121, 120, 4, true);
    expect(m).toEqual({ type: 'wickets', value: 4 }); // 8 - 4
  });
  it('batting first team wins by runs', () => {
    const m = calculateWinningMargin(150, 140, 6, false);
    expect(m).toEqual({ type: 'runs', value: 10 });
  });
  it('tie returns null type', () => {
    const m = calculateWinningMargin(140, 140, 6, false);
    expect(m.type).toBeNull();
  });
});

describe('strike rotation', () => {
  it('rotates on odd runs', () => {
    expect(updateStrikeRotation('A', 'B', 1)).toEqual({ striker: 'B', nonStriker: 'A' });
    expect(updateStrikeRotation('A', 'B', 3)).toEqual({ striker: 'B', nonStriker: 'A' });
  });
  it('no rotation on even runs', () => {
    expect(updateStrikeRotation('A', 'B', 2)).toEqual({ striker: 'A', nonStriker: 'B' });
    expect(updateStrikeRotation('A', 'B', 0)).toEqual({ striker: 'A', nonStriker: 'B' });
    expect(updateStrikeRotation('A', 'B', 4)).toEqual({ striker: 'A', nonStriker: 'B' });
  });
});

describe('applyBall', () => {
  const makeInnings = (over: any = {}) => ({
    totalRuns: 0, totalWickets: 0, legalBalls: 0, maxOvers: 20, ballsRemaining: 120, ...over,
  });
  const makeBall = (over: any = {}) => ({
    over: 1, ball: 1, runs: 1, legalBalls: 1,
    isWide: false, isNoBall: false, isWicket: false, isBye: false, isLegBye: false, isPenalty: false,
    isDot: false, isFour: false, isSix: false, ...over,
  });

  it('counts legal ball and runs', () => {
    const r = applyBall(makeInnings(), makeBall({ runs: 4, isFour: true }));
    expect(r.innings.totalRuns).toBe(4);
    expect(r.innings.legalBalls).toBe(1);
    expect(r.overComplete).toBe(false);
  });

  it('wide does not count as legal ball but adds run', () => {
    const r = applyBall(makeInnings(), makeBall({ runs: 1, isWide: true, legalBalls: 0 }));
    expect(r.innings.totalRuns).toBe(1);
    expect(r.innings.legalBalls).toBe(0);
  });

  it('no-ball does not count as legal ball', () => {
    const r = applyBall(makeInnings(), makeBall({ runs: 1, isNoBall: true, legalBalls: 0 }));
    expect(r.innings.legalBalls).toBe(0);
    expect(r.innings.totalRuns).toBe(1);
  });

  it('wicket increments and detects all-out at 8', () => {
    const r = applyBall(makeInnings({ totalWickets: 7 }), makeBall({ isWicket: true, runs: 0 }));
    expect(r.innings.totalWickets).toBe(8);
    expect(r.allOut).toBe(true);
  });

  it('all-out NOT at 7 wickets', () => {
    const r = applyBall(makeInnings({ totalWickets: 6 }), makeBall({ isWicket: true, runs: 0 }));
    expect(r.innings.totalWickets).toBe(7);
    expect(r.allOut).toBe(false);
  });

  it('over completes on 6th legal ball', () => {
    const r = applyBall(makeInnings({ legalBalls: 5 }), makeBall({ ball: 6, runs: 1 }));
    expect(r.overComplete).toBe(true);
  });
});

describe('playing 9 validation', () => {
  it('exactly 9 is valid', () => expect(validatePlayingNines(9)).toBe(true));
  it('8 is invalid', () => expect(validatePlayingNines(8)).toBe(false));
  it('10 is invalid for playing (10 includes reserve)', () => expect(validatePlayingNines(10)).toBe(false));
});

describe('gully chances (default 3)', () => {
  it('chance 1 not out', () => {
    const s = incrementGullyChance({ chancesUsed: 0, batterId: 'X', isOut: false }, 'X');
    expect(s.chancesUsed).toBe(1);
    expect(s.isOut).toBe(false);
  });
  it('chance 2 not out', () => {
    const s = incrementGullyChance({ chancesUsed: 1, batterId: 'X', isOut: false }, 'X');
    expect(s.chancesUsed).toBe(2);
    expect(s.isOut).toBe(false);
  });
  it('chance 3 is OUT', () => {
    const s = incrementGullyChance({ chancesUsed: 2, batterId: 'X', isOut: false }, 'X');
    expect(s.chancesUsed).toBe(3);
    expect(s.isOut).toBe(true);
  });
  it('new batter resets count and never affects other batter', () => {
    const s = incrementGullyChance({ chancesUsed: 2, batterId: 'X', isOut: false }, 'Y');
    expect(s.chancesUsed).toBe(0);
    expect(s.batterId).toBe('Y');
    expect(s.isOut).toBe(false);
  });
});

describe('NRR and points', () => {
  it('NRR basic', () => {
    // 300 runs in 50 overs for, 280 in 50 against => 6.0 - 5.6 = 0.4
    expect(calculateNRR(300, 50, 280, 50)).toBeCloseTo(0.4, 3);
  });
  it('all-out innings NRR uses full quota', () => {
    // All out for 120 in 15.3 overs but quota is 20 overs: overs faced = 20
    expect(calculateNRR(120, 20, 140, 20)).toBeCloseTo(-1.0, 3);
  });
  it('points config', () => {
    const cfg = { win: 2, loss: 0, tie: 1, nr: 1 };
    expect(calculatePoints('win', cfg)).toBe(2);
    expect(calculatePoints('loss', cfg)).toBe(0);
    expect(calculatePoints('tie', cfg)).toBe(1);
    expect(calculatePoints('nr', cfg)).toBe(1);
  });
});

describe('player selection state helpers', () => {
  // Mirror of the eligibility logic in rpc_get_eligible_batters
  const eligibleBatters = (
    playing: string[],
    dismissed: string[],
    striker: string | null,
    nonStriker: string | null
  ): string[] =>
    playing.filter((p) => !dismissed.includes(p) && p !== striker && p !== nonStriker);

  // Mirror of the eligibility logic in rpc_get_eligible_bowlers
  const eligibleBowlers = (
    playing: string[],
    lastBowler: string | null,
    oversBowled: Record<string, number>,
    maxOversPerBowler: number
  ): string[] =>
    playing.filter(
      (p) => p !== lastBowler && (oversBowled[p] ?? 0) < maxOversPerBowler
    );

  it('eligible batters exclude dismissed and crease players', () => {
    const playing = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
    expect(eligibleBatters(playing, ['A'], 'B', 'C')).toEqual(['D', 'E', 'F', 'G', 'H', 'I']);
  });

  it('eligible batters empty when 8 out and 2 at crease (all out)', () => {
    const playing = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
    const dismissed = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    expect(eligibleBatters(playing, dismissed, 'I', null)).toEqual([]);
  });

  it('last batter cannot be joined by a dismissed player', () => {
    const playing = ['A', 'B', 'C'];
    const dismissed = ['A', 'B'];
    // 8-wicket format: 3 players means 2 can bat... but playing 9 always has 9.
    // With full playing 9, after 7 out + 1 at crease, exactly 1 remains:
    const full = ['A','B','C','D','E','F','G','H','I'];
    const sevenOut = ['A','B','C','D','E','F','G'];
    expect(eligibleBatters(full, sevenOut, 'H', null)).toEqual(['I']);
  });

  it('eligible bowlers exclude the last bowler', () => {
    const playing = ['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B9'];
    expect(eligibleBowlers(playing, 'B1', {}, 4)).not.toContain('B1');
    expect(eligibleBowlers(playing, 'B1', {}, 4)).toContain('B2');
  });

  it('eligible bowlers respect per-bowler over limit', () => {
    const playing = ['B1', 'B2', 'B3'];
    const overs = { B1: 4, B2: 2, B3: 0 };
    const result = eligibleBowlers(playing, null, overs, 4);
    expect(result).toEqual(['B2', 'B3']); // B1 hit the 4-over cap
  });

  it('eligible bowlers empty when only the last over bowler remains', () => {
    const playing = ['B1', 'B2'];
    const overs = { B2: 4 };
    expect(eligibleBowlers(playing, 'B1', overs, 4)).toEqual([]);
  });
});

describe('strike swap state (not a delivery)', () => {
  // Mirror of rpc_swap_strike effect: pure pair swap, no runs, no legal balls
  const swap = (striker: string, nonStriker: string) => ({
    striker: nonStriker,
    nonStriker: striker,
  });

  it('swaps the pair without touching counts', () => {
    const after = swap('A', 'B');
    expect(after).toEqual({ striker: 'B', nonStriker: 'A' });
  });

  it('double swap returns to original (undo of swap restores pre-swap pair)', () => {
    const after = swap('A', 'B');
    const undone = swap(after.striker, after.nonStriker);
    expect(undone).toEqual({ striker: 'A', nonStriker: 'B' });
  });

  it('swap is distinct from odd-run rotation but same net effect', () => {
    // rotation on odd runs == swap; the difference is only the audit trail
    expect(swap('A', 'B')).toEqual(updateStrikeRotation('A', 'B', 1));
  });
});
