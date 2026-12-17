import { NextResponse } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { logAuditEvent } from '@/lib/audit';
import * as XLSX from 'xlsx';

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const admin = await requireAdminApi();
    const examId = params.id;
    const supabase = createSupabaseServiceClient();

    const [{ data: exam }, { data: questions, error }] = await Promise.all([
      supabase.from('exams').select('name').eq('id', examId).maybeSingle(),
      supabase
        .from('questions')
        .select('question_text, option_a, option_b, option_c, option_d, correct_option, is_active')
        .eq('exam_id', examId)
        .order('created_at', { ascending: true }),
    ]);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const sheetRows = [
      ['Question', 'Option A', 'Option B', 'Option C', 'Option D', 'Correct Answer', 'Status'],
      ...(questions || []).map((q) => [
        q.question_text,
        q.option_a,
        q.option_b,
        q.option_c,
        q.option_d,
        q.correct_option,
        q.is_active ? 'Active' : 'Inactive',
      ]),
    ];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(sheetRows);
    ws['!cols'] = [{ wch: 48 }, { wch: 22 }, { wch: 22 }, { wch: 22 }, { wch: 22 }, { wch: 15 }, { wch: 10 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Questions');
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    await logAuditEvent({
      actorId: admin.id,
      action: 'question.export',
      entityType: 'exam',
      entityId: examId,
      details: { count: (questions || []).length },
    });

    const slug = (exam?.name || 'questions').toLowerCase().replace(/[^a-z0-9]+/g, '_');
    return new Response(buffer, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${slug}_questions.xlsx"`,
      },
    });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
