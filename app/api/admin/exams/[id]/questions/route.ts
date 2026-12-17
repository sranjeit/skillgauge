import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { QuestionSchema, QuestionUpdateSchema, normaliseQuestionDedupeKey } from '@/lib/validation';
import { logAuditEvent } from '@/lib/audit';

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    await requireAdminApi();
    const examId = params.id;
    const { searchParams } = new URL(request.url);
    const search = (searchParams.get('search') || '').trim();
    const status = searchParams.get('status') || 'all';

    const supabase = createSupabaseServiceClient();
    const { data: exam, error: examErr } = await supabase
      .from('exams')
      .select('id, name, questions_per_attempt, is_active')
      .eq('id', examId)
      .maybeSingle();

    if (examErr) return NextResponse.json({ error: examErr.message }, { status: 500 });
    if (!exam) return NextResponse.json({ error: 'Exam not found' }, { status: 404 });

    let query = supabase
      .from('questions')
      .select('id, exam_id, question_text, option_a, option_b, option_c, option_d, correct_option, is_active, created_at, updated_at')
      .eq('exam_id', examId)
      .order('created_at', { ascending: false });

    if (status === 'active') query = query.eq('is_active', true);
    else if (status === 'inactive') query = query.eq('is_active', false);
    if (search) query = query.ilike('question_text', `%${search}%`);

    const { data: questions, error } = await query;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const qIds = (questions || []).map((q) => q.id);
    const usedSet = new Set<string>();
    if (qIds.length > 0) {
      const { data: usedRows } = await supabase
        .from('attempt_questions')
        .select('question_id')
        .in('question_id', qIds);
      for (const r of usedRows || []) usedSet.add(r.question_id);
    }

    return NextResponse.json({
      exam,
      questions: (questions || []).map((q) => ({ ...q, used_in_attempts: usedSet.has(q.id) })),
    });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const admin = await requireAdminApi();
    const examId = params.id;
    const body = await request.json();
    const parsed = QuestionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }

    const d = parsed.data;
    const dedupeKey = normaliseQuestionDedupeKey(d.question_text);
    const supabase = createSupabaseServiceClient();

    const { data: dup } = await supabase
      .from('questions')
      .select('id')
      .eq('exam_id', examId)
      .eq('dedupe_key', dedupeKey)
      .maybeSingle();

    if (dup) {
      return NextResponse.json({ error: 'A duplicate question already exists in this exam bank' }, { status: 400 });
    }

    const { data: question, error } = await supabase
      .from('questions')
      .insert({
        exam_id: examId,
        question_text: d.question_text,
        option_a: d.option_a,
        option_b: d.option_b,
        option_c: d.option_c,
        option_d: d.option_d,
        correct_option: d.correct_option,
        dedupe_key: dedupeKey,
        is_active: d.is_active,
        created_by: admin.id,
      })
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await logAuditEvent({
      actorId: admin.id,
      action: 'question.create',
      entityType: 'question',
      entityId: question.id,
      details: { exam_id: examId },
    });

    return NextResponse.json({ question });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const admin = await requireAdminApi();
    const examId = params.id;
    const body = await request.json();
    const parsed = QuestionUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }

    const { id, ...updates } = parsed.data;
    const supabase = createSupabaseServiceClient();

    const payload: Record<string, any> = {};
    if (updates.question_text !== undefined) {
      const dedupeKey = normaliseQuestionDedupeKey(updates.question_text);
      const { data: dup } = await supabase
        .from('questions')
        .select('id')
        .eq('exam_id', examId)
        .eq('dedupe_key', dedupeKey)
        .neq('id', id)
        .maybeSingle();
      if (dup) {
        return NextResponse.json({ error: 'Another question with the same text already exists in this exam' }, { status: 400 });
      }
      payload.question_text = updates.question_text;
      payload.dedupe_key = dedupeKey;
    }
    if (updates.option_a !== undefined) payload.option_a = updates.option_a;
    if (updates.option_b !== undefined) payload.option_b = updates.option_b;
    if (updates.option_c !== undefined) payload.option_c = updates.option_c;
    if (updates.option_d !== undefined) payload.option_d = updates.option_d;
    if (updates.correct_option !== undefined) payload.correct_option = updates.correct_option;
    if (updates.is_active !== undefined) payload.is_active = updates.is_active;

    const { data: updated, error } = await supabase
      .from('questions')
      .update(payload)
      .eq('id', id)
      .eq('exam_id', examId)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const action =
      updates.is_active === false && Object.keys(payload).length === 1
        ? 'question.deactivate'
        : updates.is_active === true && Object.keys(payload).length === 1
        ? 'question.activate'
        : 'question.edit';

    await logAuditEvent({
      actorId: admin.id,
      action,
      entityType: 'question',
      entityId: id,
      details: { exam_id: examId, fields: Object.keys(payload) },
    });

    return NextResponse.json({ question: updated });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const admin = await requireAdminApi();
    const examId = params.id;
    const { searchParams } = new URL(request.url);
    const questionId = searchParams.get('questionId');
    if (!questionId) return NextResponse.json({ error: 'questionId is required' }, { status: 400 });

    const supabase = createSupabaseServiceClient();
    const { data: used } = await supabase
      .from('attempt_questions')
      .select('id')
      .eq('question_id', questionId)
      .limit(1)
      .maybeSingle();

    if (used) {
      return NextResponse.json(
        { error: 'Question was used in past attempts and cannot be deleted. Deactivate it instead.' },
        { status: 409 },
      );
    }

    const { error } = await supabase.from('questions').delete().eq('id', questionId).eq('exam_id', examId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await logAuditEvent({
      actorId: admin.id,
      action: 'question.delete',
      entityType: 'question',
      entityId: questionId,
      details: { exam_id: examId },
    });

    return NextResponse.json({ deleted: true });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
