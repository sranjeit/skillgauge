import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { ExamSchema, ExamUpdateSchema } from '@/lib/validation';
import { logAuditEvent } from '@/lib/audit';

export async function GET() {
  try {
    await requireAdminApi();
    const supabase = createSupabaseServiceClient();

    const [{ data: exams, error }, { data: questions }, { data: examDepts }, { data: setting }] =
      await Promise.all([
        supabase
          .from('exams')
          .select('id, name, description, passing_percentage, cooldown_days, questions_per_attempt, duration_minutes, allow_skip, all_departments, is_active, created_at, updated_at')
          .order('name', { ascending: true }),
        supabase.from('questions').select('exam_id, is_active'),
        supabase.from('exam_departments').select('exam_id, department_id'),
        supabase.from('app_settings').select('value').eq('key', 'default_cooldown_days').maybeSingle(),
      ]);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const qCounts: Record<string, { active: number; total: number }> = {};
    for (const q of questions || []) {
      if (!qCounts[q.exam_id]) qCounts[q.exam_id] = { active: 0, total: 0 };
      qCounts[q.exam_id].total += 1;
      if (q.is_active) qCounts[q.exam_id].active += 1;
    }

    const deptMap: Record<string, string[]> = {};
    for (const ed of examDepts || []) {
      if (!deptMap[ed.exam_id]) deptMap[ed.exam_id] = [];
      deptMap[ed.exam_id].push(ed.department_id);
    }

    const defaultCooldownDays = Number(setting?.value ?? 7);
    const result = (exams || []).map((ex) => ({
      ...ex,
      active_question_count: qCounts[ex.id]?.active || 0,
      total_question_count: qCounts[ex.id]?.total || 0,
      department_ids: deptMap[ex.id] || [],
    }));

    return NextResponse.json({ exams: result, defaultCooldownDays });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdminApi();
    const body = await request.json();
    const parsed = ExamSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }

    const d = parsed.data;
    if (!d.all_departments && (!d.department_ids || d.department_ids.length === 0)) {
      return NextResponse.json({ error: 'Select at least one department or enable All Departments' }, { status: 400 });
    }

    const supabase = createSupabaseServiceClient();
    const { data: existing } = await supabase.from('exams').select('id').ilike('name', d.name).maybeSingle();
    if (existing) {
      return NextResponse.json({ error: 'An exam with this name already exists' }, { status: 400 });
    }

    const { data: exam, error } = await supabase
      .from('exams')
      .insert({
        name: d.name,
        description: d.description || null,
        passing_percentage: d.passing_percentage,
        cooldown_days: d.cooldown_days ?? null,
        questions_per_attempt: d.questions_per_attempt,
        duration_minutes: d.duration_minutes,
        allow_skip: d.allow_skip,
        all_departments: d.all_departments,
        is_active: d.is_active,
        created_by: admin.id,
      })
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    if (!d.all_departments && d.department_ids.length > 0) {
      const { error: edErr } = await supabase
        .from('exam_departments')
        .insert(d.department_ids.map((department_id) => ({ exam_id: exam.id, department_id })));
      if (edErr) return NextResponse.json({ error: edErr.message }, { status: 500 });
    }

    await logAuditEvent({
      actorId: admin.id,
      action: 'exam.create',
      entityType: 'exam',
      entityId: exam.id,
      details: { name: exam.name, passing_percentage: exam.passing_percentage, questions_per_attempt: exam.questions_per_attempt, all_departments: exam.all_departments },
    });

    return NextResponse.json({ exam: { ...exam, department_ids: d.all_departments ? [] : d.department_ids } });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const admin = await requireAdminApi();
    const body = await request.json();
    const parsed = ExamUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }

    const { id, department_ids, ...updates } = parsed.data;
    const supabase = createSupabaseServiceClient();

    if (updates.name) {
      const { data: dup } = await supabase.from('exams').select('id').ilike('name', updates.name).neq('id', id).maybeSingle();
      if (dup) return NextResponse.json({ error: 'Another exam with this name already exists' }, { status: 400 });
    }

    if (updates.all_departments === false && (!department_ids || department_ids.length === 0)) {
      return NextResponse.json({ error: 'Select at least one department or enable All Departments' }, { status: 400 });
    }

    const payload: Record<string, any> = {};
    if (updates.name !== undefined) payload.name = updates.name;
    if (updates.description !== undefined) payload.description = updates.description || null;
    if (updates.passing_percentage !== undefined) payload.passing_percentage = updates.passing_percentage;
    if (updates.cooldown_days !== undefined) payload.cooldown_days = updates.cooldown_days;
    if (updates.questions_per_attempt !== undefined) payload.questions_per_attempt = updates.questions_per_attempt;
    if (updates.duration_minutes !== undefined) payload.duration_minutes = updates.duration_minutes;
    if (updates.allow_skip !== undefined) payload.allow_skip = updates.allow_skip;
    if (updates.all_departments !== undefined) payload.all_departments = updates.all_departments;
    if (updates.is_active !== undefined) payload.is_active = updates.is_active;

    const { data: updated, error } = await supabase.from('exams').update(payload).eq('id', id).select().single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    if (updates.all_departments === true) {
      await supabase.from('exam_departments').delete().eq('exam_id', id);
    } else if (department_ids !== undefined) {
      await supabase.from('exam_departments').delete().eq('exam_id', id);
      if (department_ids.length > 0) {
        const { error: edErr } = await supabase
          .from('exam_departments')
          .insert(department_ids.map((department_id) => ({ exam_id: id, department_id })));
        if (edErr) return NextResponse.json({ error: edErr.message }, { status: 500 });
      }
    }

    const action =
      updates.is_active === false && Object.keys(payload).length === 1
        ? 'exam.deactivate'
        : updates.is_active === true && Object.keys(payload).length === 1
        ? 'exam.activate'
        : 'exam.settings_update';

    await logAuditEvent({
      actorId: admin.id,
      action,
      entityType: 'exam',
      entityId: id,
      details: { ...payload, ...(department_ids !== undefined ? { department_ids } : {}) },
    });

    return NextResponse.json({ exam: updated });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
