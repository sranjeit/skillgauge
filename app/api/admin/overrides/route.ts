import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { maskMobile } from '@/lib/validation';

export async function GET() {
  try {
    const admin = await requireAdminApi();
    const supabase = createSupabaseServiceClient();
    const { data, error } = await supabase
      .from('exam_eligibility_overrides')
      .select('id, employee_id, exam_id, override_type, reason, granted_at, expires_at, consumed_at, revoked_at, employees(full_name, mobile_number), exams(name)')
      .order('granted_at', { ascending: false })
      .limit(200);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const isSuper = admin.role === 'super_admin';
    return NextResponse.json({
      overrides: (data || []).map((o: any) => ({
        id: o.id,
        employee_id: o.employee_id,
        employee_name: o.employees?.full_name || 'Unknown',
        mobile_number: isSuper ? o.employees?.mobile_number : maskMobile(o.employees?.mobile_number || ''),
        exam_id: o.exam_id,
        exam_name: o.exams?.name || 'Unknown',
        override_type: o.override_type,
        reason: o.reason,
        granted_at: o.granted_at,
        expires_at: o.expires_at,
        consumed_at: o.consumed_at,
        revoked_at: o.revoked_at,
      })),
    });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdminApi();
    const body = await request.json();
    const supabase = createSupabaseServiceClient();

    const { data, error } = await supabase.rpc('grant_override', {
      p_employee_id: body.employeeId,
      p_exam_id: body.examId,
      p_override_type: body.overrideType || 'cooldown',
      p_reason: body.reason || '',
      p_admin_id: admin.id,
      p_expires_days: Number(body.expiresDays || 7),
    });

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ override: data });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const admin = await requireAdminApi();
    const body = await request.json();
    const supabase = createSupabaseServiceClient();

    const { data, error } = await supabase.rpc('revoke_override', {
      p_override_id: body.overrideId,
      p_admin_id: admin.id,
      p_reason: body.reason || null,
    });

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ result: data });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
