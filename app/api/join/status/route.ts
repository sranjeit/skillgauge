import { NextResponse, type NextRequest } from 'next/server';
import { getEmployeeFromCookie } from '@/lib/security';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const emp = await getEmployeeFromCookie();
    if (!emp) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const sessionId = new URL(request.url).searchParams.get('sessionId');
    if (!sessionId) return NextResponse.json({ error: 'sessionId is required' }, { status: 400 });

    const supabase = createSupabaseServiceClient();
    const { data: part } = await supabase
      .from('session_participants')
      .select('id, status, rejection_reason, exam_sessions(id, name, status, exams(name))')
      .eq('session_id', sessionId)
      .eq('employee_id', emp.id)
      .maybeSingle();

    if (!part) return NextResponse.json({ error: 'Not a participant in this session' }, { status: 404 });

    await supabase
      .from('session_participants')
      .update({ last_seen_at: new Date().toISOString() })
      .eq('id', part.id);

    const sess = (part as any).exam_sessions;
    return NextResponse.json(
      {
        employeeName: emp.full_name,
        departmentName: emp.department_name,
        sessionId: sess?.id,
        sessionName: sess?.name,
        examName: sess?.exams?.name || 'Exam',
        sessionStatus: sess?.status,
        participantStatus: part.status,
        rejectionReason: part.rejection_reason,
      },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } },
    );
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
