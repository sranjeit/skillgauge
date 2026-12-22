import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { normaliseMobile } from '@/lib/validation';
import { getClientIpHmac, getEmployeeFromCookie, hmacSha256 } from '@/lib/security';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const qrToken = typeof body.qrToken === 'string' ? body.qrToken.trim() : '';
    const sessionCode = typeof body.sessionCode === 'string' ? body.sessionCode.trim().toUpperCase() : '';
    if (!qrToken && !sessionCode) {
      return NextResponse.json({ error: 'Scan the QR code or enter the session code' }, { status: 400 });
    }

    const useSession = Boolean(body.useSession);
    const cookieEmp = await getEmployeeFromCookie();

    // If checking via existing authenticated session without re-entering mobile
    let mobile: string | null = null;
    if (useSession && cookieEmp) {
      mobile = cookieEmp.mobile_number;
    } else {
      mobile = normaliseMobile(body.mobile);
      if (!mobile) {
        return NextResponse.json({ error: 'Enter a valid 10-digit mobile number starting with 6–9' }, { status: 400 });
      }
    }

    const mobileHmac = hmacSha256(mobile);
    const ipHmac = getClientIpHmac(request);
    const supabase = createSupabaseServiceClient();

    const { data: rl } = await supabase.rpc('record_join_attempt', {
      p_mobile_hmac: mobileHmac,
      p_ip_hmac: ipHmac,
    });
    if (rl && !(rl as any).allowed) {
      return NextResponse.json({ error: 'Too many attempts. Please wait a few minutes and try again.' }, { status: 429 });
    }

    let sessQuery = supabase
      .from('exam_sessions')
      .select('id, name, status, join_expires_at, exams(name, is_active)')
      .in('status', ['ready', 'in_progress']);

    if (qrToken) sessQuery = sessQuery.eq('qr_token_hash', hmacSha256(qrToken));
    else sessQuery = sessQuery.eq('session_code_hash', hmacSha256(sessionCode));

    const { data: session } = await sessQuery.maybeSingle();
    if (
      !session ||
      (session.status === 'ready' && session.join_expires_at && new Date(session.join_expires_at).getTime() <= Date.now())
    ) {
      return NextResponse.json({ error: 'Invalid or expired session QR/code' }, { status: 404 });
    }

    const exam = (session as any).exams;
    if (!exam?.is_active) {
      return NextResponse.json({ error: 'This exam is currently inactive' }, { status: 400 });
    }

    const sessionPayload = { id: session.id, name: session.name, examName: exam.name, status: session.status };
    const isInProgress = session.status === 'in_progress';

    // If the caller is already authenticated as this employee, skip PIN re-entry
    if (cookieEmp && cookieEmp.mobile_number === mobile) {
      if (isInProgress) {
        const { data: existingPart } = await supabase
          .from('session_participants')
          .select('id, status')
          .eq('session_id', session.id)
          .eq('employee_id', cookieEmp.id)
          .maybeSingle();
        if (!existingPart || !['approved', 'in_progress', 'completed', 'auto_submitted'].includes(existingPart.status)) {
          return NextResponse.json(
            { error: 'This exam has already started and is no longer accepting new participants.' },
            { status: 403 },
          );
        }
      }
      return NextResponse.json({
        mode: 'authenticated',
        rejoin: isInProgress,
        session: sessionPayload,
        employee: {
          employeeCode: cookieEmp.employee_code,
          fullName: cookieEmp.full_name,
          departmentName: cookieEmp.department_name,
        },
      });
    }

    const { data: emp } = await supabase
      .from('employees')
      .select('id, employee_code, full_name, department_id, is_active, account_status, registered_at, rejection_reason, departments(name)')
      .eq('mobile_number', mobile)
      .maybeSingle();

    if (!emp) {
      if (isInProgress) {
        return NextResponse.json(
          { error: 'This exam has already started and is no longer accepting new participants.' },
          { status: 403 },
        );
      }
      const { data: departments } = await supabase
        .from('departments')
        .select('id, name')
        .eq('is_active', true)
        .order('name', { ascending: true });

      return NextResponse.json({
        mode: 'new',
        session: sessionPayload,
        departments: departments || [],
      });
    }

    if (isInProgress) {
      const { data: existingPart } = await supabase
        .from('session_participants')
        .select('id, status')
        .eq('session_id', session.id)
        .eq('employee_id', emp.id)
        .maybeSingle();
      if (!existingPart || !['approved', 'in_progress', 'completed', 'auto_submitted'].includes(existingPart.status)) {
        return NextResponse.json(
          { error: 'This exam has already started and is no longer accepting new participants.' },
          { status: 403 },
        );
      }
    }

    const empInfo = {
      employeeCode: emp.employee_code,
      fullName: emp.full_name,
      departmentName: (emp as any).departments?.name || 'Unknown',
    };

    if (emp.account_status === 'pending_approval') {
      return NextResponse.json({
        mode: 'pending_approval',
        session: sessionPayload,
        employee: {
          ...empInfo,
          accountStatus: emp.account_status,
          registeredAt: emp.registered_at,
        },
      });
    }

    if (emp.account_status === 'rejected') {
      return NextResponse.json({
        mode: 'rejected_account',
        session: sessionPayload,
        employee: {
          ...empInfo,
          accountStatus: emp.account_status,
          rejectionReason: emp.rejection_reason,
        },
      });
    }

    if (!emp.is_active) {
      return NextResponse.json({ error: 'Your account is inactive. Please contact Admin.' }, { status: 403 });
    }

    const { data: lock } = await supabase.rpc('check_passcode_lock', { p_employee_id: emp.id });
    if ((lock as any)?.is_locked) {
      const mins = Math.ceil(((lock as any).seconds_remaining || 60) / 60);
      return NextResponse.json(
        { error: `Account locked due to 5 wrong passcodes. Try again in ${mins} minute(s) or ask Admin to reset.` },
        { status: 429 },
      );
    }

    if (!(lock as any)?.has_passcode) {
      return NextResponse.json({
        mode: 'set_passcode',
        session: sessionPayload,
        employee: empInfo,
      });
    }

    return NextResponse.json({
      mode: 'login',
      session: sessionPayload,
      employee: empInfo,
      mustChangePasscode: Boolean((lock as any)?.must_change_passcode),
      tempPasscodeExpired: Boolean((lock as any)?.temp_passcode_expired),
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
