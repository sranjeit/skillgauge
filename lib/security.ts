import 'server-only';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { cookies } from 'next/headers';
import { serverEnv } from '@/lib/env';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // excludes 0, O, 1, I, L
export const EMP_SESSION_COOKIE = 'sg_emp_session';

export function hmacSha256(value: string): string {
  return crypto.createHmac('sha256', serverEnv.sessionHashSecret()).update(value).digest('hex');
}

export function getClientIpHmac(request: Request): string {
  const fwd = request.headers.get('x-forwarded-for');
  const rawIp = fwd ? fwd.split(',')[0].trim() : request.headers.get('x-real-ip') || 'unknown';
  return hmacSha256(rawIp);
}

export async function hashPasscode(pin: string): Promise<string> {
  return bcrypt.hash(pin, 10);
}

export async function verifyPasscode(pin: string, hash: string): Promise<boolean> {
  return bcrypt.compare(pin, hash);
}

export function generateQrToken(): string {
  return crypto.randomBytes(24).toString('base64url');
}

export function generateSessionCode(length = 6): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
  }
  return out;
}

export function generateTempPasscode(): string {
  return String(crypto.randomInt(0, 10000)).padStart(4, '0');
}

export async function createEmployeeSession(employeeId: string): Promise<void> {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHmac = hmacSha256(rawToken);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const supabase = createSupabaseServiceClient();

  // Single active device policy: invalidate any prior active sessions for this employee
  await supabase
    .from('employee_sessions')
    .update({ revoked_at: new Date().toISOString() })
    .eq('employee_id', employeeId)
    .is('revoked_at', null);

  const { error } = await supabase.from('employee_sessions').insert({
    employee_id: employeeId,
    session_token_hmac: tokenHmac,
    expires_at: expiresAt.toISOString(),
  });
  if (error) throw new Error(error.message);

  cookies().set(EMP_SESSION_COOKIE, rawToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  });
}

export async function getEmployeeFromCookie(): Promise<{
  id: string;
  employee_code: string;
  full_name: string;
  mobile_number: string;
  department_id: string;
  department_name: string;
  is_active: boolean;
  account_status: 'pending_approval' | 'active' | 'rejected';
} | null> {
  const rawToken = cookies().get(EMP_SESSION_COOKIE)?.value;
  if (!rawToken) return null;

  const tokenHmac = hmacSha256(rawToken);
  const supabase = createSupabaseServiceClient();
  const { data: sess } = await supabase
    .from('employee_sessions')
    .select('id, employee_id, expires_at, revoked_at')
    .eq('session_token_hmac', tokenHmac)
    .is('revoked_at', null)
    .maybeSingle();

  if (!sess || new Date(sess.expires_at).getTime() <= Date.now()) return null;

  const { data: emp } = await supabase
    .from('employees')
    .select('id, employee_code, full_name, mobile_number, department_id, is_active, account_status, departments(name)')
    .eq('id', sess.employee_id)
    .maybeSingle();

  if (!emp || !emp.is_active || emp.account_status !== 'active') return null;

  await supabase.from('employee_sessions').update({ last_seen_at: new Date().toISOString() }).eq('id', sess.id);

  return {
    id: emp.id,
    employee_code: emp.employee_code,
    full_name: emp.full_name,
    mobile_number: emp.mobile_number,
    department_id: emp.department_id,
    department_name: (emp as any).departments?.name || 'Unknown',
    is_active: emp.is_active,
    account_status: emp.account_status,
  };
}

export async function revokeEmployeeSessionCookie(): Promise<void> {
  const rawToken = cookies().get(EMP_SESSION_COOKIE)?.value;
  if (rawToken) {
    const supabase = createSupabaseServiceClient();
    await supabase
      .from('employee_sessions')
      .update({ revoked_at: new Date().toISOString() })
      .eq('session_token_hmac', hmacSha256(rawToken));
  }
  cookies().set(EMP_SESSION_COOKIE, '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 0 });
}
