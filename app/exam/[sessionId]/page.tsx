'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { AlertTriangle, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { EmployeeShell } from '@/components/shell/EmployeeShell';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Pill } from '@/components/ui/Pill';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { ErrorState, Skeleton } from '@/components/ui/States';
import { formatDateIST, formatElapsed } from '@/lib/format';
import { getCountdownBand } from '@/lib/sound';

type OptionLetter = 'A' | 'B' | 'C' | 'D';

interface QuestionNavItem {
  order: number;
  status: 'answered' | 'skipped' | 'unanswered';
}

export default function ExamPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [state, setState] = useState<any>(null);
  const [currentOrder, setCurrentOrder] = useState<number | null>(null);
  const [selected, setSelected] = useState<OptionLetter | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const offsetMsRef = useRef(0);
  const currentOrderRef = useRef<number | null>(null);

  const loadState = useCallback(
    async (targetQ?: number, preserveSelection = false) => {
      try {
        const qNum = targetQ ?? currentOrderRef.current;
        const qs = qNum ? `&q=${qNum}` : '';
        const res = await fetch(`/api/exam/state?sessionId=${sessionId}${qs}`);
        const data = await res.json();
        if (!res.ok) {
          setLoadError(data.error || 'Could not load your exam.');
          return;
        }
        setLoadError(null);
        if (data.serverNow) {
          offsetMsRef.current = new Date(data.serverNow).getTime() - Date.now();
        }
        setState(data);
        if (data.phase === 'question') {
          currentOrderRef.current = data.questionNumber;
          setCurrentOrder(data.questionNumber);
          if (!preserveSelection) {
            setSelected(data.question?.selectedOption || null);
          }
        }
      } catch {
        setLoadError('Connection issue. Check your network and try again.');
      }
    },
    [sessionId]
  );

  useEffect(() => {
    loadState();
    const hb = setInterval(() => loadState(undefined, true), 10000);
    return () => clearInterval(hb);
  }, [loadState]);

  useEffect(() => {
    if (!state?.endsAt || state.phase !== 'question') return;
    const endMs = new Date(state.endsAt).getTime();
    const tick = () => {
      const nowServer = Date.now() + offsetMsRef.current;
      const rem = Math.max(0, Math.ceil((endMs - nowServer) / 1000));
      setRemainingSec(rem);
      if (rem <= 0) {
        loadState();
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [state?.endsAt, state?.phase, loadState]);

  async function saveAnswerAndGo(isSkipped: boolean, nextOrder?: number) {
    if (!state?.question || (!isSkipped && !selected)) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/exam/answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          attemptId: state.attemptId,
          attemptQuestionId: state.question.attemptQuestionId,
          selectedOption: isSkipped ? null : selected,
          isSkipped,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save your answer.');

      const isLast = state.questionNumber >= state.totalQuestions;
      if (nextOrder) {
        await loadState(nextOrder, false);
      } else if (!isLast) {
        await loadState(state.questionNumber + 1, false);
      } else {
        await loadState(state.questionNumber, false);
        setConfirmOpen(true);
      }
    } catch (e: any) {
      setError(e.message || 'Could not save your answer. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function jumpToQuestion(order: number) {
    if (busy || order === currentOrder) return;
    setError(null);
    setBusy(true);
    try {
      // Auto-save if the user picked/changed an option before jumping
      if (state?.question && selected && selected !== state.question.selectedOption) {
        await fetch('/api/exam/answer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            attemptId: state.attemptId,
            attemptQuestionId: state.question.attemptQuestionId,
            selectedOption: selected,
            isSkipped: false,
          }),
        });
      }
      await loadState(order, false);
    } finally {
      setBusy(false);
    }
  }

  async function finalizeExam() {
    setBusy(true);
    setError(null);
    try {
      // Save unsaved selection on the current question first
      if (state?.question && selected && selected !== state.question.selectedOption) {
        await fetch('/api/exam/answer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            attemptId: state.attemptId,
            attemptQuestionId: state.question.attemptQuestionId,
            selectedOption: selected,
            isSkipped: false,
          }),
        });
      }
      const res = await fetch('/api/exam/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ attemptId: state.attemptId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not submit your exam.');
      setConfirmOpen(false);
      await loadState();
    } catch (e: any) {
      setError(e.message || 'Could not submit your exam. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (loadError && !state) {
    return (
      <EmployeeShell>
        <div className="pt-8">
          <ErrorState title="Could not load exam" description={loadError} onRetry={() => loadState()} />
        </div>
      </EmployeeShell>
    );
  }

  if (!state) {
    return (
      <EmployeeShell>
        <div className="space-y-4 pt-4">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      </EmployeeShell>
    );
  }

  if (state.phase === 'result') {
    const r = state.result;
    return (
      <EmployeeShell>
        <div className="py-6">
          <Card className="space-y-5 text-center">
            <div className="space-y-2">
              <h1 className="text-section text-slate-900">{state.examName}</h1>
              <div className="flex justify-center gap-2">
                <Pill status={r.isPassed ? 'pass' : 'fail'} />
                {r.isPassed && <Pill status="cleared" />}
              </div>
            </div>
            <div>
              <div className="text-5xl font-bold tabular-nums text-navy">{r.scorePercentage}%</div>
              <p className="mt-1 text-caption text-slate-500">Passing requirement: {r.passingPercentage}%</p>
            </div>
            <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-caption">
              <div>
                <div className="text-lg font-semibold tabular-nums text-emerald-700">{r.scoreCorrect}</div>
                <div className="text-slate-500">Correct</div>
              </div>
              <div>
                <div className="text-lg font-semibold tabular-nums text-red-700">{r.scoreWrong}</div>
                <div className="text-slate-500">Wrong</div>
              </div>
              <div>
                <div className="text-lg font-semibold tabular-nums text-slate-700">{r.scoreUnanswered}</div>
                <div className="text-slate-500">Unanswered</div>
              </div>
            </div>
            <p className="text-body-desktop text-slate-600">
              Previous best:{' '}
              <span className="font-semibold tabular-nums text-slate-900">
                {r.previousBest !== null ? `${r.previousBest}%` : 'First attempt'}
              </span>
            </p>
            {!r.isPassed && r.cooldownEndsAt && (
              <div className="rounded-xl bg-amber-50 p-3 text-body-desktop text-amber-900 ring-1 ring-amber-200">
                Retake available on <span className="font-semibold">{formatDateIST(r.cooldownEndsAt)}</span>
              </div>
            )}
            <Link href="/employee/dashboard" className="block">
              <Button fullWidth>View dashboard</Button>
            </Link>
          </Card>
        </div>
      </EmployeeShell>
    );
  }

  if (state.phase !== 'question') {
    return (
      <EmployeeShell>
        <div className="py-10 text-center space-y-4">
          <Card className="space-y-3">
            <p className="text-body-desktop text-slate-600">
              Session status: <span className="font-semibold text-slate-900">{state.phase}</span>
            </p>
            <Link href="/join" className="block">
              <Button variant="secondary" fullWidth>Back to join</Button>
            </Link>
          </Card>
        </div>
      </EmployeeShell>
    );
  }

  const band = remainingSec !== null ? getCountdownBand(remainingSec) : 'normal';
  const timerCls =
    band === 'danger'
      ? 'bg-red-100 text-red-800 ring-1 ring-red-300'
      : band === 'warning'
      ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-300'
      : 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200';

  const navItems: QuestionNavItem[] = state.questionStates || [];
  const isFirst = state.questionNumber <= 1;
  const isLast = state.questionNumber >= state.totalQuestions;

  return (
    <EmployeeShell>
      <div className="flex min-h-[calc(100vh-2rem)] flex-col justify-between gap-4">
        <div className="space-y-4">
          {/* Header with countdown timer & finish button */}
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-caption font-semibold tabular-nums text-navy">
                Question {state.questionNumber} of {state.totalQuestions}
              </div>
              <div className="text-xs text-slate-500 tabular-nums">
                {state.answeredCount} answered · {state.unansweredCount} remaining
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span
                aria-label="Time remaining"
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-mono text-sm font-semibold tabular-nums transition-colors ${timerCls}`}
              >
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                {remainingSec !== null ? formatElapsed(remainingSec) : '--:--'}
              </span>
              <Button size="sm" variant="secondary" onClick={() => setConfirmOpen(true)} disabled={busy}>
                Finish
              </Button>
            </div>
          </div>

          {/* 5-min alert / 1-min danger banner */}
          {band === 'danger' && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-800 ring-1 ring-red-300"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Less than 1 minute left. Submit your exam before time runs out.</span>
            </div>
          )}
          {band === 'warning' && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900 ring-1 ring-amber-300"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Less than 5 minutes remaining. Review any skipped questions.</span>
            </div>
          )}

          {/* Question Palette — tap any question to jump */}
          {navItems.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Question navigator">
              {navItems.map((item) => {
                const isCurrent = item.order === state.questionNumber;
                const base =
                  item.status === 'answered'
                    ? 'bg-emerald-600 text-white'
                    : item.status === 'skipped'
                    ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-300'
                    : 'bg-white text-slate-700 ring-1 ring-slate-200';
                return (
                  <button
                    key={item.order}
                    type="button"
                    disabled={busy}
                    onClick={() => jumpToQuestion(item.order)}
                    aria-label={`Question ${item.order}, ${item.status}`}
                    aria-current={isCurrent ? 'step' : undefined}
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-semibold tabular-nums transition-all ${base} ${
                      isCurrent ? 'ring-2 ring-navy ring-offset-1' : ''
                    }`}
                  >
                    {item.order}
                  </button>
                );
              })}
            </div>
          )}

          {error && (
            <div role="alert" className="rounded-xl bg-red-50 px-3 py-2.5 text-body-desktop text-red-700 ring-1 ring-red-200">
              {error}
            </div>
          )}

          <Card className="space-y-4">
            <h1 className="text-card leading-snug text-slate-900">{state.question.text}</h1>
            <div className="space-y-2.5" role="radiogroup" aria-label="Answer options">
              {(['A', 'B', 'C', 'D'] as OptionLetter[]).map((letter) => {
                const isSelected = selected === letter;
                return (
                  <button
                    key={letter}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => setSelected(letter)}
                    className={`flex min-h-[48px] w-full items-start gap-3 rounded-xl px-4 py-3 text-left text-body-mobile transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky focus-visible:ring-offset-2 ${
                      isSelected
                        ? 'bg-navy/5 font-medium text-navy ring-2 ring-navy'
                        : 'bg-white text-slate-800 ring-1 ring-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-caption font-semibold ${
                        isSelected ? 'bg-navy text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {letter}
                    </span>
                    <span>{state.question.options[letter]}</span>
                  </button>
                );
              })}
            </div>
          </Card>
        </div>

        {/* Bottom navigation */}
        <div className="space-y-2 pb-2">
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              disabled={busy || isFirst}
              onClick={() => jumpToQuestion(state.questionNumber - 1)}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Previous
            </Button>
            <Button
              disabled={!selected}
              loading={busy}
              onClick={() => saveAnswerAndGo(false)}
            >
              {isLast ? 'Save and review' : 'Save and next'}
              {!isLast && <ChevronRight className="h-4 w-4" aria-hidden="true" />}
            </Button>
          </div>
          {!isLast && (
            <Button
              fullWidth
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => saveAnswerAndGo(true, state.questionNumber + 1)}
            >
              Skip for now
            </Button>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={finalizeExam}
        title="Submit your exam"
        description={`You answered ${state.answeredCount} of ${state.totalQuestions} questions (${state.unansweredCount} unanswered). You can cancel to go back and change or complete any question.`}
        confirmLabel="Submit exam"
        loading={busy}
      />
    </EmployeeShell>
  );
}
