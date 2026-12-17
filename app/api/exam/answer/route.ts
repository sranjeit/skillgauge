import { NextResponse, type NextRequest } from 'next/server';
import { getEmployeeFromCookie } from '@/lib/security';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { AnswerOptionEnum } from '@/lib/validation';

export async function POST(request: NextRequest) {
  try {
    const emp = await getEmployeeFromCookie();
    if (!emp) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json();
    const attemptId = String(body.attemptId || '');
    const attemptQuestionId = String(body.attemptQuestionId || '');
    const isSkipped = Boolean(body.isSkipped);
    let selectedOption: string | null = null;

    if (!isSkipped) {
      const parsed = AnswerOptionEnum.safeParse(body.selectedOption);
      if (!parsed.success) return NextResponse.json({ error: 'Select option A, B, C, or D' }, { status: 400 });
      selectedOption = parsed.data;
    }

    const supabase = createSupabaseServiceClient();
    const { data: attempt } = await supabase
      .from('exam_attempts')
      .select('id, employee_id, participant_id')
      .eq('id', attemptId)
      .maybeSingle();

    if (!attempt || attempt.employee_id !== emp.id) {
      return NextResponse.json({ error: 'Attempt not found' }, { status: 404 });
    }

    const { data, error } = await supabase.rpc('submit_attempt_answer', {
      p_attempt_id: attemptId,
      p_attempt_question_id: attemptQuestionId,
      p_selected_option: selectedOption,
      p_is_skipped: isSkipped,
    });

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await supabase
      .from('session_participants')
      .update({ last_seen_at: new Date().toISOString() })
      .eq('id', attempt.participant_id);

    return NextResponse.json({ progress: data });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
