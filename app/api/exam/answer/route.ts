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
    const clearResponse = Boolean(body.clearResponse);
    const isMarkedForReview =
      typeof body.isMarkedForReview === 'boolean' ? body.isMarkedForReview : null;
    const clientVersion =
      typeof body.clientVersion === 'number' && Number.isFinite(body.clientVersion)
        ? Math.floor(body.clientVersion)
        : null;
    const requestId =
      typeof body.requestId === 'string' && body.requestId.trim().length > 0
        ? body.requestId.trim().slice(0, 120)
        : null;

    let selectedOption: string | null = null;
    if (!isSkipped && !clearResponse && body.selectedOption !== undefined && body.selectedOption !== null) {
      const parsed = AnswerOptionEnum.safeParse(body.selectedOption);
      if (!parsed.success) return NextResponse.json({ error: 'Select option A, B, C, or D' }, { status: 400 });
      selectedOption = parsed.data;
    }

    if (!isSkipped && !clearResponse && selectedOption === null && isMarkedForReview === null) {
      return NextResponse.json({ error: 'Select option A, B, C, or D' }, { status: 400 });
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
      p_is_marked_for_review: isMarkedForReview,
      p_clear_response: clearResponse,
      p_client_version: clientVersion,
      p_request_id: requestId,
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
