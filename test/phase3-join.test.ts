import { describe, it, expect } from 'vitest';
import bcrypt from 'bcryptjs';
import { PasscodeSchema, SessionCreateSchema } from '../lib/validation';

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

describe('Phase 3 Join, Session & Passcode validation', () => {
  it('validates 4-digit numeric passcodes strictly', () => {
    expect(PasscodeSchema.safeParse('0123').success).toBe(true);
    expect(PasscodeSchema.safeParse('9999').success).toBe(true);
    expect(PasscodeSchema.safeParse('123').success).toBe(false);
    expect(PasscodeSchema.safeParse('12345').success).toBe(false);
    expect(PasscodeSchema.safeParse('12a4').success).toBe(false);
  });

  it('validates SessionCreateSchema', () => {
    const ok = SessionCreateSchema.safeParse({ exam_id: '44444444-4444-4444-4444-444444444401', duration_minutes: 25 });
    expect(ok.success).toBe(true);
    expect(SessionCreateSchema.safeParse({ exam_id: 'not-a-uuid' }).success).toBe(false);
  });

  it('session code alphabet excludes ambiguous characters 0, O, 1, I, L', () => {
    for (const ch of ['0', 'O', '1', 'I', 'L']) {
      expect(CODE_ALPHABET.includes(ch)).toBe(false);
    }
  });

  it('hashes and verifies 4-digit passcode with bcryptjs', async () => {
    const hash = await bcrypt.hash('4829', 4);
    expect(hash).not.toBe('4829');
    expect(await bcrypt.compare('4829', hash)).toBe(true);
    expect(await bcrypt.compare('0000', hash)).toBe(false);
  });
});
