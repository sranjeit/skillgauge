'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { EmployeeShell } from '@/components/shell/EmployeeShell';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Pill } from '@/components/ui/Pill';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { ErrorState, Skeleton } from '@/components/ui/States';
import { formatDateIST, formatElapsed } from '@/lib/format';

type OptionLetter = 'A' | 'B' | 'C' | 'D';

export default function ExamPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [state, setState] = useState<any>(null);
  const [selected, setSelected] = useState<OptionLetter | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const offsetMsRef = useRef(0);

  const loadState = useCallback(async () => {
    try {
      const res = await fetch(`/api/exam/state?sessionId=${sessionId}`);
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
      setSelected(null);
    } catch {
      setLoadError('Connection issue. Check your network and try again.');
    }
  }, [sessionId]);

  useEffect(() => {
    loadState();
    const hb = setInterval(loadState, 10000);
    return () => clearInterval(hb);
  }, [loadState]);

  useEffect(() => {
    if (!state?.startedAt || !['question', 'confirm_submit'].includes(state.phase)) return;
    const startMs = new Date(state.startedAt).getTime();
    const tick = () => {
      const nowServer = Date.now() + offsetMsRef.current;
      setElapsedSec((nowServer - startMs) / 1000);
      if (state.endsAt && nowServer >= new Date(state.endsAt).getTime()) {
        loadState();
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [state?.startedAt, state?.endsAt, state?.phase, loadState]);

  async function submitAnswer(isSkipped: boolean) {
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
      await loadState();
    } catch (e: any) {
      setError(e.message || 'Could not save your answer. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function finalizeExam() {
    setBusy(true);
    setError(null);
    try {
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
          <ErrorState title="Could not load exam" description={loadError} onRetry={loadState} />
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

  if (state.phase === 'confirm_submit') {
    return (
      <EmployeeShell>
        <div className="py-6">
          <Card className="space-y-5">
            <div className="flex items-center justify-between text-caption text-slate-500">
              <span className="font-medium text-slate-700">{state.examName}</span>
              <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono font-semibold tabular-nums text-slate-800">
                {formatElapsed(elapsedSec)}
              </span>
            </div>
            <div className="space-y-1">
              <h1 className="text-section text-slate-900">Ready to submit</h1>
              <p className="text-body-desktop text-slate-500">
                Review your progress before finishing. You cannot change answers after submitting.
              </p>
            </div>
            {error && (
              <div role="alert" className="rounded-xl bg-red-50 px-3 py-2.5 text-body-desktop text-red-700 ring-1 ring-red-200">
                {error}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-center">
              <div>
                <div className="text-2xl font-semibold tabular-nums text-emerald-700">{state.answeredCount}</div>
                <div className="text-caption text-slate-500">Answered</div>
              </div>
              <div>
                <div className="text-2xl font-semibold tabular-nums text-slate-700">{state.unansweredCount}</div>
                <div className="text-caption text-slate-500">Unanswered</div>
              </div>
            </div>
            <Button fullWidth onClick={() => setConfirmOpen(true)} loading={busy}>
              Submit exam
            </Button>
          </Card>
        </div>
        <ConfirmDialog
          open={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          onConfirm={finalizeExam}
          title="Submit your exam"
          description={`You answered ${state.answeredCount} questions with ${state.unansweredCount} unanswered. Once submitted, your score is final.`}
          confirmLabel="Submit now"
          loading={busy}
        />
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

  const progressPct = Math.round((state.questionNumber / Math.max(1, state.totalQuestions)) * 100);

  return (
    <EmployeeShell>
      <div className="flex min-h-[calc(100vh-2rem)] flex-col justify-between gap-6">
        <div className="space-y-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-caption">
              <span className="font-semibold tabular-nums text-navy">
                Question {state.questionNumber} of {state.totalQuestions}
              </span>
              <span className="rounded-lg bg-slate-200/80 px-2.5 py-1 font-mono font-semibold tabular-nums text-slate-800">
                {formatElapsed(elapsedSec)}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div className="h-full rounded-full bg-navy transition-all duration-200" style={{ width: `${progressPct}%` }} />
            </div>
          </div>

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

        <div className="space-y-2 pb-2">
          <Button fullWidth onClick={() => submitAnswer(false)} disabled={!selected} loading={busy}>
            Submit and next
          </Button>
          {state.allowSkip && (
            <Button fullWidth variant="secondary" onClick={() => submitAnswer(true)} disabled={busy}>
              Skip question
            </Button>
          )}
        </div>
      </div>
    </EmployeeShell>
  );
}
