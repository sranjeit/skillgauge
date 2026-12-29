import { NextResponse } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { getScoreRating } from '@/lib/exam';

export const dynamic = 'force-dynamic';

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
      supabase
        .from('exam_sessions')
        .select('id, name, exam_id, created_at, status')
        .order('created_at', { ascending: false }),
      supabase
        .from('exam_results')
        .select('id, employee_id, exam_id, session_id, score_percentage, is_passed, computed_at, employees(department_id)'),
      supabase.from('departments').select('id, name'),
      supabase.from('exams').select('id, name'),
    ]);

    const allResults = results || [];
    const allSessions = sessions || [];
    const appeared = allResults.length;
    const passed = allResults.filter((r: any) => r.is_passed).length;
    const failed = appeared - passed;
    const passPct = appeared > 0 ? Math.round((passed / appeared) * 100) : 0;

    let scoreSum = 0;
    const uniqueEmployees = new Set<string>();
    const ratingCounts = { outstanding: 0, excellent: 0, good: 0, average: 0 };

    const deptNames = new Map((departments || []).map((d: any) => [d.id, d.name]));
    const examNames = new Map((exams || []).map((e: any) => [e.id, e.name]));

    const deptStats = new Map<string, { name: string; total: number; passed: number; scoreSum: number }>();
    const examStats = new Map<string, { name: string; total: number; passed: number; scoreSum: number }>();
    const sessionStats = new Map<string, { participants: number; scoreSum: number }>();
    const monthlyPart = new Map<string, { label: string; sortKey: string; participants: number }>();

    for (const r of allResults as any[]) {
      const sc = Number(r.score_percentage || 0);
      scoreSum += sc;
      if (r.employee_id) uniqueEmployees.add(r.employee_id);

      const rating = getScoreRating(sc).status;
      ratingCounts[rating] += 1;

      const deptId = r.employees?.department_id;
      if (deptId) {
        const cur = deptStats.get(deptId) || {
          name: deptNames.get(deptId) || 'Other',
          total: 0,
          passed: 0,
          scoreSum: 0,
        };
        cur.total += 1;
        cur.scoreSum += sc;
        if (r.is_passed) cur.passed += 1;
        deptStats.set(deptId, cur);
      }

      if (r.exam_id) {
        const cur = examStats.get(r.exam_id) || {
          name: examNames.get(r.exam_id) || 'Exam',
          total: 0,
          passed: 0,
          scoreSum: 0,
        };
        cur.total += 1;
        cur.scoreSum += sc;
        if (r.is_passed) cur.passed += 1;
        examStats.set(r.exam_id, cur);
      }

      if (r.session_id) {
        const sCur = sessionStats.get(r.session_id) || { participants: 0, scoreSum: 0 };
        sCur.participants += 1;
        sCur.scoreSum += sc;
        sessionStats.set(r.session_id, sCur);
      }

      if (r.computed_at) {
        const dt = new Date(r.computed_at);
        const sortKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
        const label = dt.toLocaleDateString('en-GB', {
          timeZone: 'Asia/Kolkata',
          month: 'short',
          year: '2-digit',
        });
        const prev = monthlyPart.get(sortKey) || { label, sortKey, participants: 0 };
        prev.participants += 1;
        monthlyPart.set(sortKey, prev);
      }
    }

    const avgScore = appeared > 0 ? Math.round((scoreSum / appeared) * 10) / 10 : 0;
    const liveSessions = allSessions.filter((s: any) => s.status === 'ready' || s.status === 'in_progress').length;

    const monthlySess = new Map<string, { label: string; sortKey: string; count: number }>();
    for (const s of allSessions) {
      const dt = new Date(s.created_at);
      const sortKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const label = dt.toLocaleDateString('en-GB', {
        timeZone: 'Asia/Kolkata',
        month: 'short',
        year: '2-digit',
      });
      const prev = monthlySess.get(sortKey) || { label, sortKey, count: 0 };
      prev.count += 1;
      monthlySess.set(sortKey, prev);
    }

    const ratingBreakdown = [
      {
        key: 'outstanding',
        name: 'Outstanding',
        range: '80–100%',
        count: ratingCounts.outstanding,
        pct: appeared > 0 ? Math.round((ratingCounts.outstanding / appeared) * 100) : 0,
      },
      {
        key: 'excellent',
        name: 'Excellent',
        range: '60–79%',
        count: ratingCounts.excellent,
        pct: appeared > 0 ? Math.round((ratingCounts.excellent / appeared) * 100) : 0,
      },
      {
        key: 'good',
        name: 'Good',
        range: '40–59%',
        count: ratingCounts.good,
        pct: appeared > 0 ? Math.round((ratingCounts.good / appeared) * 100) : 0,
      },
      {
        key: 'average',
        name: 'Average',
        range: '<40%',
        count: ratingCounts.average,
        pct: appeared > 0 ? Math.round((ratingCounts.average / appeared) * 100) : 0,
      },
    ];

    const recentSessions = allSessions.slice(0, 5).map((s: any) => {
      const st = sessionStats.get(s.id);
      return {
        id: s.id,
        name: s.name,
        examName: examNames.get(s.exam_id) || 'Exam',
        status: s.status,
        createdAt: s.created_at,
        participants: st?.participants ?? 0,
        avgScore: st && st.participants > 0 ? Math.round((st.scoreSum / st.participants) * 10) / 10 : null,
      };
    });

    return NextResponse.json(
      {
        metrics: {
          employees: employeeCount || 0,
          departments: departmentCount || 0,
          exams: examCount || 0,
          questions: questionCount || 0,
          sessions: allSessions.length,
          liveSessions,
          appeared,
          uniqueEmployeesAppeared: uniqueEmployees.size,
          passed,
          failed,
          passPct,
          avgScore,
        },
        charts: {
          ratingBreakdown,
          departmentPass: Array.from(deptStats.values())
            .map((d) => ({
              name: d.name,
              passPct: Math.round((d.passed / d.total) * 100),
              avgScore: Math.round((d.scoreSum / d.total) * 10) / 10,
              total: d.total,
            }))
            .sort((a, b) => b.avgScore - a.avgScore)
            .slice(0, 8),
          examPass: Array.from(examStats.values())
            .map((e) => ({
              name: e.name,
              passPct: Math.round((e.passed / e.total) * 100),
              avgScore: Math.round((e.scoreSum / e.total) * 10) / 10,
              total: e.total,
            }))
            .sort((a, b) => b.avgScore - a.avgScore)
            .slice(0, 8),
          monthlySessions: Array.from(monthlySess.values())
            .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
            .map((m) => ({ month: m.label, count: m.count }))
            .slice(-6),
          participationTrend: Array.from(monthlyPart.values())
            .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
            .map((m) => ({ month: m.label, participants: m.participants }))
            .slice(-6),
        },
        recentSessions,
      },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } },
    );
  } catch (err: any) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
