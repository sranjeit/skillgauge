import { describe, it, expect } from 'vitest';
import { getTimerBand } from '../lib/exam';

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
});
