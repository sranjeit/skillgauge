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
