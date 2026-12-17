import { NextResponse } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';

export async function GET() {
  try {
    await requireAdminApi();
    const supabase = createSupabaseServiceClient();

    const [
      { count: employeeCount },
      { count: departmentCount },
      { count: examCount },
      { count: questionCount },
      { data: sessions },
      { data: results },
      { data: departments },
      { data: exams },
    ] = await Promise.all([
      supabase.from('employees').select('*', { count: 'exact', head: true }).eq('is_active', true),
      supabase.from('departments').select('*', { count: 'exact', head: true }).eq('is_active', true),
      supabase.from('exams').select('*', { count: 'exact', head: true }).eq('is_active', true),
      supabase.from('questions').select('*', { count: 'exact', head: true }).eq('is_active', true),
      supabase.from('exam_sessions').select('id, created_at, status'),
      supabase
        .from('exam_results')
        .select('id, employee_id, exam_id, is_passed, computed_at, employees(department_id)'),
      supabase.from('departments').select('id, name'),
      supabase.from('exams').select('id, name'),
    ]);

    const allResults = results || [];
    const appeared = allResults.length;
    const passed = allResults.filter((r: any) => r.is_passed).length;
    const failed = appeared - passed;
    const passPct = appeared > 0 ? Math.round((passed / appeared) * 100) : 0;

    const deptNames = new Map((departments || []).map((d: any) => [d.id, d.name]));
    const examNames = new Map((exams || []).map((e: any) => [e.id, e.name]));

    const deptStats = new Map<string, { name: string; total: number; passed: number }>();
    const examStats = new Map<string, { name: string; total: number; passed: number }>();
    const monthlyPart = new Map<string, number>();

    for (const r of allResults as any[]) {
      const deptId = r.employees?.department_id;
      if (deptId) {
        const cur = deptStats.get(deptId) || { name: deptNames.get(deptId) || 'Other', total: 0, passed: 0 };
        cur.total += 1;
        if (r.is_passed) cur.passed += 1;
        deptStats.set(deptId, cur);
      }
      if (r.exam_id) {
        const cur = examStats.get(r.exam_id) || { name: examNames.get(r.exam_id) || 'Exam', total: 0, passed: 0 };
        cur.total += 1;
        if (r.is_passed) cur.passed += 1;
        examStats.set(r.exam_id, cur);
      }
      if (r.computed_at) {
        const m = new Date(r.computed_at).toLocaleDateString('en-GB', {
          timeZone: 'Asia/Kolkata',
          month: 'short',
          year: '2-digit',
        });
        monthlyPart.set(m, (monthlyPart.get(m) || 0) + 1);
      }
    }

    const monthlySess = new Map<string, number>();
    for (const s of sessions || []) {
      const m = new Date(s.created_at).toLocaleDateString('en-GB', {
        timeZone: 'Asia/Kolkata',
        month: 'short',
        year: '2-digit',
      });
      monthlySess.set(m, (monthlySess.get(m) || 0) + 1);
    }

    return NextResponse.json({
      metrics: {
        employees: employeeCount || 0,
        departments: departmentCount || 0,
        exams: examCount || 0,
        questions: questionCount || 0,
        sessions: (sessions || []).length,
        appeared,
        passed,
        failed,
        passPct,
      },
      charts: {
        departmentPass: Array.from(deptStats.values())
          .map((d) => ({ name: d.name, passPct: Math.round((d.passed / d.total) * 100), total: d.total }))
          .slice(0, 8),
        examPass: Array.from(examStats.values())
          .map((e) => ({ name: e.name, passPct: Math.round((e.passed / e.total) * 100), total: e.total }))
          .slice(0, 8),
        monthlySessions: Array.from(monthlySess.entries())
          .map(([month, count]) => ({ month, count }))
          .slice(-6),
        participationTrend: Array.from(monthlyPart.entries())
          .map(([month, participants]) => ({ month, participants }))
          .slice(-6),
      },
    });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
