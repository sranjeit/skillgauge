'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';

type OptionLetter = 'A' | 'B' | 'C' | 'D';

function formatElapsed(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export default function ExamPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [state, setState] = useState<any>(null);
  const [selected, setSelected] = useState<OptionLetter | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const offsetMsRef = useRef(0);

  const loadState = useCallback(async () => {
    const res = await fetch(`/api/exam/state?sessionId=${sessionId}`);
    const data = await res.json();
    if (!res.ok) { setError(data.error || 'Could not load exam'); return; }
    if (data.serverNow) {
      offsetMsRef.current = new Date(data.serverNow).getTime() - Date.now();
    }
    setState(data);
    setSelected(null);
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
    setBusy(true); setError(null);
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
      if (!res.ok) throw new Error(data.error || 'Failed to save answer');
      await loadState();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function finalizeExam() {
    setBusy(true); setError(null);
    try {
      const res = await fetch('/api/exam/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ attemptId: state.attemptId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Submit failed');
      await loadState();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!state) return <main className="p-6 text-center text-sm text-slate-500">{error || 'Loading exam...'}</main>;

  if (state.phase === 'result') {
    const r = state.result;
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center p-6">
        <div className="space-y-4 rounded-xl border bg-white p-6 text-center shadow-sm">
          <h1 className="text-xl font-bold text-navy">{state.examName}</h1>
          <div className={`inline-block rounded-full px-4 py-1 text-sm font-bold ${r.isPassed ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>
            {r.isPassed ? 'PASS — CLEARED' : 'FAIL'}
          </div>
          <div className="text-5xl font-bold text-navy">{r.scorePercentage}%</div>
          <div className="text-xs text-slate-500">Passing requirement: {r.passingPercentage}%</div>
          <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 text-xs">
            <div><div className="text-lg font-bold text-emerald-700">{r.scoreCorrect}</div>Correct</div>
            <div><div className="text-lg font-bold text-red-700">{r.scoreWrong}</div>Wrong</div>
            <div><div className="text-lg font-bold text-slate-600">{r.scoreUnanswered}</div>Unanswered</div>
          </div>
          <div className="text-xs text-slate-600">
            Previous best: <strong>{r.previousBest !== null ? `${r.previousBest}%` : 'First attempt'}</strong>
          </div>
          {!r.isPassed && r.cooldownEndsAt && (
            <div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
              Next retake available after: <strong>{new Date(r.cooldownEndsAt).toLocaleString('en-IN')}</strong>
            </div>
          )}
          <Link href="/employee/dashboard" className="block w-full rounded-lg bg-navy py-3 text-sm font-semibold text-white">
            View My Dashboard
          </Link>
        </div>
      </main>
    );
  }

  if (state.phase === 'confirm_submit') {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center p-6">
        <div className="space-y-4 rounded-xl border bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{state.examName}</span>
            <span className="font-mono font-semibold">{formatElapsed(elapsedSec)}</span>
          </div>
          <h1 className="text-xl font-bold text-navy">Ready to Submit?</h1>
          {error && <div className="rounded bg-red-50 p-2 text-sm text-red-700">{error}</div>}
          <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-4 text-center text-sm">
            <div><div className="text-2xl font-bold text-emerald-700">{state.answeredCount}</div>Answered</div>
            <div><div className="text-2xl font-bold text-slate-600">{state.unansweredCount}</div>Unanswered</div>
          </div>
          <button onClick={finalizeExam} disabled={busy} className="w-full rounded-lg bg-emerald-700 py-3.5 text-base font-semibold text-white disabled:opacity-50">
            {busy ? 'Submitting...' : 'Submit Exam'}
          </button>
        </div>
      </main>
    );
  }

  if (state.phase !== 'question') {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center p-6 text-center">
        <p className="text-sm text-slate-600">Session status: <strong>{state.phase}</strong></p>
        <Link href="/join" className="mt-4 text-sm font-medium text-navy underline">Return to Join</Link>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-between p-5">
      <div className="space-y-5">
        <div className="flex items-center justify-between border-b pb-3 text-xs">
          <span className="font-semibold text-navy">Question {state.questionNumber} of {state.totalQuestions}</span>
          <span className="rounded bg-slate-100 px-2 py-1 font-mono font-semibold text-slate-800">{formatElapsed(elapsedSec)}</span>
        </div>

        {error && <div className="rounded bg-red-50 p-2 text-sm text-red-700">{error}</div>}

        <h2 className="text-lg font-semibold leading-snug text-slate-900">{state.question.text}</h2>

        <div className="space-y-3">
          {(['A', 'B', 'C', 'D'] as OptionLetter[]).map((letter) => (
            <button
              key={letter}
              type="button"
              onClick={() => setSelected(letter)}
              className={`w-full rounded-xl border-2 p-4 text-left text-base transition ${
                selected === letter ? 'border-navy bg-navy/5 font-semibold text-navy' : 'border-slate-200 bg-white text-slate-800'
              }`}
            >
              <span className="mr-3 inline-block font-bold">{letter}.</span>
              {state.question.options[letter]}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6 space-y-2 pb-2">
        <button
          onClick={() => submitAnswer(false)}
          disabled={busy || !selected}
          className="w-full rounded-xl bg-navy py-4 text-base font-semibold text-white disabled:opacity-40"
        >
          {busy ? 'Saving...' : 'Submit & Next'}
        </button>
        {state.allowSkip && (
          <button
            onClick={() => submitAnswer(true)}
            disabled={busy}
            className="w-full rounded-xl border py-3 text-sm text-slate-600"
          >
            Skip Question
          </button>
        )}
      </div>
    </main>
  );
}
