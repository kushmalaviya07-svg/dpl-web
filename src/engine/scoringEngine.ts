// Pure deterministic scoring engine
// DPL Season 2: 9 playing players + 1 reserve per team, 8-wicket all-out
// All calculations from legal balls, not decimal overs

export const ALL_OUT_WICKETS = 8;
export const MAX_PLAYING_9 = 9;
export const MAX_PLAYERS_PER_TEAM = 10;
export const MAX_TOTAL_PLAYERS = 40;
export const MAX_GULLY_CHANCES = 3;

// Format overs: quotient.remainder (e.g., 14 balls = 2.2 overs for six-ball overs)
export function formatOvers(legalBalls: number): string {
  if (legalBalls === 0) return '0.0';
  const overs = Math.floor(legalBalls / 6);
  const remainder = legalBalls % 6;
  return `${overs}.${remainder}`;
}

// CRR: runs / (overs bowled) from legal balls
export function calculateCRR(totalRuns: number, legalBalls: number): number {
  if (legalBalls === 0) return 0;
  const overs = legalBalls / 6;
  return totalRuns / overs;
}

// RRR: runs required / overs remaining
export function calculateRRR(runsRequired: number, ballsRemaining: number): number {
  if (ballsRemaining === 0 || ballsRemaining <= 0) return 0;
  const oversRemaining = ballsRemaining / 6;
  if (oversRemaining <= 0) return 0;
  return runsRequired / oversRemaining;
}

// Determine if inning should end (8 wickets all out or overs exhausted)
export function shouldInningsEnd(innings: any): boolean {
  return innings.totalWickets >= ALL_OUT_WICKETS || (innings.legalBalls >= innings.maxOvers * 6);
}

// Check if target is reached
export function isTargetReached(score: number, target: number): boolean {
  return score >= target;
}

// Winning margin calculation
export function calculateWinningMargin(
  battingTeamTotal: number,
  bowlingTeamTotal: number,
  battingTeamWickets: number,
  isSecondInningsChase: boolean
): { type: 'runs' | 'wickets' | null; value: number } {
  if (isSecondInningsChase && battingTeamTotal > bowlingTeamTotal) {
    const wicketsRemaining = ALL_OUT_WICKETS - battingTeamWickets;
    return { type: 'wickets', value: wicketsRemaining };
  }
  if (!isSecondInningsChase && battingTeamTotal > bowlingTeamTotal) {
    return { type: 'runs', value: battingTeamTotal - bowlingTeamTotal };
  }
  return { type: null, value: 0 };
}

// Update strike rotation when odd number of runs completed
export function updateStrikeRotation(
  striker: string | null,
  nonStriker: string | null,
  runsThisBall: number
): { striker: string | null; nonStriker: string | null } {
  if (runsThisBall % 2 === 1) {
    if (striker && nonStriker) {
      return { striker: nonStriker, nonStriker: striker };
    }
  }
  return { striker, nonStriker };
}

// Apply ball to innings state - immutable
export function applyBall(
  innings: any,
  event: any
): { innings: any; overComplete: boolean; allOut: boolean } {
  let { totalRuns, totalWickets, legalBalls } = innings;
  const runs = event.runs;

  totalRuns += runs;

  if (!event.isWide && !event.isNoBall) {
    legalBalls += 1;
  }

  if (event.isWicket) {
    totalWickets += 1;
  }

  const overComplete = (event.ball % 6 === 0) && !event.isWide && !event.isNoBall && !event.isWicket;

  const allOut = totalWickets >= ALL_OUT_WICKETS;

  return {
    innings: {
      ...innings,
      totalRuns,
      totalWickets,
      legalBalls,
      overComplete,
    },
    overComplete,
    allOut,
  };
}

// Validate playing 9 selection: exactly 9 players
export function validatePlayingNines(count: number): boolean {
  return count === MAX_PLAYING_9;
}

// Gully chance tracking - default 3 chances per batter per innings
export interface GullyState {
  chancesUsed: number;
  batterId: string;
  isOut: boolean;
}

export function incrementGullyChance(state: GullyState, batterId: string): GullyState {
  if (state.batterId !== batterId) {
    return { chancesUsed: 0, batterId, isOut: false };
  }

  const newChances = state.chancesUsed + 1;
  if (newChances >= MAX_GULLY_CHANCES) {
    return { chancesUsed: MAX_GULLY_CHANCES, batterId, isOut: true };
  }
  return { chancesUsed: newChances, batterId, isOut: false };
}

// NRR calculation: sum(eligible runs) / sum(allocated overs)
// For all-out innings, full allocated quota is used
export function calculateNRR(teamRunsFor: number, teamOversFaced: number, teamRunsAgainst: number, teamOversBowled: number): number {
  const runsForPerOver = teamOversFaced > 0 ? teamRunsFor / teamOversFaced : 0;
  const runsAgainstPerOver = teamOversBowled > 0 ? teamRunsAgainst / teamOversBowled : 0;
  return runsForPerOver - runsAgainstPerOver;
}

// Points calculation
export function calculatePoints(result: 'win' | 'loss' | 'tie' | 'nr', config: { win: number; loss: number; tie: number; nr: number }): number {
  switch (result) {
    case 'win': return config.win;
    case 'loss': return config.loss;
    case 'tie': return config.tie;
    case 'nr': return config.nr;
    default: return 0;
  }
}
