import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { EmployeeSchema, EmployeeUpdateSchema, maskMobile, maskFor } from '@/lib/validation';
import { logAuditEvent } from '@/lib/audit';

// GET: list employees with search, department filter, status filter, and pagination
export async function GET(request: NextRequest) {
  try {
    const admin = await requireAdminApi();
    const { searchParams } = new URL(request.url);

    const search = (searchParams.get('search') || '').trim();
    const departmentId = (searchParams.get('department_id') || '').trim();
    const status = searchParams.get('status'); // 'all', 'pending_approval', 'active', 'rejected', 'inactive'
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const pageSize = Math.min(100, Math.max(10, parseInt(searchParams.get('pageSize') || '20', 10)));

    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    const supabase = createSupabaseServiceClient();

    let query = supabase
      .from('employees')
      .select(
        'id, employee_code, full_name, mobile_number, department_id, is_active, account_status, registered_session_id, approved_at, rejected_at, rejection_reason, registered_at, departments(id, name), exam_sessions:registered_session_id(id, name)',
        { count: 'exact' },
      );

    if (departmentId && departmentId !== 'all') {
      query = query.eq('department_id', departmentId);
    }

    if (status === 'pending_approval') {
      query = query.eq('account_status', 'pending_approval');
    } else if (status === 'rejected') {
      query = query.eq('account_status', 'rejected');
    } else if (status === 'active') {
      query = query.eq('account_status', 'active').eq('is_active', true);
    } else if (status === 'inactive') {
      query = query.eq('account_status', 'active').eq('is_active', false);
    }

    if (search) {
      if (/^sg-/i.test(search)) {
        query = query.ilike('employee_code', `%${search}%`);
      } else if (/^[0-9]+$/.test(search)) {
        query = query.ilike('mobile_number', `%${search}%`);
      } else {
        query = query.or(`full_name.ilike.%${search}%,employee_code.ilike.%${search}%`);
      }
    }

    query = query.order('registered_at', { ascending: false }).range(from, to);

    const [{ data: employees, count, error }, { count: pendingCount }] = await Promise.all([
      query,
      supabase
        .from('employees')
        .select('id', { count: 'exact', head: true })
        .eq('account_status', 'pending_approval'),
    ]);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const ids = (employees || []).map((e: any) => e.id);
    const passcodeSet = new Set<string>();
    if (ids.length > 0) {
      const { data: creds } = await supabase
        .from('employee_credentials')
        .select('employee_id, passcode_hash')
        .in('employee_id', ids);
      for (const c of creds || []) {
        if (c.passcode_hash) passcodeSet.add(c.employee_id);
      }
    }

    const isSuperAdmin = admin.role === 'super_admin';
    const formattedEmployees = (employees || []).map((emp: any) => ({
      id: emp.id,
      employee_code: emp.employee_code,
      full_name: emp.full_name,
      mobile_number: isSuperAdmin ? emp.mobile_number : maskMobile(emp.mobile_number),
      masked_mobile: maskMobile(emp.mobile_number),
      department_id: emp.department_id,
      department_name: emp.departments?.name || 'Unknown',
      is_active: emp.is_active,
      account_status: emp.account_status || 'active',
      registered_session_id: emp.registered_session_id || null,
      registered_session_name: emp.exam_sessions?.name || null,
      approved_at: emp.approved_at || null,
      rejected_at: emp.rejected_at || null,
      rejection_reason: emp.rejection_reason || null,
      has_passcode: passcodeSet.has(emp.id),
      registered_at: emp.registered_at,
    }));

    return NextResponse.json({
      employees: formattedEmployees,
      total: count || 0,
      pendingCount: pendingCount || 0,
      page,
      pageSize,
      totalPages: Math.ceil((count || 0) / pageSize),
      isSuperAdmin,
    });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

// POST: add employee
export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdminApi();
    const body = await request.json();
    const parsed = EmployeeSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }

    const { full_name, mobile_number, department_id, is_active } = parsed.data;
    const supabase = createSupabaseServiceClient();

    // Verify department exists and is active
    const { data: dept } = await supabase
      .from('departments')
      .select('id, is_active')
      .eq('id', department_id)
      .maybeSingle();

    if (!dept) {
      return NextResponse.json({ error: 'Selected department does not exist' }, { status: 400 });
    }
    if (!dept.is_active) {
      return NextResponse.json({ error: 'Cannot assign employee to an inactive department' }, { status: 400 });
    }

    // Check duplicate mobile
    const { data: existingMobile } = await supabase
      .from('employees')
      .select('id')
      .eq('mobile_number', mobile_number)
      .maybeSingle();

    if (existingMobile) {
      return NextResponse.json({ error: 'An employee with this mobile number already exists' }, { status: 400 });
    }

    const { data: employee, error } = await supabase
      .from('employees')
      .insert({
        full_name,
        mobile_number,
        department_id,
        is_active: is_active ?? true,
      })
      .select('id, employee_code, full_name, mobile_number, department_id, is_active, account_status, registered_at')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Initialize empty credentials row (passcode_hash = null until first QR scan)
    await supabase
      .from('employee_credentials')
      .upsert({ employee_id: employee.id }, { onConflict: 'employee_id', ignoreDuplicates: true });

    await logAuditEvent({
      actorId: admin.id,
      action: 'employee.create',
      entityType: 'employee',
      entityId: employee.id,
      details: {
        full_name: employee.full_name,
        masked_mobile: maskMobile(employee.mobile_number),
        department_id: employee.department_id,
        is_active: employee.is_active,
      },
    });

    return NextResponse.json({ employee: maskFor(admin.role, employee) });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

// PATCH: edit or deactivate employee
export async function PATCH(request: NextRequest) {
  try {
    const admin = await requireAdminApi();
    const body = await request.json();
    const parsed = EmployeeUpdateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }

    const { id, ...updates } = parsed.data;
    const supabase = createSupabaseServiceClient();

    // If department_id is updated, check that it exists and is active
    if (updates.department_id) {
      const { data: dept } = await supabase
        .from('departments')
        .select('id, is_active')
        .eq('id', updates.department_id)
        .maybeSingle();

      if (!dept) {
        return NextResponse.json({ error: 'Department does not exist' }, { status: 400 });
      }
      if (!dept.is_active) {
        return NextResponse.json({ error: 'Cannot assign employee to an inactive department' }, { status: 400 });
      }
    }

    // If mobile is updated, check uniqueness
    if (updates.mobile_number) {
      const { data: existingMobile } = await supabase
        .from('employees')
        .select('id')
        .eq('mobile_number', updates.mobile_number)
        .neq('id', id)
        .maybeSingle();

      if (existingMobile) {
        return NextResponse.json({ error: 'Mobile number is already in use by another employee' }, { status: 400 });
      }
    }

    const payload: Record<string, any> = {};
    if (updates.full_name !== undefined) payload.full_name = updates.full_name;
    if (updates.mobile_number !== undefined) payload.mobile_number = updates.mobile_number;
    if (updates.department_id !== undefined) payload.department_id = updates.department_id;
    if (updates.is_active !== undefined) payload.is_active = updates.is_active;

    const { data: updated, error } = await supabase
      .from('employees')
      .update(payload)
      .eq('id', id)
      .select('id, employee_code, full_name, mobile_number, department_id, is_active, account_status, registered_at')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const action = updates.is_active === false
      ? 'employee.deactivate'
      : updates.is_active === true
      ? 'employee.activate'
      : 'employee.edit';

    await logAuditEvent({
      actorId: admin.id,
      action,
      entityType: 'employee',
      entityId: updated.id,
      details: {
        ...payload,
        mobile_number: payload.mobile_number ? maskMobile(payload.mobile_number) : undefined,
      },
    });

    return NextResponse.json({ employee: maskFor(admin.role, updated) });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
