import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { normaliseMobile, PasscodeSchema } from '@/lib/validation';
import { createEmployeeSession, getClientIpHmac, hashPasscode, hmacSha256, verifyPasscode } from '@/lib/security';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const mobile = normaliseMobile(body.mobile);
    if (!mobile) return NextResponse.json({ error: 'Enter a valid 10-digit mobile number' }, { status: 400 });

    const pinCheck = PasscodeSchema.safeParse(body.passcode);
    if (!pinCheck.success) return NextResponse.json({ error: pinCheck.error.issues[0].message }, { status: 400 });

    const mobileHmac = hmacSha256(mobile);
    const ipHmac = getClientIpHmac(request);
    const supabase = createSupabaseServiceClient();

    const { data: rl } = await supabase.rpc('record_join_attempt', { p_mobile_hmac: mobileHmac, p_ip_hmac: ipHmac });
    if (rl && !(rl as any).allowed) {
      return NextResponse.json({ error: 'Too many login attempts. Please wait a few minutes.' }, { status: 429 });
    }

    const { data: emp } = await supabase.from('employees').select('id, is_active').eq('mobile_number', mobile).maybeSingle();
    if (!emp) {
      return NextResponse.json({ error: 'This number is not registered. Please contact Admin.' }, { status: 404 });
    }
    if (!emp.is_active) {
      return NextResponse.json({ error: 'Account is inactive. Please contact Admin.' }, { status: 403 });
    }

    const { data: lock } = await supabase.rpc('check_passcode_lock', { p_employee_id: emp.id });
    if ((lock as any)?.is_locked) {
      const mins = Math.ceil(((lock as any).seconds_remaining || 60) / 60);
      return NextResponse.json({ error: `Account locked. Try again in ${mins} minute(s) or contact Admin.` }, { status: 429 });
    }
    if (!(lock as any)?.has_passcode) {
      return NextResponse.json({ error: 'No passcode set yet. Scan a live session QR or contact Admin.' }, { status: 400 });
    }
    if ((lock as any)?.temp_passcode_expired) {
      return NextResponse.json({ error: 'Temporary passcode expired. Ask Admin for a new reset.' }, { status: 403 });
    }

    const { data: cred } = await supabase
      .from('employee_credentials')
      .select('passcode_hash, must_change_passcode')
      .eq('employee_id', emp.id)
      .single();

    const valid = Boolean(cred?.passcode_hash) && (await verifyPasscode(pinCheck.data, cred!.passcode_hash!));
    if (!valid) {
      const { data: fail } = await supabase.rpc('record_passcode_failure', {
        p_employee_id: emp.id,
        p_mobile_hmac: mobileHmac,
        p_ip_hmac: ipHmac,
        p_endpoint: 'login',
      });
      if ((fail as any)?.is_locked) {
        return NextResponse.json({ error: '5 wrong passcodes. Account locked for 15 minutes.' }, { status: 429 });
      }
      const left = Math.max(0, 5 - Number((fail as any)?.failed_attempts || 0));
      return NextResponse.json({ error: `Incorrect passcode (${left} attempt(s) left)` }, { status: 401 });
    }

    if (cred?.must_change_passcode) {
      const newPin = PasscodeSchema.safeParse(body.newPasscode);
      if (!newPin.success) {
        return NextResponse.json({ requiresPasscodeChange: true }, { status: 200 });
      }
      if (body.newPasscode !== body.confirmNewPasscode) {
        return NextResponse.json({ error: 'New passcodes do not match' }, { status: 400 });
      }
      if (body.newPasscode === body.passcode) {
        return NextResponse.json({ error: 'New passcode must differ from temporary code' }, { status: 400 });
      }
      const newHash = await hashPasscode(newPin.data);
      const { error: setErr } = await supabase.rpc('set_new_passcode', {
        p_employee_id: emp.id,
        p_new_passcode_hash: newHash,
        p_ip_hmac: ipHmac,
      });
      if (setErr) return NextResponse.json({ error: setErr.message }, { status: 400 });
    } else {
      await supabase.rpc('record_passcode_success', {
        p_employee_id: emp.id,
        p_mobile_hmac: mobileHmac,
        p_ip_hmac: ipHmac,
        p_endpoint: 'login',
      });
    }

    await createEmployeeSession(emp.id);
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
