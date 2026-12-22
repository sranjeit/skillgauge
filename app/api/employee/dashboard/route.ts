import { NextResponse } from 'next/server';
import { getEmployeeFromCookie } from '@/lib/security';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const emp = await getEmployeeFromCookie();
    if (!emp) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const supabase = createSupabaseServiceClient();
    const [
      { data: exams },
      { data: examDepts },
      { data: clearances },
      { data: cooldowns },
      { data: results },
      { data: activeParts },
    ] = await Promise.all([
      supabase.from('exams').select('id, name, passing_percentage, all_departments, is_active').eq('is_active', true).order('name'),
      supabase.from('exam_departments').select('exam_id, department_id').eq('department_id', emp.department_id),
      supabase.from('exam_clearances').select('exam_id, cleared_at').eq('employee_id', emp.id),
      supabase.from('exam_cooldowns').select('exam_id, cooldown_ends_at').eq('employee_id', emp.id).gt('cooldown_ends_at', new Date().toISOString()),
      supabase
        .from('exam_results')
        .select('id, attempt_id, exam_id, score_percentage, is_passed, computed_at, is_corrected, exams(name)')
        .eq('employee_id', emp.id)
        .order('computed_at', { ascending: false }),
      supabase
        .from('session_participants')
        .select('session_id, status, exam_sessions(id, name, status, ends_at, exams(name))')
        .eq('employee_id', emp.id)
        .in('status', ['waiting', 'approved', 'in_progress'])
        .order('updated_at', { ascending: false })
        .limit(5),
    ]);

    const activeRow =
      ((activeParts || []).find((p: any) => p.exam_sessions?.status === 'in_progress') ||
        (activeParts || []).find((p: any) => p.exam_sessions?.status === 'ready')) as any;

    const activeExam = activeRow
      ? {
          session_id: activeRow.session_id,
          session_name: activeRow.exam_sessions?.name || 'Session',
          exam_name: activeRow.exam_sessions?.exams?.name || 'Exam',
          session_status: activeRow.exam_sessions?.status,
          participant_status: activeRow.status,
          ends_at: activeRow.exam_sessions?.ends_at || null,
        }
      : null;

    const deptExamIds = new Set((examDepts || []).map((ed) => ed.exam_id));
    const clearedSet = new Set((clearances || []).map((c) => c.exam_id));
    const cooldownMap = new Map<string, string>();
    for (const cd of cooldowns || []) {
      const prev = cooldownMap.get(cd.exam_id);
      if (!prev || cd.cooldown_ends_at > prev) cooldownMap.set(cd.exam_id, cd.cooldown_ends_at);
    }

    const pendingExams = (exams || [])
      .filter((ex) => (ex.all_departments || deptExamIds.has(ex.id)) && !clearedSet.has(ex.id))
      .map((ex) => ({
        exam_id: ex.id,
        exam_name: ex.name,
        passing_percentage: ex.passing_percentage,
        cooldown_ends_at: cooldownMap.get(ex.id) || null,
      }));

    const bestByExam = new Map<string, { exam_id: string; exam_name: string; best_score: number; cleared: boolean }>();
    const pastAttempts = (results || []).map((r: any) => {
      const name = r.exams?.name || 'Exam';
      const score = Number(r.score_percentage);
      const cur = bestByExam.get(r.exam_id);
      if (!cur || score > cur.best_score) {
        bestByExam.set(r.exam_id, { exam_id: r.exam_id, exam_name: name, best_score: score, cleared: clearedSet.has(r.exam_id) });
      }
      return {
        id: r.id,
        attempt_id: r.attempt_id,
        exam_id: r.exam_id,
        exam_name: name,
        score_percentage: score,
        is_passed: r.is_passed,
        computed_at: r.computed_at,
        is_corrected: r.is_corrected,
      };
    });

    return NextResponse.json({
      employee: {
        employee_code: emp.employee_code,
        full_name: emp.full_name,
        department_name: emp.department_name,
        account_status: emp.account_status,
      },
      activeExam,
      examsTakenCount: bestByExam.size, // Distinct exams attempted
      pendingExams,
      bestPerExam: Array.from(bestByExam.values()),
      pastAttempts,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
