export interface RawQuestionOptions {
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
}

export type OptionLetter = 'A' | 'B' | 'C' | 'D';

/** Maps A-D display letters to original option text using server-only option_map. Never returns option_map or answer keys. */
export function mapShuffledOptions(
  raw: RawQuestionOptions,
  optionMap: Record<OptionLetter, OptionLetter>,
): Record<OptionLetter, string> {
  const byLetter: Record<OptionLetter, string> = {
    A: raw.option_a,
    B: raw.option_b,
    C: raw.option_c,
    D: raw.option_d,
  };
  return {
    A: byLetter[optionMap.A] ?? '',
    B: byLetter[optionMap.B] ?? '',
    C: byLetter[optionMap.C] ?? '',
    D: byLetter[optionMap.D] ?? '',
  };
}

export function isParticipantDisconnected(
  status: string,
  lastSeenAt: string | null,
  nowMs = Date.now(),
  thresholdMs = 30_000,
): boolean {
  if (status !== 'in_progress') return false;
  if (!lastSeenAt) return true;
  return nowMs - new Date(lastSeenAt).getTime() > thresholdMs;
}

export type TimerBand = 'green' | 'amber' | 'red';

export function getTimerBand(elapsedSec: number, durationMinutes: number): TimerBand {
  const totalSec = Math.max(durationMinutes * 60, 1);
  const pct = (Math.max(0, elapsedSec) / totalSec) * 100;
  if (pct >= 90) return 'red';
  if (pct >= 70) return 'amber';
  return 'green';
}

export type PerformanceRating = 'outstanding' | 'excellent' | 'good' | 'average';

export interface ScoreRatingInfo {
  status: PerformanceRating;
  label: 'Outstanding' | 'Excellent' | 'Good' | 'Average';
}

/**
 * 4-tier constructive performance rating (replaces Pass/Fail labels):
 * 80–100% -> Outstanding
 * 60–79%  -> Excellent
 * 40–59%  -> Good
 * < 40%   -> Average
 */
export function getScoreRating(scorePercentage: number): ScoreRatingInfo {
  const sc = Number(scorePercentage || 0);
  if (sc >= 80) return { status: 'outstanding', label: 'Outstanding' };
  if (sc >= 60) return { status: 'excellent', label: 'Excellent' };
  if (sc >= 40) return { status: 'good', label: 'Good' };
  return { status: 'average', label: 'Average' };
}

/** Live dashboard shows Top 50% of approved participants, capped at max 10. */
export function getLeaderboardTopLimit(approvedCount: number): number {
  if (approvedCount <= 0) return 0;
  return Math.min(10, Math.ceil(approvedCount * 0.5));
}

export interface ScoreDistributionBucket {
  label: string;
  count: number;
  is_not_participated?: boolean;
}

/**
 * Builds the anonymous score distribution for a completed session.
 * Participants with 0 answered questions (or missing results) are grouped under
 * "Not participated" instead of "<40%", and that bucket is included only if count > 0.
 */
export function buildScoreDistribution(
  results: { score_percentage: number; answered_count: number }[],
  approvedCount = results.length,
): { buckets: ScoreDistributionBucket[]; notParticipatedCount: number } {
  const scoreBuckets: ScoreDistributionBucket[] = [
    { label: '<40%', count: 0 },
    { label: '40–59%', count: 0 },
    { label: '60–79%', count: 0 },
    { label: '80–100%', count: 0 },
  ];

  let zeroAnswerResults = 0;
  for (const r of results) {
    if (Number(r.answered_count || 0) <= 0) {
      zeroAnswerResults += 1;
      continue;
    }
    const sc = Number(r.score_percentage || 0);
    if (sc < 40) scoreBuckets[0].count += 1;
    else if (sc < 60) scoreBuckets[1].count += 1;
    else if (sc < 80) scoreBuckets[2].count += 1;
    else scoreBuckets[3].count += 1;
  }

  const missingResultCount = Math.max(0, approvedCount - results.length);
  const notParticipatedCount = zeroAnswerResults + missingResultCount;
  const buckets =
    notParticipatedCount > 0
      ? [{ label: 'Not participated', count: notParticipatedCount, is_not_participated: true }, ...scoreBuckets]
      : scoreBuckets;

  return { buckets, notParticipatedCount };
}
