import { NextResponse } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    await requireAdminApi();
    const sessionId = params.id;
    const supabase = createSupabaseServiceClient();

    await supabase.rpc('auto_submit_expired_attempts', { p_session_id: sessionId });

    const { data: leaderboard, error } = await supabase.rpc('get_session_live_leaderboard', {
      p_session_id: sessionId,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!leaderboard) return NextResponse.json({ error: 'Session not found' }, { status: 404 });

    if ((leaderboard as any).status === 'completed') {
      const { data: summary, error: sumErr } = await supabase.rpc('get_session_after_exam_summary', {
        p_session_id: sessionId,
      });
      if (sumErr) return NextResponse.json({ error: sumErr.message }, { status: 500 });
      return NextResponse.json({ mode: 'summary', summary });
    }

    return NextResponse.json({ mode: 'live', leaderboard });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
