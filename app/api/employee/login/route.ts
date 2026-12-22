import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { normaliseMobile, PasscodeSchema } from '@/lib/validation';
import { createEmployeeSession, getClientIpHmac, hashPasscode, hmacSha256, verifyPasscode } from '@/lib/security';

const GENERIC_AUTH_ERROR = 'Invalid mobile number or passcode.';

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

    const { data: emp } = await supabase
      .from('employees')
      .select('id, is_active, account_status')
      .eq('mobile_number', mobile)
      .maybeSingle();

    // Generic error to avoid revealing whether a mobile number is registered
    if (!emp || emp.account_status !== 'active' || !emp.is_active) {
      return NextResponse.json({ error: GENERIC_AUTH_ERROR }, { status: 401 });
    }

    const { data: lock } = await supabase.rpc('check_passcode_lock', { p_employee_id: emp.id });
    if ((lock as any)?.is_locked) {
      const mins = Math.ceil(((lock as any).seconds_remaining || 60) / 60);
      return NextResponse.json({ error: `Account locked. Try again in ${mins} minute(s) or contact Admin.` }, { status: 429 });
    }
    if (!(lock as any)?.has_passcode) {
      return NextResponse.json({ requiresInitialPin: true }, { status: 200 });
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
        return NextResponse.json({ error: 'Too many incorrect attempts. Account locked for 15 minutes.' }, { status: 429 });
      }
      return NextResponse.json({ error: GENERIC_AUTH_ERROR }, { status: 401 });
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

    // Check if the employee has an active in-progress exam session so they can resume immediately
    const { data: activeParts } = await supabase
      .from('session_participants')
      .select('session_id, status, exam_sessions(status)')
      .eq('employee_id', emp.id)
      .in('status', ['approved', 'in_progress'])
      .order('updated_at', { ascending: false })
      .limit(5);

    const activeInProgress = (activeParts || []).find(
      (p: any) => p.exam_sessions?.status === 'in_progress',
    );

    return NextResponse.json({
      ok: true,
      activeSessionId: activeInProgress?.session_id || null,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
