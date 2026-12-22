import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { normaliseMobile, PasscodeSchema } from '@/lib/validation';
import {
  createEmployeeSession,
  getClientIpHmac,
  getEmployeeFromCookie,
  hashPasscode,
  hmacSha256,
  verifyPasscode,
} from '@/lib/security';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const qrToken = typeof body.qrToken === 'string' ? body.qrToken.trim() : '';
    const sessionCode = typeof body.sessionCode === 'string' ? body.sessionCode.trim().toUpperCase() : '';
    if (!qrToken && !sessionCode) {
      return NextResponse.json({ error: 'Session QR or code required' }, { status: 400 });
    }

    const ipHmac = getClientIpHmac(request);
    const supabase = createSupabaseServiceClient();

    const useSession = Boolean(body.useSession);
    const cookieEmp = await getEmployeeFromCookie();

    // Fast path: already authenticated active employee joining an open session
    if (useSession && cookieEmp) {
      const mobileHmac = hmacSha256(cookieEmp.mobile_number);
      const { data: rl } = await supabase.rpc('record_join_attempt', { p_mobile_hmac: mobileHmac, p_ip_hmac: ipHmac });
      if (rl && !(rl as any).allowed) {
        return NextResponse.json({ error: 'Too many attempts. Please wait and try again.' }, { status: 429 });
      }

      let sessQuery = supabase
        .from('exam_sessions')
        .select('id, exam_id, status, join_expires_at, exams(name)')
        .in('status', ['ready', 'in_progress']);
      if (qrToken) sessQuery = sessQuery.eq('qr_token_hash', hmacSha256(qrToken));
      else sessQuery = sessQuery.eq('session_code_hash', hmacSha256(sessionCode));
      const { data: session } = await sessQuery.maybeSingle();

      if (
        !session ||
        (session.status === 'ready' && session.join_expires_at && new Date(session.join_expires_at).getTime() <= Date.now())
      ) {
        return NextResponse.json({ error: 'Session is not open for joining' }, { status: 404 });
      }

      const joinSource = qrToken ? 'qr' : 'code';
      const { data: joined, error: joinErr } = await supabase.rpc('register_or_join_session', {
        p_session_id: session.id,
        p_mobile_number: cookieEmp.mobile_number,
        p_full_name: null,
        p_department_id: null,
        p_passcode_hash: null,
        p_join_source: joinSource,
        p_ip_hmac: ipHmac,
      });

      if (joinErr) {
        const match = joinErr.message.match(/Retake blocked by cooldown until\s+(.+)/i);
        if (match) {
          return NextResponse.json(
            {
              error: 'Retake is currently in cooldown.',
              code: 'COOLDOWN_BLOCKED',
              cooldownEndsAt: match[1].trim(),
              examId: session.exam_id,
              examName: (session as any).exams?.name || 'Exam',
            },
            { status: 400 },
          );
        }
        return NextResponse.json({ error: joinErr.message }, { status: 400 });
      }
      return NextResponse.json({ mode: 'joined', sessionId: session.id, participant: joined });
    }

    const mobile = normaliseMobile(body.mobile);
    if (!mobile) return NextResponse.json({ error: 'Valid 10-digit mobile number required' }, { status: 400 });

    const mobileHmac = hmacSha256(mobile);
    const { data: rl } = await supabase.rpc('record_join_attempt', { p_mobile_hmac: mobileHmac, p_ip_hmac: ipHmac });
    if (rl && !(rl as any).allowed) {
      return NextResponse.json({ error: 'Too many attempts. Please wait and try again.' }, { status: 429 });
    }

    let sessQuery = supabase
      .from('exam_sessions')
      .select('id, exam_id, status, join_expires_at, exams(name)')
      .in('status', ['ready', 'in_progress']);
    if (qrToken) sessQuery = sessQuery.eq('qr_token_hash', hmacSha256(qrToken));
    else sessQuery = sessQuery.eq('session_code_hash', hmacSha256(sessionCode));
    const { data: session } = await sessQuery.maybeSingle();

    if (
      !session ||
      (session.status === 'ready' && session.join_expires_at && new Date(session.join_expires_at).getTime() <= Date.now())
    ) {
      return NextResponse.json({ error: 'Session is not open for joining' }, { status: 404 });
    }

    const joinSource = qrToken ? 'qr' : 'code';
    const { data: emp } = await supabase
      .from('employees')
      .select('id, employee_code, full_name, is_active, account_status, registered_at, rejection_reason')
      .eq('mobile_number', mobile)
      .maybeSingle();

    // Path 1: First-time employee self-registration (pending Coordinator verification; no PIN yet)
    if (!emp) {
      if (session.status !== 'ready') {
        return NextResponse.json(
          { error: 'This exam has already started and is no longer accepting new registrations.' },
          { status: 403 },
        );
      }
      const fullName = String(body.fullName || '').trim();
      const departmentId = String(body.departmentId || '').trim();
      if (!fullName || !departmentId) {
        return NextResponse.json({ error: 'Full name and department are required' }, { status: 400 });
      }

      const { data: reg, error: regErr } = await supabase.rpc('register_employee_for_approval', {
        p_session_id: session.id,
        p_mobile_number: mobile,
        p_full_name: fullName,
        p_department_id: departmentId,
        p_ip_hmac: ipHmac,
      });

      if (regErr) return NextResponse.json({ error: regErr.message }, { status: 400 });

      return NextResponse.json({
        mode: 'pending_approval',
        sessionId: session.id,
        employee: {
          employeeId: (reg as any).employee_id,
          employeeCode: (reg as any).employee_code,
          fullName: (reg as any).full_name,
          accountStatus: (reg as any).account_status,
          registeredAt: (reg as any).registered_at,
        },
        alreadySubmitted: Boolean((reg as any).already_submitted),
      });
    }

    if (emp.account_status === 'pending_approval') {
      return NextResponse.json({
        mode: 'pending_approval',
        sessionId: session.id,
        employee: {
          employeeId: emp.id,
          employeeCode: emp.employee_code,
          fullName: emp.full_name,
          accountStatus: emp.account_status,
          registeredAt: emp.registered_at,
        },
        alreadySubmitted: true,
      });
    }

    if (emp.account_status === 'rejected') {
      return NextResponse.json(
        {
          error: emp.rejection_reason
            ? `Your registration was rejected: ${emp.rejection_reason}`
            : 'Your registration was rejected. Contact your Coordinator.',
        },
        { status: 403 },
      );
    }

    if (!emp.is_active) {
      return NextResponse.json({ error: 'Account is inactive. Contact Admin.' }, { status: 403 });
    }

    // Check lock BEFORE any bcrypt comparison
    const { data: lock } = await supabase.rpc('check_passcode_lock', { p_employee_id: emp.id });
    if ((lock as any)?.is_locked) {
      const mins = Math.ceil(((lock as any).seconds_remaining || 60) / 60);
      return NextResponse.json(
        { error: `Account locked. Try again in ${mins} minute(s) or contact Admin.` },
        { status: 429 },
      );
    }

    let passcodeHashToSave: string | null = null;

    if (!(lock as any)?.has_passcode) {
      // Path 2: Approved employee (or pre-imported employee) setting their initial 4-digit PIN
      const pinCheck = PasscodeSchema.safeParse(body.passcode);
      if (!pinCheck.success) return NextResponse.json({ error: pinCheck.error.issues[0].message }, { status: 400 });
      if (body.passcode !== body.confirmPasscode) {
        return NextResponse.json({ error: 'Passcodes do not match' }, { status: 400 });
      }
      passcodeHashToSave = await hashPasscode(pinCheck.data);
    } else {
      // Path 3: Existing active employee with PIN
      const pinCheck = PasscodeSchema.safeParse(body.passcode);
      if (!pinCheck.success) return NextResponse.json({ error: pinCheck.error.issues[0].message }, { status: 400 });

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
          p_endpoint: 'join',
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
          return NextResponse.json(
            { requiresPasscodeChange: true, error: 'Temporary code accepted. Set a new 4-digit passcode.' },
            { status: 200 },
          );
        }
        if (body.newPasscode !== body.confirmNewPasscode) {
          return NextResponse.json({ error: 'New passcodes do not match' }, { status: 400 });
        }
        if (body.newPasscode === body.passcode) {
          return NextResponse.json({ error: 'New passcode must differ from the temporary code' }, { status: 400 });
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
          p_endpoint: 'join',
        });
      }
    }

    const { data: joined, error: joinErr } = await supabase.rpc('register_or_join_session', {
      p_session_id: session.id,
      p_mobile_number: mobile,
      p_full_name: null,
      p_department_id: null,
      p_passcode_hash: passcodeHashToSave,
      p_join_source: joinSource,
      p_ip_hmac: ipHmac,
    });

    if (joinErr) {
      const match = joinErr.message.match(/Retake blocked by cooldown until\s+(.+)/i);
      if (match) {
        return NextResponse.json(
          {
            error: 'Retake is currently in cooldown.',
            code: 'COOLDOWN_BLOCKED',
            cooldownEndsAt: match[1].trim(),
            examId: session.exam_id,
            examName: (session as any).exams?.name || 'Exam',
          },
          { status: 400 },
        );
      }
      return NextResponse.json({ error: joinErr.message }, { status: 400 });
    }

    await createEmployeeSession((joined as any).employee_id);
    return NextResponse.json({ mode: 'joined', sessionId: session.id, participant: joined });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
