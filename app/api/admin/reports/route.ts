import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { maskMobile } from '@/lib/validation';

export async function GET(request: NextRequest) {
  try {
    const admin = await requireAdminApi();
    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type') || 'attempts';
    const dateFrom = searchParams.get('dateFrom') || searchParams.get('from') || '';
    const dateTo = searchParams.get('dateTo') || searchParams.get('to') || '';
    const departmentId = searchParams.get('departmentId') || 'all';
    const examId = searchParams.get('examId') || 'all';

    const supabase = createSupabaseServiceClient();
    let resQuery = supabase
      .from('exam_results')
      .select(
        'id, attempt_id, employee_id, exam_id, session_id, score_percentage, is_passed, original_score_percentage, original_is_passed, is_corrected, computed_at, employees(employee_code, full_name, mobile_number, department_id, departments(name)), exams(name), exam_sessions(name), exam_attempts(score_correct, score_wrong, score_unanswered)',
      )
      .order('computed_at', { ascending: false })
      .limit(1000);

    if (examId !== 'all') resQuery = resQuery.eq('exam_id', examId);
    if (dateFrom) resQuery = resQuery.gte('computed_at', `${dateFrom}T00:00:00Z`);
    if (dateTo) resQuery = resQuery.lte('computed_at', `${dateTo}T23:59:59Z`);

    const [{ data: rawResults, error }, { data: employees }, { data: sessions }] = await Promise.all([
      resQuery,
      supabase.from('employees').select('id, department_id, is_active, departments(name)').eq('is_active', true),
      supabase.from('exam_sessions').select('id, exam_id, status'),
    ]);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const isSuper = admin.role === 'super_admin';
    const filtered = (rawResults || []).filter((r: any) =>
      departmentId === 'all' ? true : r.employees?.department_id === departmentId,
    );

    const perAttempt = filtered.map((r: any) => ({
      id: r.id,
      attempt_id: r.attempt_id,
      employee_id: r.employee_id,
      employee_code: r.employees?.employee_code || null,
      employee_name: r.employees?.full_name || 'Unknown',
      mobile_number: isSuper ? r.employees?.mobile_number : maskMobile(r.employees?.mobile_number || ''),
      department_id: r.employees?.department_id,
      department_name: r.employees?.departments?.name || 'Unknown',
      exam_id: r.exam_id,
      exam_name: r.exams?.name || 'Unknown',
      session_name: r.exam_sessions?.name || 'Session',
      score_correct: r.exam_attempts?.score_correct ?? 0,
      score_wrong: r.exam_attempts?.score_wrong ?? 0,
      score_unanswered: r.exam_attempts?.score_unanswered ?? 0,
      score_percentage: Number(r.score_percentage),
      original_score_percentage: Number(r.original_score_percentage),
      is_passed: r.is_passed,
      is_corrected: r.is_corrected,
      computed_at: r.computed_at,
    }));

    // Department-wise summary
    const deptTotals = new Map<string, { name: string; totalEmp: number; appeared: Set<string>; passed: Set<string>; failed: number }>();
    for (const e of employees || []) {
      if (departmentId !== 'all' && e.department_id !== departmentId) continue;
      const d = deptTotals.get(e.department_id) || { name: (e as any).departments?.name || 'Unknown', totalEmp: 0, appeared: new Set(), passed: new Set(), failed: 0 };
      d.totalEmp += 1;
      deptTotals.set(e.department_id, d);
    }
    for (const a of perAttempt) {
      const d = deptTotals.get(a.department_id) || { name: a.department_name, totalEmp: 0, appeared: new Set(), passed: new Set(), failed: 0 };
      d.appeared.add(a.employee_id);
      if (a.is_passed) d.passed.add(a.employee_id);
      else d.failed += 1;
      deptTotals.set(a.department_id, d);
    }
    const departmentWise = Array.from(deptTotals.values()).map((d) => {
      const pct = d.appeared.size > 0 ? Math.round((d.passed.size / d.appeared.size) * 10000) / 100 : 0;
      return {
        department_name: d.name,
        appeared: d.appeared.size,
        passed: d.passed.size,
        failed: d.failed,
        pending: Math.max(0, d.totalEmp - d.passed.size),
        pass_pct: pct,
        pass_percentage: pct,
      };
    });

    // Exam-wise summary
    const examSessionsCount = new Map<string, number>();
    for (const s of sessions || []) {
      if (s.status !== 'cancelled') examSessionsCount.set(s.exam_id, (examSessionsCount.get(s.exam_id) || 0) + 1);
    }
    const examMap = new Map<string, { exam_name: string; sessions: number; participants: number; sum: number; best: number }>();
    for (const a of perAttempt) {
      const cur = examMap.get(a.exam_id) || { exam_name: a.exam_name, sessions: examSessionsCount.get(a.exam_id) || 0, participants: 0, sum: 0, best: 0 };
      cur.participants += 1;
      cur.sum += a.score_percentage;
      if (a.score_percentage > cur.best) cur.best = a.score_percentage;
      examMap.set(a.exam_id, cur);
    }
    const examWise = Array.from(examMap.values()).map((e) => ({
      exam_name: e.exam_name,
      sessions: e.sessions,
      participants: e.participants,
      average_score: e.participants > 0 ? Math.round((e.sum / e.participants) * 100) / 100 : 0,
      best_score: e.best,
    }));

    // Employee-wise summary
    const empMap = new Map<
      string,
      {
        employee_id: string;
        employee_code: string | null;
        employee_name: string;
        mobile_number: string;
        department_name: string;
        attempts: number;
        highest: number;
        highest_score: number;
        latest: number;
        latest_score: number;
        latest_at: string;
      }
    >();
    for (const a of perAttempt) {
      const cur = empMap.get(a.employee_id);
      if (!cur) {
        empMap.set(a.employee_id, {
          employee_id: a.employee_id,
          employee_code: a.employee_code,
          employee_name: a.employee_name,
          mobile_number: a.mobile_number,
          department_name: a.department_name,
          attempts: 1,
          highest: a.score_percentage,
          highest_score: a.score_percentage,
          latest: a.score_percentage,
          latest_score: a.score_percentage,
          latest_at: a.computed_at,
        });
      } else {
        cur.attempts += 1;
        if (a.score_percentage > cur.highest) {
          cur.highest = a.score_percentage;
          cur.highest_score = a.score_percentage;
        }
      }
    }

    const employeeWise = Array.from(empMap.values());
    const rows =
      type === 'department'
        ? departmentWise
        : type === 'exam'
          ? examWise
          : type === 'employee'
            ? employeeWise
            : perAttempt;

    return NextResponse.json({
      rows,
      perAttempt,
      departmentWise,
      examWise,
      employeeWise,
    });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
