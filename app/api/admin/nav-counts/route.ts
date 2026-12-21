import { NextResponse } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';

export async function GET() {
  try {
    await requireAdminApi();
    const supabase = createSupabaseServiceClient();

    const [{ count: pendingRegs }, { count: pendingReqs }, { count: liveSessions }] = await Promise.all([
      supabase
        .from('employees')
        .select('id', { count: 'exact', head: true })
        .eq('account_status', 'pending_approval'),
      supabase
        .from('employee_account_requests')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pending'),
      supabase
        .from('exam_sessions')
        .select('id', { count: 'exact', head: true })
        .in('status', ['ready', 'in_progress']),
    ]);

    return NextResponse.json({
      employeesPending: (pendingRegs || 0) + (pendingReqs || 0),
      pendingRegistrations: pendingRegs || 0,
      pendingRequests: pendingReqs || 0,
      liveSessionsActive: liveSessions || 0,
    });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
