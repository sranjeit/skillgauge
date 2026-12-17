import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { maskMobile } from '@/lib/validation';
import { logAuditEvent } from '@/lib/audit';
import * as XLSX from 'xlsx';

// GET: export employee list respecting filters, with role-based masking
export async function GET(request: NextRequest) {
  try {
    const admin = await requireAdminApi();
    const { searchParams } = new URL(request.url);

    const search = (searchParams.get('search') || '').trim();
    const departmentId = (searchParams.get('department_id') || '').trim();
    const status = searchParams.get('status'); // 'all', 'active', 'inactive'

    const supabase = createSupabaseServiceClient();

    let query = supabase
      .from('employees')
      .select('id, full_name, mobile_number, is_active, registered_at, departments(id, name)')
      .order('registered_at', { ascending: false });

    if (departmentId && departmentId !== 'all') {
      query = query.eq('department_id', departmentId);
    }

    if (status === 'active') {
      query = query.eq('is_active', true);
    } else if (status === 'inactive') {
      query = query.eq('is_active', false);
    }

    if (search) {
      if (/^[0-9]+$/.test(search)) {
        query = query.ilike('mobile_number', `%${search}%`);
      } else {
        query = query.ilike('full_name', `%${search}%`);
      }
    }

    const { data: employees, error } = await query;

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const isSuperAdmin = admin.role === 'super_admin';

    // Format rows for Excel
    const rows = (employees || []).map((emp: any) => {
      // super_admin: unmasked; coordinator: masked
      const mobile = isSuperAdmin ? emp.mobile_number : maskMobile(emp.mobile_number);
      const regDate = emp.registered_at
        ? new Date(emp.registered_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
        : '';

      return [
        emp.full_name,
        mobile,
        emp.departments?.name || 'Unknown',
        emp.is_active ? 'Active' : 'Inactive',
        regDate,
      ];
    });

    const headers = ['Employee Name', 'Mobile Number', 'Department', 'Status', 'Registered Date'];
    const sheetData = [headers, ...rows];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(sheetData);
    ws['!cols'] = [{ wch: 25 }, { wch: 18 }, { wch: 20 }, { wch: 12 }, { wch: 22 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Employees');

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    // Log export event in audit_logs
    await logAuditEvent({
      actorId: admin.id,
      action: 'employee.export',
      entityType: 'employee_export',
      details: {
        total_rows: rows.length,
        is_unmasked: isSuperAdmin,
        filters: { search, departmentId, status },
      },
    });

    return new Response(buffer, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="employees_export_${Date.now()}.xlsx"`,
      },
    });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
