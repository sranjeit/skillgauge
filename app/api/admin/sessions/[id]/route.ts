import { NextResponse, type NextRequest } from 'next/server';
import QRCode from 'qrcode';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { maskMobile } from '@/lib/validation';
import { isParticipantDisconnected } from '@/lib/exam';
import { logAuditEvent } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const admin = await requireAdminApi();
    const sessionId = params.id;
    const supabase = createSupabaseServiceClient();
    await supabase.rpc('purge_expired_session_join_secrets');

    const { data: session, error } = await supabase
      .from('exam_sessions')
      .select('id, exam_id, name, questions_per_attempt, duration_minutes, passing_percentage, allow_skip, cooldown_days, status, join_expires_at, started_at, ends_at, completed_at, cancelled_at, cancel_reason, created_at, exams(name)')
      .eq('id', sessionId)
      .maybeSingle();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!session) return NextResponse.json({ error: 'Session not found' }, { status: 404 });

    if (session.status === 'in_progress') {
      await supabase.rpc('auto_submit_expired_attempts', { p_session_id: sessionId });
      const { data: refreshed } = await supabase
        .from('exam_sessions')
        .select('status, completed_at')
        .eq('id', sessionId)
        .single();
      if (refreshed) {
        session.status = refreshed.status;
        session.completed_at = refreshed.completed_at;
      }
    }

    let joinDisplay: { sessionCode: string; joinUrl: string; qrDataUrl: string; expiresAt: string } | null = null;
    let rejoinCode: string | null = null;
    if (session.status === 'ready' || session.status === 'in_progress') {
      const { data: secret } = await supabase
        .from('session_join_secrets')
        .select('qr_token, session_code, expires_at')
        .eq('session_id', sessionId)
        .maybeSingle();

      if (session.status === 'ready' && secret && new Date(secret.expires_at).getTime() > Date.now()) {
        const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
        const joinUrl = `${origin.replace(/\/$/, '')}/join?t=${encodeURIComponent(secret.qr_token)}`;
        const qrDataUrl = await QRCode.toDataURL(joinUrl, { width: 320, margin: 2 });
        joinDisplay = { sessionCode: secret.session_code, joinUrl, qrDataUrl, expiresAt: secret.expires_at };
      } else if (session.status === 'in_progress' && secret?.session_code) {
        rejoinCode = secret.session_code;
      }
    }

    const [{ data: participants }, { data: attempts }, { data: pendingRegs }, { data: pendingCooldowns }] = await Promise.all([
      supabase
        .from('session_participants')
        .select('id, employee_id, status, is_latecomer, join_source, joined_at, approved_at, rejected_at, rejection_reason, last_seen_at, employees(employee_code, full_name, mobile_number, departments(name))')
        .eq('session_id', sessionId)
        .order('joined_at', { ascending: false }),
      supabase
        .from('exam_attempts')
        .select('participant_id, status, current_question_order, answered_count')
        .eq('session_id', sessionId),
      supabase
        .from('employees')
        .select('id, employee_code, full_name, mobile_number, registered_at, account_status, departments(name)')
        .eq('registered_session_id', sessionId)
        .eq('account_status', 'pending_approval')
        .order('registered_at', { ascending: false }),
      supabase
        .from('employee_account_requests')
        .select('id, employee_id, exam_id, created_at, employees(employee_code, full_name, mobile_number, departments(name))')
        .eq('request_type', 'cooldown_reset')
        .eq('exam_id', session.exam_id)
        .eq('status', 'pending')
        .order('created_at', { ascending: false }),
    ]);

    const attemptMap = new Map((attempts || []).map((a) => [a.participant_id, a]));
    const nowMs = Date.now();
    const isSuperAdmin = admin.role === 'super_admin';
    const formatted = (participants || []).map((p: any) => {
      const att = attemptMap.get(p.id);
      const disconnected = isParticipantDisconnected(p.status, p.last_seen_at, nowMs);
      return {
        id: p.id,
        employee_id: p.employee_id,
        employee_code: p.employees?.employee_code || null,
        full_name: p.employees?.full_name || 'Unknown',
        department_name: p.employees?.departments?.name || 'Unknown',
        mobile_number: isSuperAdmin ? p.employees?.mobile_number : maskMobile(p.employees?.mobile_number || ''),
        status: p.status,
        display_status: disconnected ? 'disconnected' : p.status,
        is_latecomer: p.is_latecomer,
        join_source: p.join_source,
        joined_at: p.joined_at,
        rejection_reason: p.rejection_reason,
        last_seen_at: p.last_seen_at,
        current_question_order: att ? Math.min(att.current_question_order, session.questions_per_attempt) : null,
        answered_count: att?.answered_count ?? null,
      };
    });

    const pendingRegistrations = (pendingRegs || []).map((e: any) => ({
      id: e.id,
      employee_code: e.employee_code,
      full_name: e.full_name,
      department_name: e.departments?.name || 'Unknown',
      mobile_number: isSuperAdmin ? e.mobile_number : maskMobile(e.mobile_number || ''),
      account_status: e.account_status,
      registered_at: e.registered_at,
    }));

    const pendingCooldownRequests = (pendingCooldowns || []).map((r: any) => ({
      id: r.id,
      employee_id: r.employee_id,
      exam_id: r.exam_id,
      employee_code: r.employees?.employee_code || null,
      full_name: r.employees?.full_name || 'Unknown',
      department_name: r.employees?.departments?.name || 'Unknown',
      mobile_number: isSuperAdmin
        ? r.employees?.mobile_number || ''
        : maskMobile(r.employees?.mobile_number || ''),
      created_at: r.created_at,
    }));

    const counts = {
      pendingRegistrations: pendingRegistrations.length,
      pendingCooldownRequests: pendingCooldownRequests.length,
      waiting: formatted.filter((p) => p.status === 'waiting').length,
      approved: formatted.filter((p) => p.status === 'approved').length,
      rejected: formatted.filter((p) => p.status === 'rejected').length,
      active: formatted.filter((p) => ['in_progress', 'completed', 'auto_submitted'].includes(p.status)).length,
    };

    return NextResponse.json({
      session: { ...session, exam_name: (session as any).exams?.name || 'Unknown' },
      joinDisplay,
      rejoinCode,
      participants: formatted,
      pendingRegistrations,
      pendingCooldownRequests,
      counts,
    });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const admin = await requireAdminApi();
    const sessionId = params.id;
    const body = await request.json();
    const supabase = createSupabaseServiceClient();

    if (body.action === 'approve_registration') {
      const { data, error } = await supabase.rpc('approve_employee_registration', {
        p_employee_id: body.employeeId,
        p_admin_id: admin.id,
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ result: data });
    }

    if (body.action === 'reject_registration') {
      const { data, error } = await supabase.rpc('reject_employee_registration', {
        p_employee_id: body.employeeId,
        p_admin_id: admin.id,
        p_reason: typeof body.reason === 'string' ? body.reason.trim() || null : null,
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ result: data });
    }

    if (body.action === 'approve_all_registrations') {
      const { data: pendingList } = await supabase
        .from('employees')
        .select('id')
        .eq('registered_session_id', sessionId)
        .eq('account_status', 'pending_approval');

      let approvedCount = 0;
      for (const row of pendingList || []) {
        const { error } = await supabase.rpc('approve_employee_registration', {
          p_employee_id: row.id,
          p_admin_id: admin.id,
        });
        if (!error) approvedCount += 1;
      }
      return NextResponse.json({ result: { approved_count: approvedCount } });
    }

    if (body.action === 'approve_cooldown_request') {
      const { data: reqRow } = await supabase
        .from('employee_account_requests')
        .select('id, employee_id, exam_id, status')
        .eq('id', body.requestId)
        .eq('request_type', 'cooldown_reset')
        .maybeSingle();
      if (!reqRow || reqRow.status !== 'pending' || !reqRow.exam_id) {
        return NextResponse.json({ error: 'Cooldown request not found or already processed.' }, { status: 400 });
      }
      const { data: ov, error: ovErr } = await supabase.rpc('grant_override', {
        p_employee_id: reqRow.employee_id,
        p_exam_id: reqRow.exam_id,
        p_override_type: 'cooldown',
        p_reason: 'Approved live from session screen',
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
          review_note: 'Approved live from session screen',
        })
        .eq('id', reqRow.id);
      return NextResponse.json({ result: ov });
    }

    if (body.action === 'reject_cooldown_request') {
      await supabase
        .from('employee_account_requests')
        .update({
          status: 'rejected',
          reviewed_by: admin.id,
          reviewed_at: new Date().toISOString(),
          review_note: typeof body.reason === 'string' ? body.reason.trim() || null : null,
        })
        .eq('id', body.requestId)
        .eq('request_type', 'cooldown_reset');
      return NextResponse.json({ result: { rejected: true } });
    }

    if (body.action === 'approve') {
      const { data, error } = await supabase.rpc('approve_participant', {
        p_session_id: sessionId,
        p_participant_id: body.participantId,
        p_admin_id: admin.id,
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ result: data });
    }

    if (body.action === 'reject') {
      const { data, error } = await supabase.rpc('reject_participant', {
        p_session_id: sessionId,
        p_participant_id: body.participantId,
        p_admin_id: admin.id,
        p_reason: body.reason || '',
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ result: data });
    }

    if (body.action === 'approve_all') {
      const { data, error } = await supabase.rpc('approve_all_waiting', {
        p_session_id: sessionId,
        p_admin_id: admin.id,
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ result: data });
    }

    if (body.action === 'add_latecomer') {
      const { data, error } = await supabase.rpc('add_latecomer', {
        p_session_id: sessionId,
        p_employee_id: body.employeeId,
        p_admin_id: admin.id,
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ result: data });
    }

    if (body.action === 'start') {
      const dur = body.durationMinutes ? Number(body.durationMinutes) : null;
      const { data, error } = await supabase.rpc('start_session', {
        p_session_id: sessionId,
        p_duration_minutes: dur,
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      await logAuditEvent({
        actorId: admin.id,
        action: 'session.start',
        entityType: 'exam_session',
        entityId: sessionId,
        details: data as any,
      });
      return NextResponse.json({ result: data });
    }

    if (body.action === 'close') {
      const { data, error } = await supabase.rpc('close_session', {
        p_session_id: sessionId,
        p_admin_id: admin.id,
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ result: data });
    }

    if (body.action === 'cancel') {
      const { data, error } = await supabase.rpc('cancel_session', {
        p_session_id: sessionId,
        p_admin_id: admin.id,
        p_reason: body.reason || '',
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ result: data });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
