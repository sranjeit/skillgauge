import { describe, it, expect } from 'vitest';
import { buildScoreDistribution, getLeaderboardTopLimit, getScoreRating, getTimerBand } from '../lib/exam';

describe('Phase 5 Big Screen timer bands', () => {
  it('returns green under 70%, amber 70-89%, red at 90%+', () => {
    // 20 minutes = 1200s -> 70% = 840s, 90% = 1080s
    expect(getTimerBand(0, 20)).toBe('green');
    expect(getTimerBand(839, 20)).toBe('green');
    expect(getTimerBand(840, 20)).toBe('amber');
    expect(getTimerBand(1079, 20)).toBe('amber');
    expect(getTimerBand(1080, 20)).toBe('red');
    expect(getTimerBand(1500, 20)).toBe('red');
  });

  it('shows top 50% capped at max 10 on live dashboard', () => {
    expect(getLeaderboardTopLimit(0)).toBe(0);
    expect(getLeaderboardTopLimit(1)).toBe(1);
    expect(getLeaderboardTopLimit(9)).toBe(5);
    expect(getLeaderboardTopLimit(10)).toBe(5);
    expect(getLeaderboardTopLimit(20)).toBe(10);
    expect(getLeaderboardTopLimit(35)).toBe(10);
  });

  it('separates not-participated (0 answered) from <40% and omits bucket when none', () => {
    const withNonParticipants = buildScoreDistribution(
      [
        { score_percentage: 0, answered_count: 0 },
        { score_percentage: 0, answered_count: 0 },
        { score_percentage: 30, answered_count: 10 },
        { score_percentage: 55, answered_count: 10 },
        { score_percentage: 75, answered_count: 10 },
        { score_percentage: 90, answered_count: 10 },
      ],
      6,
    );
    expect(withNonParticipants.notParticipatedCount).toBe(2);
    expect(withNonParticipants.buckets).toEqual([
      { label: 'Not participated', count: 2, is_not_participated: true },
      { label: '<40%', count: 1 },
      { label: '40–59%', count: 1 },
      { label: '60–79%', count: 1 },
      { label: '80–100%', count: 1 },
    ]);

    const allParticipated = buildScoreDistribution(
      [
        { score_percentage: 30, answered_count: 10 },
        { score_percentage: 85, answered_count: 10 },
      ],
      2,
    );
    expect(allParticipated.notParticipatedCount).toBe(0);
    expect(allParticipated.buckets.map((b) => b.label)).toEqual(['<40%', '40–59%', '60–79%', '80–100%']);
  });

  it('maps score percentages to 4-tier constructive ratings (Outstanding, Excellent, Good, Average)', () => {
    expect(getScoreRating(100)).toEqual({ status: 'outstanding', label: 'Outstanding' });
    expect(getScoreRating(80)).toEqual({ status: 'outstanding', label: 'Outstanding' });
    expect(getScoreRating(79.9)).toEqual({ status: 'excellent', label: 'Excellent' });
    expect(getScoreRating(60)).toEqual({ status: 'excellent', label: 'Excellent' });
    expect(getScoreRating(59.9)).toEqual({ status: 'good', label: 'Good' });
    expect(getScoreRating(40)).toEqual({ status: 'good', label: 'Good' });
    expect(getScoreRating(39.9)).toEqual({ status: 'average', label: 'Average' });
    expect(getScoreRating(0)).toEqual({ status: 'average', label: 'Average' });
  });
});
