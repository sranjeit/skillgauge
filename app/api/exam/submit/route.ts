import { NextResponse, type NextRequest } from 'next/server';
import { getClientIpHmac, getEmployeeFromCookie } from '@/lib/security';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';

export async function POST(request: NextRequest) {
  try {
    const emp = await getEmployeeFromCookie();
    if (!emp) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { attemptId } = await request.json();
    if (!attemptId) return NextResponse.json({ error: 'attemptId is required' }, { status: 400 });

    const supabase = createSupabaseServiceClient();
    const { data: attempt } = await supabase
      .from('exam_attempts')
      .select('id, employee_id, session_id')
      .eq('id', attemptId)
      .maybeSingle();

    if (!attempt || attempt.employee_id !== emp.id) {
      return NextResponse.json({ error: 'Attempt not found' }, { status: 404 });
    }

    const { data, error } = await supabase.rpc('finalize_attempt', {
      p_attempt_id: attemptId,
      p_auto_submit: false,
      p_check_session: true,
    });

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    if (!(data as any)?.already_finalized) {
      await supabase.from('audit_logs').insert({
        actor_type: 'employee',
        actor_employee_id: emp.id,
        ip_hmac: getClientIpHmac(request),
        action: 'attempt.submit',
        entity_type: 'exam_attempt',
        entity_id: attemptId,
        details: { session_id: attempt.session_id },
      });
    }

    return NextResponse.json({ ok: true, result: data });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
