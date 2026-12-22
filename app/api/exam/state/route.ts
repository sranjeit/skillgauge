import { NextResponse, type NextRequest } from 'next/server';
import { getEmployeeFromCookie } from '@/lib/security';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { mapShuffledOptions, type OptionLetter } from '@/lib/exam';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };

export async function GET(request: NextRequest) {
  try {
    const emp = await getEmployeeFromCookie();
    if (!emp) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const sessionId = searchParams.get('sessionId');
    if (!sessionId) return NextResponse.json({ error: 'sessionId is required' }, { status: 400 });

    const requestedQ = Number(searchParams.get('q') || 0);

    const supabase = createSupabaseServiceClient();
    await supabase.rpc('auto_submit_expired_attempts', { p_session_id: sessionId });

    const { data: part } = await supabase
      .from('session_participants')
      .select('id, status, rejection_reason')
      .eq('session_id', sessionId)
      .eq('employee_id', emp.id)
      .maybeSingle();

    if (!part) return NextResponse.json({ error: 'Not a participant in this session' }, { status: 404 });

    await supabase
      .from('session_participants')
      .update({ last_seen_at: new Date().toISOString() })
      .eq('id', part.id);

    const { data: session } = await supabase
      .from('exam_sessions')
      .select('id, exam_id, name, status, questions_per_attempt, duration_minutes, passing_percentage, allow_skip, started_at, ends_at, exams(name)')
      .eq('id', sessionId)
      .single();

    const examName = (session as any)?.exams?.name || 'Exam';
    const serverNow = new Date().toISOString();

    if (part.status === 'rejected') {
      return NextResponse.json({ phase: 'rejected', examName, rejectionReason: part.rejection_reason });
    }
    if (session?.status === 'cancelled') {
      return NextResponse.json({ phase: 'cancelled', examName });
    }
    if (session?.status === 'ready') {
      return NextResponse.json(
        {
          phase: part.status === 'approved' ? 'rules' : 'waiting',
          examName,
          employeeName: emp.full_name,
          departmentName: emp.department_name,
          serverNow,
        },
        { headers: NO_STORE_HEADERS },
      );
    }

    const { data: attempt } = await supabase
      .from('exam_attempts')
      .select('id, status, current_question_order, answered_count, score_correct, score_wrong, score_unanswered, score_percentage, is_passed, submitted_at')
      .eq('session_id', sessionId)
      .eq('employee_id', emp.id)
      .maybeSingle();

    if (!attempt) {
      return NextResponse.json({ phase: 'not_included', examName });
    }

    if (attempt.status === 'submitted' || attempt.status === 'auto_submitted') {
      const [{ data: prior }, { data: cooldown }, { data: clearance }] = await Promise.all([
        supabase
          .from('exam_results')
          .select('score_percentage')
          .eq('employee_id', emp.id)
          .eq('exam_id', session!.exam_id)
          .neq('attempt_id', attempt.id)
          .order('score_percentage', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from('exam_cooldowns')
          .select('cooldown_ends_at')
          .eq('source_attempt_id', attempt.id)
          .maybeSingle(),
        supabase
          .from('exam_clearances')
          .select('cleared_at')
          .eq('employee_id', emp.id)
          .eq('exam_id', session!.exam_id)
          .maybeSingle(),
      ]);

      return NextResponse.json(
        {
          phase: 'result',
          examName,
          result: {
            status: attempt.status,
            scorePercentage: attempt.score_percentage,
            scoreCorrect: attempt.score_correct,
            scoreWrong: attempt.score_wrong,
            scoreUnanswered: attempt.score_unanswered,
            isPassed: attempt.is_passed,
            passingPercentage: session!.passing_percentage,
            previousBest: prior ? Number(prior.score_percentage) : null,
            cooldownEndsAt: cooldown?.cooldown_ends_at || null,
            isCleared: Boolean(clearance),
          },
        },
        { headers: NO_STORE_HEADERS },
      );
    }

    const totalQuestions = session!.questions_per_attempt;

    // Load all attempt_questions (omitting correct_option_shuffled) & existing answers (omitting is_correct)
    const [{ data: allAq }, { data: allAns }] = await Promise.all([
      supabase
        .from('attempt_questions')
        .select('id, display_order')
        .eq('attempt_id', attempt.id)
        .order('display_order', { ascending: true }),
      supabase
        .from('attempt_answers')
        .select('attempt_question_id, selected_option, is_skipped, is_marked_for_review, client_version')
        .eq('attempt_id', attempt.id),
    ]);

    const ansByAqId = new Map((allAns || []).map((a) => [a.attempt_question_id, a]));
    const questionStates = (allAq || []).map((q) => {
      const ans = ansByAqId.get(q.id);
      const isMarked = Boolean(ans?.is_marked_for_review);
      const hasOption = Boolean(ans && !ans.is_skipped && ans.selected_option);
      const status: 'answered' | 'answered_marked' | 'marked' | 'skipped' | 'unanswered' = hasOption
        ? isMarked
          ? 'answered_marked'
          : 'answered'
        : isMarked
          ? 'marked'
          : ans
            ? 'skipped'
            : 'unanswered';
      return { order: q.display_order, status, isMarkedForReview: isMarked };
    });

    const answeredCount = questionStates.filter(
      (s) => s.status === 'answered' || s.status === 'answered_marked',
    ).length;
    const markedCount = questionStates.filter((s) => s.isMarkedForReview).length;
    const unansweredCount = Math.max(0, totalQuestions - answeredCount);

    const targetOrder =
      requestedQ >= 1 && requestedQ <= totalQuestions
        ? requestedQ
        : Math.min(Math.max(1, attempt.current_question_order), totalQuestions);

    // Explicitly omit correct_option and correct_option_shuffled from query & response
    const { data: aq } = await supabase
      .from('attempt_questions')
      .select('id, display_order, option_map, questions(question_text, option_a, option_b, option_c, option_d)')
      .eq('attempt_id', attempt.id)
      .eq('display_order', targetOrder)
      .single();

    const qRow = (aq as any).questions;
    const options = mapShuffledOptions(qRow, aq!.option_map as Record<OptionLetter, OptionLetter>);
    const existingAns = ansByAqId.get(aq!.id);

    return NextResponse.json(
      {
        phase: 'question',
        attemptId: attempt.id,
        examName,
        questionNumber: aq!.display_order,
        totalQuestions,
        answeredCount,
        unansweredCount,
        markedCount,
        allowSkip: session!.allow_skip,
        serverNow,
        startedAt: session!.started_at,
        endsAt: session!.ends_at,
        durationMinutes: session!.duration_minutes,
        questionStates,
        question: {
          attemptQuestionId: aq!.id,
          text: qRow.question_text,
          options,
          selectedOption: existingAns?.selected_option || null,
          isSkipped: Boolean(existingAns?.is_skipped),
          isMarkedForReview: Boolean(existingAns?.is_marked_for_review),
          clientVersion: Number(existingAns?.client_version || 0),
        },
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
