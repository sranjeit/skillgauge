import { NextResponse } from 'next/server';
import { getEmployeeFromCookie } from '@/lib/security';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { maskMobile } from '@/lib/validation';

export async function GET() {
  try {
    const emp = await getEmployeeFromCookie();
    if (!emp) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const supabase = createSupabaseServiceClient();
    const [{ data: empRow }, { data: requests }] = await Promise.all([
      supabase
        .from('employees')
        .select('registered_at')
        .eq('id', emp.id)
        .maybeSingle(),
      supabase
        .from('employee_account_requests')
        .select('id, request_type, requested_mobile_number, status, review_note, created_at, reviewed_at')
        .eq('employee_id', emp.id)
        .order('created_at', { ascending: false })
        .limit(10),
    ]);

    return NextResponse.json({
      employee: {
        employee_code: emp.employee_code,
        full_name: emp.full_name,
        department_name: emp.department_name,
        mobile_masked: maskMobile(emp.mobile_number),
        account_status: emp.account_status,
        registered_at: empRow?.registered_at || null,
      },
      requests: (requests || []).map((r) => ({
        id: r.id,
        request_type: r.request_type,
        requested_mobile_masked: r.requested_mobile_number ? maskMobile(r.requested_mobile_number) : null,
        status: r.status,
        review_note: r.review_note,
        created_at: r.created_at,
        reviewed_at: r.reviewed_at,
      })),
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
