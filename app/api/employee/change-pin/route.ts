import { NextResponse, type NextRequest } from 'next/server';
import {
  getClientIpHmac,
  getEmployeeFromCookie,
  hashPasscode,
  hmacSha256,
  verifyPasscode,
} from '@/lib/security';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { PasscodeSchema } from '@/lib/validation';

/**
 * Allows a signed-in employee to change their 4-digit PIN using their current PIN.
 * Does NOT require an admin temporary code.
 */
export async function POST(request: NextRequest) {
  try {
    const emp = await getEmployeeFromCookie();
    if (!emp) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json();
    const curCheck = PasscodeSchema.safeParse(body.currentPin);
    if (!curCheck.success) {
      return NextResponse.json({ error: 'Enter your current 4-digit PIN.' }, { status: 400 });
    }
    const newCheck = PasscodeSchema.safeParse(body.newPin);
    if (!newCheck.success) {
      return NextResponse.json({ error: newCheck.error.issues[0].message }, { status: 400 });
    }
    if (body.newPin !== body.confirmNewPin) {
      return NextResponse.json({ error: 'New PINs do not match.' }, { status: 400 });
    }
    if (body.newPin === body.currentPin) {
      return NextResponse.json({ error: 'New PIN must be different from your current PIN.' }, { status: 400 });
    }

    const ipHmac = getClientIpHmac(request);
    const mobileHmac = hmacSha256(emp.mobile_number);
    const supabase = createSupabaseServiceClient();

    const { data: lock } = await supabase.rpc('check_passcode_lock', { p_employee_id: emp.id });
    if ((lock as any)?.is_locked) {
      const mins = Math.ceil(((lock as any).seconds_remaining || 60) / 60);
      return NextResponse.json({ error: `Account locked. Try again in ${mins} minute(s).` }, { status: 429 });
    }

    const { data: cred } = await supabase
      .from('employee_credentials')
      .select('passcode_hash')
      .eq('employee_id', emp.id)
      .maybeSingle();

    const valid = Boolean(cred?.passcode_hash) && (await verifyPasscode(curCheck.data, cred!.passcode_hash!));
    if (!valid) {
      await supabase.rpc('record_passcode_failure', {
        p_employee_id: emp.id,
        p_mobile_hmac: mobileHmac,
        p_ip_hmac: ipHmac,
        p_endpoint: 'change_pin',
      });
      return NextResponse.json({ error: 'Current PIN is incorrect.' }, { status: 401 });
    }

    const newHash = await hashPasscode(newCheck.data);
    const { error: setErr } = await supabase.rpc('set_new_passcode', {
      p_employee_id: emp.id,
      p_new_passcode_hash: newHash,
      p_ip_hmac: ipHmac,
    });
    if (setErr) return NextResponse.json({ error: setErr.message }, { status: 400 });

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
