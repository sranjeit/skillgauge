import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { generateTempPasscode, hashPasscode } from '@/lib/security';
import { maskMobile } from '@/lib/validation';
import { logAuditEvent } from '@/lib/audit';

export async function GET(request: NextRequest) {
  try {
    const admin = await requireAdminApi();
    const status = new URL(request.url).searchParams.get('status') || 'pending';
    const supabase = createSupabaseServiceClient();

    let query = supabase
      .from('employee_account_requests')
      .select(
        'id, employee_id, request_type, requested_mobile_number, exam_id, status, note, review_note, created_at, reviewed_at, exams(name), employees(employee_code, full_name, mobile_number, departments(name))',
      )
      .order('created_at', { ascending: false })
      .limit(50);

    if (status !== 'all') {
      query = query.eq('status', status);
    }

    const { data, error } = await query;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const isSuperAdmin = admin.role === 'super_admin';
    const requests = (data || []).map((r: any) => ({
      id: r.id,
      employee_id: r.employee_id,
      employee_code: r.employees?.employee_code || null,
      full_name: r.employees?.full_name || 'Unknown',
      department_name: r.employees?.departments?.name || 'Unknown',
      current_mobile: isSuperAdmin
        ? r.employees?.mobile_number || ''
        : maskMobile(r.employees?.mobile_number || ''),
      requested_mobile: r.requested_mobile_number
        ? isSuperAdmin
          ? r.requested_mobile_number
          : maskMobile(r.requested_mobile_number)
        : null,
      exam_id: r.exam_id || null,
      exam_name: r.exams?.name || null,
      request_type: r.request_type,
      status: r.status,
      note: r.note,
      review_note: r.review_note,
      created_at: r.created_at,
      reviewed_at: r.reviewed_at,
    }));

    return NextResponse.json({ requests, isSuperAdmin });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdminApi();
    const body = await request.json();
    const requestId = String(body.requestId || '');
    const decision = body.decision;
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 300) : '';

    if (!requestId || (decision !== 'approve' && decision !== 'reject')) {
      return NextResponse.json({ error: 'Provide requestId and decision ("approve" or "reject").' }, { status: 400 });
    }

    const supabase = createSupabaseServiceClient();
    const { data: reqRow } = await supabase
      .from('employee_account_requests')
      .select('id, employee_id, exam_id, request_type, status, employees(full_name, employee_code)')
      .eq('id', requestId)
      .maybeSingle();

    if (!reqRow) return NextResponse.json({ error: 'Request not found' }, { status: 404 });
    if (reqRow.status !== 'pending') {
      return NextResponse.json({ error: 'Request has already been processed' }, { status: 400 });
    }

    if (decision === 'reject') {
      const { error } = await supabase
        .from('employee_account_requests')
        .update({
          status: 'rejected',
          reviewed_by: admin.id,
          reviewed_at: new Date().toISOString(),
          review_note: note || null,
        })
        .eq('id', requestId);

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });

      await logAuditEvent({
        actorId: admin.id,
        action: `employee.${reqRow.request_type}_rejected`,
        entityType: 'employee_account_request',
        entityId: requestId,
        reason: note || undefined,
        details: {
          employee_id: reqRow.employee_id,
          employee_code: (reqRow as any).employees?.employee_code,
          actor_role: admin.role,
        },
      });

      return NextResponse.json({ ok: true, status: 'rejected' });
    }

    // Approve mobile_change
    if (reqRow.request_type === 'mobile_change') {
      const { data, error } = await supabase.rpc('approve_mobile_change_request', {
        p_request_id: requestId,
        p_admin_id: admin.id,
        p_review_note: note || null,
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ ok: true, status: 'approved', result: data });
    }

    // Approve cooldown_reset: grant 7-day cooldown override via grant_override RPC
    if (reqRow.request_type === 'cooldown_reset') {
      if (!reqRow.exam_id) {
        return NextResponse.json({ error: 'Exam ID missing on cooldown reset request.' }, { status: 400 });
      }
      const { data: ov, error: ovErr } = await supabase.rpc('grant_override', {
        p_employee_id: reqRow.employee_id,
        p_exam_id: reqRow.exam_id,
        p_override_type: 'cooldown',
        p_reason: note || 'Approved employee cooldown reset request',
        p_admin_id: admin.id,
        p_expires_days: 7,
      });
      if (ovErr) return NextResponse.json({ error: ovErr.message }, { status: 400 });

      await supabase
        .from('employee_account_requests')
        .update({
          status: 'approved',
          reviewed_by: admin.id,
          reviewed_at: new Date().toISOString(),
          review_note: note || 'Cooldown reset approved',
        })
        .eq('id', requestId);

      return NextResponse.json({ ok: true, status: 'approved', override: ov });
    }

    // Approve pin_reset: issue a hashed single-use 4-digit recovery code (expires in 24h) and revoke old sessions
    const tempCode = generateTempPasscode();
    const tempHash = await hashPasscode(tempCode);
    const { error: rpcErr } = await supabase.rpc('issue_temp_passcode', {
      p_employee_id: reqRow.employee_id,
      p_admin_id: admin.id,
      p_temp_passcode_hash: tempHash,
    });
    if (rpcErr) return NextResponse.json({ error: rpcErr.message }, { status: 400 });

    // Revoke existing sessions
    await supabase
      .from('employee_sessions')
      .update({ revoked_at: new Date().toISOString() })
      .eq('employee_id', reqRow.employee_id)
      .is('revoked_at', null);

    await supabase
      .from('employee_account_requests')
      .update({
        status: 'approved',
        reviewed_by: admin.id,
        reviewed_at: new Date().toISOString(),
        review_note: note || 'Physical identity verified; one-time recovery code issued',
      })
      .eq('id', requestId);

    return NextResponse.json({
      ok: true,
      status: 'approved',
      tempPasscode: tempCode,
      employeeName: (reqRow as any).employees?.full_name || 'Employee',
    });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
