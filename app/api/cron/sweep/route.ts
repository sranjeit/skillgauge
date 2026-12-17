import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const authHeader = request.headers.get('authorization');
  if (!secret || authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const [{ data: autoSub }, { data: secretsPurged }, { data: telemetryPurged }] = await Promise.all([
      supabase.rpc('auto_submit_expired_attempts', { p_session_id: null }),
      supabase.rpc('purge_expired_session_join_secrets'),
      supabase.rpc('purge_old_passcode_attempts', { p_retention_days: 90 }),
    ]);

    return NextResponse.json({
      ok: true,
      autoSubmitted: autoSub,
      joinSecretsPurged: secretsPurged,
      telemetryPurged,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
