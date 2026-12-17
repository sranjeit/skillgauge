import { describe, it, expect } from 'vitest';
import { mapShuffledOptions, isParticipantDisconnected } from '../lib/exam';

describe('Phase 4 Exam Engine helpers', () => {
  it('maps shuffled options without leaking option_map or correct_option', () => {
    const raw = { option_a: 'Alpha', option_b: 'Beta', option_c: 'Gamma', option_d: 'Delta' };
    const mapped = mapShuffledOptions(raw, { A: 'C', B: 'A', C: 'D', D: 'B' });
    expect(mapped).toEqual({ A: 'Gamma', B: 'Alpha', C: 'Delta', D: 'Beta' });
    expect(JSON.stringify(mapped)).not.toContain('correct');
    expect(JSON.stringify(mapped)).not.toContain('option_map');
  });

  it('detects disconnected participants only when in_progress and heartbeat > 30s stale', () => {
    const now = Date.parse('2026-12-17T10:00:00Z');
    expect(isParticipantDisconnected('in_progress', '2026-12-17T09:59:45Z', now)).toBe(false);
    expect(isParticipantDisconnected('in_progress', '2026-12-17T09:59:20Z', now)).toBe(true);
    expect(isParticipantDisconnected('completed', '2026-12-17T09:00:00Z', now)).toBe(false);
    expect(isParticipantDisconnected('in_progress', null, now)).toBe(true);
  });
});
