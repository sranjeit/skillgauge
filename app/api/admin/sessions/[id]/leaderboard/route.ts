import { NextResponse } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { isParticipantDisconnected } from '@/lib/exam';

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    await requireAdminApi();
    const sessionId = params.id;
    const supabase = createSupabaseServiceClient();

    await supabase.rpc('auto_submit_expired_attempts', { p_session_id: sessionId });

    const { data: leaderboard, error } = await supabase.rpc('get_session_live_leaderboard', {
      p_session_id: sessionId,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!leaderboard) return NextResponse.json({ error: 'Session not found' }, { status: 404 });

    if ((leaderboard as any).status === 'completed') {
      const [{ data: summary, error: sumErr }, { data: results }, { data: sessRow }] = await Promise.all([
        supabase.rpc('get_session_after_exam_summary', { p_session_id: sessionId }),
        supabase
          .from('exam_results')
          .select('score_percentage, is_passed')
          .eq('session_id', sessionId),
        supabase
          .from('exam_sessions')
          .select('passing_percentage')
          .eq('id', sessionId)
          .maybeSingle(),
      ]);
      if (sumErr) return NextResponse.json({ error: sumErr.message }, { status: 500 });

      const rows = results || [];
      const total = rows.length;
      const passedCount = rows.filter((r) => r.is_passed).length;
      const failedCount = Math.max(0, total - passedCount);
      const passRatePct = total > 0 ? Math.round((passedCount / total) * 1000) / 10 : 0;

      const buckets = [
        { label: '<40%', count: 0 },
        { label: '40–59%', count: 0 },
        { label: '60–79%', count: 0 },
        { label: '80–100%', count: 0 },
      ];
      for (const r of rows) {
        const sc = Number(r.score_percentage || 0);
        if (sc < 40) buckets[0].count += 1;
        else if (sc < 60) buckets[1].count += 1;
        else if (sc < 80) buckets[2].count += 1;
        else buckets[3].count += 1;
      }

      const topScore = Number((summary as any)?.top_scorers?.[0]?.score_percentage ?? -1);
      const allTime = Number((summary as any)?.all_time_best?.score_percentage ?? -1);
      const isNewRecord = topScore > 0 && allTime > 0 && topScore >= allTime;

      return NextResponse.json({
        mode: 'summary',
        summary: {
          ...(summary as any),
          passing_percentage: sessRow?.passing_percentage ?? null,
          passed_count: passedCount,
          failed_count: failedCount,
          pass_rate_pct: passRatePct,
          distribution: buckets,
          is_new_record: isNewRecord,
        },
      });
    }

    // Live mode: enrich with average question completion %, submitted count, and disconnected count
    const [{ data: attempts }, { data: activeParts }] = await Promise.all([
      supabase
        .from('exam_attempts')
        .select('answered_count, status')
        .eq('session_id', sessionId),
      supabase
        .from('session_participants')
        .select('status, last_seen_at')
        .eq('session_id', sessionId)
        .in('status', ['approved', 'in_progress']),
    ]);

    const nowMs = Date.now();
    const disconnectedCount = (activeParts || []).filter((p) =>
      isParticipantDisconnected(p.status, p.last_seen_at, nowMs),
    ).length;

    const lb = leaderboard as any;
    const approvedCount = Number(lb.approved_count || 0);
    const totalQuestions = Math.max(1, Number(lb.questions_per_attempt || 1));
    const totalAnswered = (attempts || []).reduce((sum, a) => sum + Number(a.answered_count || 0), 0);
    const denom = approvedCount * totalQuestions;
    const avgCompletionPct =
      denom > 0 ? Math.min(100, Math.round((totalAnswered / denom) * 1000) / 10) : 0;
    const submittedCount = (attempts || []).filter((a) =>
      ['submitted', 'auto_submitted'].includes(a.status),
    ).length;

    return NextResponse.json({
      mode: 'live',
      leaderboard: {
        ...lb,
        avg_completion_pct: avgCompletionPct,
        submitted_count: submittedCount,
        disconnected_count: disconnectedCount,
      },
    });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
