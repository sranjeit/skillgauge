import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { DepartmentSchema, DepartmentUpdateSchema } from '@/lib/validation';
import { logAuditEvent } from '@/lib/audit';

// GET: list departments with employee counts
export async function GET(request: NextRequest) {
  try {
    await requireAdminApi();
    const supabase = createSupabaseServiceClient();

    // Fetch all departments
    const { data: departments, error } = await supabase
      .from('departments')
      .select('id, name, description, is_active, created_at, updated_at')
      .order('name', { ascending: true });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Fetch employee counts grouped by department_id
    const { data: counts, error: countErr } = await supabase
      .from('employees')
      .select('department_id');

    const countMap: Record<string, number> = {};
    if (counts) {
      for (const row of counts) {
        countMap[row.department_id] = (countMap[row.department_id] || 0) + 1;
      }
    }

    const result = (departments || []).map((d) => ({
      ...d,
      employee_count: countMap[d.id] || 0,
    }));

    return NextResponse.json({ departments: result });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

// POST: create department
export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdminApi();
    const body = await request.json();
    const parsed = DepartmentSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }

    const supabase = createSupabaseServiceClient();

    // Check duplicate name (case-insensitive)
    const { data: existing } = await supabase
      .from('departments')
      .select('id')
      .ilike('name', parsed.data.name.trim())
      .maybeSingle();

    if (existing) {
      return NextResponse.json({ error: 'A department with this name already exists' }, { status: 400 });
    }

    const { data: dept, error } = await supabase
      .from('departments')
      .insert({
        name: parsed.data.name.trim(),
        description: parsed.data.description?.trim() || null,
        is_active: parsed.data.is_active ?? true,
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await logAuditEvent({
      actorId: admin.id,
      action: 'department.create',
      entityType: 'department',
      entityId: dept.id,
      details: { name: dept.name, is_active: dept.is_active },
    });

    return NextResponse.json({ department: dept });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

// PATCH: edit or activate/deactivate department
export async function PATCH(request: NextRequest) {
  try {
    const admin = await requireAdminApi();
    const body = await request.json();
    const parsed = DepartmentUpdateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }

    const { id, ...updates } = parsed.data;
    const supabase = createSupabaseServiceClient();

    // If name is being updated, verify uniqueness
    if (updates.name) {
      const { data: existing } = await supabase
        .from('departments')
        .select('id')
        .ilike('name', updates.name.trim())
        .neq('id', id)
        .maybeSingle();

      if (existing) {
        return NextResponse.json({ error: 'Another department with this name already exists' }, { status: 400 });
      }
    }

    const payload: Record<string, any> = {};
    if (updates.name !== undefined) payload.name = updates.name.trim();
    if (updates.description !== undefined) payload.description = updates.description?.trim() || null;
    if (updates.is_active !== undefined) payload.is_active = updates.is_active;

    const { data: updated, error } = await supabase
      .from('departments')
      .update(payload)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const action = updates.is_active === false
      ? 'department.deactivate'
      : updates.is_active === true
      ? 'department.activate'
      : 'department.edit';

    await logAuditEvent({
      actorId: admin.id,
      action,
      entityType: 'department',
      entityId: updated.id,
      details: payload,
    });

    return NextResponse.json({ department: updated });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
