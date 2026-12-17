import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdminApi();
    const body = await request.json();
    const supabase = createSupabaseServiceClient();

    const { data, error } = await supabase.rpc('correct_result', {
      p_attempt_id: body.attemptId,
      p_new_score_percentage: Number(body.newScorePercentage),
      p_new_is_passed: Boolean(body.newIsPassed),
      p_reason: body.reason || '',
      p_admin_id: admin.id,
    });

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ correction: data });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
