import { NextResponse, type NextRequest } from 'next/server';
import * as XLSX from 'xlsx';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { maskMobile } from '@/lib/validation';
import { logAuditEvent } from '@/lib/audit';
import { getScoreRating } from '@/lib/exam';

export async function GET(request: NextRequest) {
  try {
    const admin = await requireAdminApi();
    const { searchParams } = new URL(request.url);
    const dateFrom = searchParams.get('dateFrom') || searchParams.get('from') || '';
    const dateTo = searchParams.get('dateTo') || searchParams.get('to') || '';
    const departmentId = searchParams.get('departmentId') || 'all';
    const examId = searchParams.get('examId') || 'all';

    const supabase = createSupabaseServiceClient();
    let q = supabase
      .from('exam_results')
      .select('score_percentage, is_passed, is_corrected, computed_at, employees(employee_code, full_name, mobile_number, department_id, departments(name)), exams(name), exam_sessions(name)')
      .order('computed_at', { ascending: false })
      .limit(5000);

    if (examId !== 'all') q = q.eq('exam_id', examId);
    if (dateFrom) q = q.gte('computed_at', `${dateFrom}T00:00:00Z`);
    if (dateTo) q = q.lte('computed_at', `${dateTo}T23:59:59Z`);

    const { data, error } = await q;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const isSuper = admin.role === 'super_admin';
    const filtered = (data || []).filter((r: any) =>
      departmentId === 'all' ? true : r.employees?.department_id === departmentId,
    );

    const rows = [
      ['Date', 'Exam', 'Session', 'Employee ID', 'Employee Name', 'Mobile', 'Department', 'Score %', 'Rating', 'Corrected'],
      ...filtered.map((r: any) => [
        new Date(r.computed_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
        r.exams?.name || '',
        r.exam_sessions?.name || '',
        r.employees?.employee_code || '',
        r.employees?.full_name || '',
        isSuper ? r.employees?.mobile_number : maskMobile(r.employees?.mobile_number || ''),
        r.employees?.departments?.name || '',
        Number(r.score_percentage),
        getScoreRating(Number(r.score_percentage)).label,
        r.is_corrected ? 'Yes' : 'No',
      ]),
    ];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'Results');
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    await logAuditEvent({
      actorId: admin.id,
      action: 'report.export',
      entityType: 'exam_results',
      details: { count: filtered.length, unmasked: isSuper, filters: { dateFrom, dateTo, departmentId, examId } },
    });

    return new Response(buffer, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="skillgauge_results_${Date.now()}.xlsx"`,
      },
    });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
