import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { normaliseMobile, PasscodeSchema } from '@/lib/validation';
import { createEmployeeSession, getClientIpHmac, hashPasscode, hmacSha256 } from '@/lib/security';

/**
 * Allows a newly-approved employee (account_status = 'active', passcode_hash IS NULL)
 * to check their registration approval status and set their initial 4-digit PIN —
 * even if the originating examination session has already closed.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const mobile = normaliseMobile(body.mobile);
    if (!mobile) {
      return NextResponse.json({ error: 'Enter a valid 10-digit mobile number' }, { status: 400 });
    }

    const action = body.action === 'status' ? 'status' : 'set_pin';
    const mobileHmac = hmacSha256(mobile);
    const ipHmac = getClientIpHmac(request);
    const supabase = createSupabaseServiceClient();

    // Only consume rate-limit quota on actual PIN-setting writes, not live status polling
    if (action === 'set_pin') {
      const { data: rl } = await supabase.rpc('record_join_attempt', {
        p_mobile_hmac: mobileHmac,
        p_ip_hmac: ipHmac,
      });
      if (rl && !(rl as any).allowed) {
        return NextResponse.json({ error: 'Too many attempts. Please wait a few minutes.' }, { status: 429 });
      }
    }

    const { data: emp } = await supabase
      .from('employees')
      .select('id, employee_code, full_name, is_active, account_status, registered_at, rejection_reason, registered_session_id, departments(name)')
      .eq('mobile_number', mobile)
      .maybeSingle();

    if (!emp) {
      return NextResponse.json({ error: 'No registration found for this mobile number.' }, { status: 404 });
    }

    const { data: cred } = await supabase
      .from('employee_credentials')
      .select('passcode_hash')
      .eq('employee_id', emp.id)
      .maybeSingle();

    const hasPasscode = Boolean(cred?.passcode_hash);

    if (action === 'status') {
      let sessionOpen = false;
      if (emp.registered_session_id) {
        const { data: sess } = await supabase
          .from('exam_sessions')
          .select('status, join_expires_at')
          .eq('id', emp.registered_session_id)
          .maybeSingle();
        sessionOpen = Boolean(
          sess &&
            sess.status === 'ready' &&
            (!sess.join_expires_at || new Date(sess.join_expires_at).getTime() > Date.now()),
        );
      }

      return NextResponse.json({
        employee: {
          employeeCode: emp.employee_code,
          fullName: emp.full_name,
          departmentName: (emp as any).departments?.name || 'Unknown',
          accountStatus: emp.account_status,
          isActive: emp.is_active,
          registeredAt: emp.registered_at,
          rejectionReason: emp.rejection_reason,
          hasPasscode,
        },
        sessionOpen,
      });
    }

    // Action: set initial 4-digit PIN (only when active and no PIN has been set yet)
    if (emp.account_status !== 'active' || !emp.is_active) {
      return NextResponse.json({ error: 'Your account must be approved before setting a PIN.' }, { status: 403 });
    }
    if (hasPasscode) {
      return NextResponse.json({ error: 'PIN is already set. Please sign in.' }, { status: 400 });
    }

    const pinCheck = PasscodeSchema.safeParse(body.passcode);
    if (!pinCheck.success) {
      return NextResponse.json({ error: pinCheck.error.issues[0].message }, { status: 400 });
    }
    if (body.passcode !== body.confirmPasscode) {
      return NextResponse.json({ error: 'PINs do not match' }, { status: 400 });
    }

    const passcodeHash = await hashPasscode(pinCheck.data);
    const { error: upsertErr } = await supabase
      .from('employee_credentials')
      .upsert(
        {
          employee_id: emp.id,
          passcode_hash: passcodeHash,
          passcode_set_at: new Date().toISOString(),
          must_change_passcode: false,
        },
        { onConflict: 'employee_id' },
      );

    if (upsertErr) {
      return NextResponse.json({ error: upsertErr.message }, { status: 500 });
    }

    await createEmployeeSession(emp.id);
    return NextResponse.json({
      ok: true,
      employeeCode: emp.employee_code,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
