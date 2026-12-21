import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const admin = await requireAdminApi();
    const employeeId = params.id;
    const body = await request.json();
    const decision = body.decision;

    if (decision !== 'approve' && decision !== 'reject') {
      return NextResponse.json({ error: 'Decision must be "approve" or "reject".' }, { status: 400 });
    }

    const supabase = createSupabaseServiceClient();

    if (decision === 'approve') {
      const { data, error } = await supabase.rpc('approve_employee_registration', {
        p_employee_id: employeeId,
        p_admin_id: admin.id,
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ result: data });
    }

    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    const { data, error } = await supabase.rpc('reject_employee_registration', {
      p_employee_id: employeeId,
      p_admin_id: admin.id,
      p_reason: reason || null,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ result: data });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
