import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { SessionCreateSchema } from '@/lib/validation';
import { generateQrToken, generateSessionCode, hmacSha256 } from '@/lib/security';
import { logAuditEvent } from '@/lib/audit';
import { formatOrdinalShortDateIST } from '@/lib/format';

export async function GET() {
  try {
    await requireAdminApi();
    const supabase = createSupabaseServiceClient();
    await supabase.rpc('purge_expired_session_join_secrets');

    const [{ data: sessions, error }, { data: parts }] = await Promise.all([
      supabase
        .from('exam_sessions')
        .select('id, exam_id, name, questions_per_attempt, duration_minutes, passing_percentage, allow_skip, cooldown_days, status, join_expires_at, started_at, ends_at, completed_at, cancelled_at, cancel_reason, created_at, exams(name)')
        .order('created_at', { ascending: false })
        .limit(100),
      supabase.from('session_participants').select('session_id, status'),
    ]);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const counts: Record<string, { waiting: number; approved: number; active: number }> = {};
    for (const p of parts || []) {
      if (!counts[p.session_id]) counts[p.session_id] = { waiting: 0, approved: 0, active: 0 };
      if (p.status === 'waiting') counts[p.session_id].waiting += 1;
      else if (p.status === 'approved') counts[p.session_id].approved += 1;
      else if (['in_progress', 'completed', 'auto_submitted'].includes(p.status)) counts[p.session_id].active += 1;
    }

    return NextResponse.json({
      sessions: (sessions || []).map((s: any) => ({
        ...s,
        exam_name: s.exams?.name || 'Unknown',
        counts: counts[s.id] || { waiting: 0, approved: 0, active: 0 },
      })),
    });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdminApi();
    const parsed = SessionCreateSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });

    const supabase = createSupabaseServiceClient();
    await supabase.rpc('purge_expired_session_join_secrets');

    const { data: exam, error: exErr } = await supabase
      .from('exams')
      .select('id, name, passing_percentage, cooldown_days, questions_per_attempt, duration_minutes, allow_skip, is_active')
      .eq('id', parsed.data.exam_id)
      .maybeSingle();

    if (exErr) return NextResponse.json({ error: exErr.message }, { status: 500 });
    if (!exam || !exam.is_active) return NextResponse.json({ error: 'Exam not found or inactive' }, { status: 400 });

    const { count: activeQCount } = await supabase
      .from('questions')
      .select('id', { count: 'exact', head: true })
      .eq('exam_id', exam.id)
      .eq('is_active', true);

    const effectiveQuestions = parsed.data.questions_per_attempt ?? exam.questions_per_attempt;

    if ((activeQCount || 0) < effectiveQuestions) {
      return NextResponse.json(
        { error: `Exam needs at least ${effectiveQuestions} active questions (currently ${activeQCount || 0})` },
        { status: 400 },
      );
    }

    const { data: defaultSetting } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', 'default_cooldown_days')
      .maybeSingle();

    const effectiveCooldown = exam.cooldown_days ?? Number(defaultSetting?.value ?? 7);
    const qrToken = generateQrToken();
    const sessionCode = generateSessionCode(6);
    const expiresAt = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
    const sessionName = parsed.data.name || `${exam.name} — ${formatOrdinalShortDateIST()}`;

    const { data: session, error } = await supabase
      .from('exam_sessions')
      .insert({
        exam_id: exam.id,
        name: sessionName,
        questions_per_attempt: effectiveQuestions,
        duration_minutes: parsed.data.duration_minutes ?? exam.duration_minutes,
        passing_percentage: exam.passing_percentage,
        allow_skip: exam.allow_skip,
        cooldown_days: effectiveCooldown,
        status: 'ready',
        qr_token_hash: hmacSha256(qrToken),
        session_code_hash: hmacSha256(sessionCode),
        join_expires_at: expiresAt,
        created_by: admin.id,
      })
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const { error: secErr } = await supabase.from('session_join_secrets').insert({
      session_id: session.id,
      qr_token: qrToken,
      session_code: sessionCode,
      expires_at: expiresAt,
    });
    if (secErr) return NextResponse.json({ error: secErr.message }, { status: 500 });

    await logAuditEvent({
      actorId: admin.id,
      action: 'session.create',
      entityType: 'exam_session',
      entityId: session.id,
      details: { exam_id: exam.id, name: session.name, duration_minutes: session.duration_minutes },
    });

    return NextResponse.json({ session });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
