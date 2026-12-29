import { NextResponse } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

// DELETE: permanently delete an employee and all related data (Super Admin only)
export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
  try {
    const admin = await requireAdminApi();
    if (admin.role !== 'super_admin') {
      return NextResponse.json({ error: 'Forbidden: Super Admin only' }, { status: 403 });
    }

    const employeeId = params.id;
    if (!employeeId) {
      return NextResponse.json({ error: 'Employee ID is required' }, { status: 400 });
    }

    const supabase = createSupabaseServiceClient();
    const { data, error } = await supabase.rpc('delete_employee_cascade', {
      p_employee_id: employeeId,
      p_admin_id: admin.id,
    });

    if (error) {
      const status = error.code === 'P0002' ? 404 : error.code === '42501' ? 403 : 400;
      return NextResponse.json({ error: error.message }, { status });
    }

    return NextResponse.json({ deleted: true, result: data });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
