import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';

export async function GET(_request: NextRequest, { params }: { params: { id: string } }) {
  try {
    await requireAdminApi();
    const examId = params.id;
    const supabase = createSupabaseServiceClient();

    const [
      { data: exam, error: examErr },
      { data: examDepts },
      { data: sessions },
      { count: clearanceCount },
      { count: activeCooldownCount },
      { data: recentResults },
    ] = await Promise.all([
      supabase
        .from('exams')
        .select('id, name, description, passing_percentage, cooldown_days, questions_per_attempt, duration_minutes, allow_skip, all_departments, is_active, created_at')
        .eq('id', examId)
        .maybeSingle(),
      supabase.from('exam_departments').select('department_id').eq('exam_id', examId),
      supabase
        .from('exam_sessions')
        .select('id, status, duration_minutes, total_questions, started_at, ended_at, created_at')
        .eq('exam_id', examId)
        .order('created_at', { ascending: false })
        .limit(50),
      supabase.from('exam_clearances').select('*', { count: 'exact', head: true }).eq('exam_id', examId),
      supabase
        .from('exam_cooldowns')
        .select('*', { count: 'exact', head: true })
        .eq('exam_id', examId)
        .gt('cooldown_ends_at', new Date().toISOString()),
      supabase
        .from('exam_results')
        .select('id, score_percentage, is_passed, computed_at, employees(full_name)')
        .eq('exam_id', examId)
        .order('computed_at', { ascending: false })
        .limit(20),
    ]);

    if (examErr) return NextResponse.json({ error: examErr.message }, { status: 500 });
    if (!exam) return NextResponse.json({ error: 'Exam not found' }, { status: 404 });

    return NextResponse.json({
      exam: {
        ...exam,
        department_ids: (examDepts || []).map((d) => d.department_id),
      },
      sessions: sessions || [],
      history: {
        clearanceCount: clearanceCount || 0,
        activeCooldownCount: activeCooldownCount || 0,
        recentResults: (recentResults || []).map((r: any) => ({
          id: r.id,
          employee_name: r.employees?.full_name || 'Employee',
          score_percentage: Number(r.score_percentage),
          is_passed: r.is_passed,
          computed_at: r.computed_at,
        })),
      },
    });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
