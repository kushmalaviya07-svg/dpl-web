import { describe, it, expect } from 'vitest';
import { applyBall } from '../scoringEngine';
describe('FREE RUN legal delivery accounting', () => {
  it('adds one run and one legal ball without a wicket', () => {
    const result = applyBall({totalRuns: 10,totalWickets: 0,legalBalls: 2}, {runs:1,ball:3,isWide:false,isNoBall:false,isWicket:false});
    expect(result.innings).toMatchObject({totalRuns:11,totalWickets:0,legalBalls:3});
    expect(result.overComplete).toBe(false);
  });
  it('completes the over on the sixth legal delivery', () => {
    const result = applyBall({totalRuns:10,totalWickets:0,legalBalls:5}, {runs:1,ball:6,isWide:false,isNoBall:false,isWicket:false});
    expect(result.innings).toMatchObject({totalRuns:11,legalBalls:6});
    expect(result.overComplete).toBe(true);
  });
});
