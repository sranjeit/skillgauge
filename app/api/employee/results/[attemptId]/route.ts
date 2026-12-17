import { NextResponse } from 'next/server';
import { getEmployeeFromCookie } from '@/lib/security';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';

export async function GET(_req: Request, { params }: { params: { attemptId: string } }) {
  try {
    const emp = await getEmployeeFromCookie();
    if (!emp) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const supabase = createSupabaseServiceClient();
    const { data: attempt } = await supabase
      .from('exam_attempts')
      .select('id, employee_id, exam_id, status, score_correct, score_wrong, score_unanswered, score_percentage, is_passed, submitted_at, exam_sessions(passing_percentage, exams(name))')
      .eq('id', params.attemptId)
      .maybeSingle();

    if (!attempt || attempt.employee_id !== emp.id) {
      return NextResponse.json({ error: 'Result not found' }, { status: 404 });
    }

    const [{ data: prior }, { data: cooldown }, { data: clearance }] = await Promise.all([
      supabase
        .from('exam_results')
        .select('score_percentage')
        .eq('employee_id', emp.id)
        .eq('exam_id', attempt.exam_id)
        .neq('attempt_id', attempt.id)
        .order('score_percentage', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase.from('exam_cooldowns').select('cooldown_ends_at').eq('source_attempt_id', attempt.id).maybeSingle(),
      supabase.from('exam_clearances').select('cleared_at').eq('employee_id', emp.id).eq('exam_id', attempt.exam_id).maybeSingle(),
    ]);

    const sess = (attempt as any).exam_sessions;
    return NextResponse.json({
      examName: sess?.exams?.name || 'Exam',
      submittedAt: attempt.submitted_at,
      scorePercentage: Number(attempt.score_percentage ?? 0),
      scoreCorrect: attempt.score_correct,
      scoreWrong: attempt.score_wrong,
      scoreUnanswered: attempt.score_unanswered,
      isPassed: Boolean(attempt.is_passed),
      passingPercentage: Number(sess?.passing_percentage ?? 80),
      previousBest: prior ? Number(prior.score_percentage) : null,
      cooldownEndsAt: cooldown?.cooldown_ends_at || null,
      isCleared: Boolean(clearance),
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
