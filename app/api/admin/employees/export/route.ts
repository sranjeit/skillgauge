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
      .select('id, employee_code, full_name, mobile_number, is_active, account_status, registered_at, departments(id, name)')
      .order('registered_at', { ascending: false });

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

      const statusLabel =
        emp.account_status === 'pending_approval'
          ? 'Pending Approval'
          : emp.account_status === 'rejected'
            ? 'Rejected'
            : emp.is_active
              ? 'Active'
              : 'Inactive';

      return [
        emp.employee_code || '',
        emp.full_name,
        mobile,
        emp.departments?.name || 'Unknown',
        statusLabel,
        regDate,
      ];
    });

    const headers = ['Employee ID', 'Employee Name', 'Mobile Number', 'Department', 'Status', 'Registered Date'];
    const sheetData = [headers, ...rows];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(sheetData);
    ws['!cols'] = [{ wch: 14 }, { wch: 25 }, { wch: 18 }, { wch: 20 }, { wch: 18 }, { wch: 22 }];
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
