'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudOff,
  Eraser,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { EmployeeShell } from '@/components/shell/EmployeeShell';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Pill } from '@/components/ui/Pill';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { ErrorState, Skeleton } from '@/components/ui/States';
import { formatDateIST, formatElapsed } from '@/lib/format';
import { getScoreRating } from '@/lib/exam';
import { getCountdownBand } from '@/lib/sound';
import { useScreenWakeLock } from '@/lib/useWakeLock';

type OptionLetter = 'A' | 'B' | 'C' | 'D';
type SaveStatus = 'idle' | 'saving' | 'saved' | 'offline' | 'sync_pending' | 'sync_failed';

interface QuestionNavItem {
  order: number;
  status: 'answered' | 'answered_marked' | 'marked' | 'skipped' | 'unanswered';
  isMarkedForReview?: boolean;
}

interface PendingMutation {
  attemptId: string;
  attemptQuestionId: string;
  selectedOption: OptionLetter | null;
  isSkipped: boolean;
  isMarkedForReview?: boolean;
  clearResponse?: boolean;
  clientVersion: number;
  requestId: string;
}

function makeRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function queueStorageKey(attemptId: string) {
  return `sg_pending_answers_${attemptId}`;
}

function readQueue(attemptId: string): Record<string, PendingMutation> {
  try {
    const raw = localStorage.getItem(queueStorageKey(attemptId));
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeQueue(attemptId: string, q: Record<string, PendingMutation>) {
  try {
    if (Object.keys(q).length === 0) localStorage.removeItem(queueStorageKey(attemptId));
    else localStorage.setItem(queueStorageKey(attemptId), JSON.stringify(q));
  } catch {
    // Ignore storage quota errors
  }
}

export default function ExamPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [state, setState] = useState<any>(null);
  const [currentOrder, setCurrentOrder] = useState<number | null>(null);
  const [selected, setSelected] = useState<OptionLetter | null>(null);
  const [marked, setMarked] = useState(false);
  const [visitedOrders, setVisitedOrders] = useState<Set<number>>(new Set());
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [pendingCount, setPendingCount] = useState(0);
  const [isOnline, setIsOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const [timedOut, setTimedOut] = useState(false);

  // Keep employee phone screen awake while waiting for exam start or answering questions
  useScreenWakeLock(
    state?.phase === 'waiting' || state?.phase === 'rules' || (state?.phase === 'question' && !timedOut),
  );

  const offsetMsRef = useRef(0);
  const currentOrderRef = useRef<number | null>(null);
  const attemptIdRef = useRef<string | null>(null);
  const hasStateRef = useRef(false);
  const phaseRef = useRef<string | null>(null);
  const loadSeqRef = useRef(0);
  const flushingRef = useRef(false);
  const versionCounterRef = useRef<number>(Date.now());

  const nextClientVersion = () => {
    const now = Date.now();
    versionCounterRef.current = Math.max(versionCounterRef.current + 1, now);
    return versionCounterRef.current;
  };

  const syncPendingCount = useCallback((attemptId: string) => {
    const count = Object.keys(readQueue(attemptId)).length;
    setPendingCount(count);
    return count;
  }, []);

  const flushQueue = useCallback(async (attemptId: string): Promise<boolean> => {
    if (flushingRef.current) return false;
    const queue = readQueue(attemptId);
    const items = Object.values(queue);
    if (items.length === 0) {
      setPendingCount(0);
      return true;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsOnline(false);
      setSaveStatus('offline');
      setPendingCount(items.length);
      return false;
    }

    flushingRef.current = true;
    setSaveStatus('saving');
    let allSucceeded = true;

    try {
      const updatedQueue = { ...queue };
      for (const item of items) {
        try {
          const res = await fetch('/api/exam/answer', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(item),
          });
          if (res.ok) {
            // Only remove if no newer mutation replaced this question while in-flight
            const latest = readQueue(attemptId)[item.attemptQuestionId];
            if (!latest || latest.clientVersion <= item.clientVersion) {
              delete updatedQueue[item.attemptQuestionId];
            }
          } else {
            allSucceeded = false;
          }
        } catch {
          allSucceeded = false;
        }
      }
      writeQueue(attemptId, updatedQueue);
      const remaining = Object.keys(updatedQueue).length;
      setPendingCount(remaining);
      if (remaining === 0) {
        setSaveStatus('saved');
      } else {
        setSaveStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'sync_failed');
      }
      return allSucceeded && remaining === 0;
    } finally {
      flushingRef.current = false;
    }
  }, []);

  const loadState = useCallback(
    async (targetQ?: number, preserveSelection = false) => {
      const seq = ++loadSeqRef.current;
      if (targetQ !== undefined) {
        currentOrderRef.current = targetQ;
      }
      try {
        if (attemptIdRef.current && Object.keys(readQueue(attemptIdRef.current)).length > 0) {
          await flushQueue(attemptIdRef.current);
        }
        const qNum = targetQ ?? currentOrderRef.current;
        const qs = qNum ? `&q=${qNum}` : '';
        const res = await fetch(`/api/exam/state?sessionId=${sessionId}${qs}`, { cache: 'no-store' });
        const data = await res.json();

        // Ignore stale responses if a newer navigation/load started while this request was in flight
        if (seq !== loadSeqRef.current) return;

        if (!res.ok) {
          setLoadError(data.error || 'Could not load your exam.');
          return;
        }
        setLoadError(null);
        setIsOnline(true);
        if (data.serverNow) {
          offsetMsRef.current = new Date(data.serverNow).getTime() - Date.now();
        }
        const prevPhase = phaseRef.current;
        phaseRef.current = data.phase || null;
        hasStateRef.current = true;
        setState(data);
        if (data.phase !== 'question') {
          setTimedOut(false);
          setConfirmOpen(false);
        }
        if (data.phase === 'question') {
          attemptIdRef.current = data.attemptId;
          currentOrderRef.current = data.questionNumber;
          setCurrentOrder(data.questionNumber);
          setVisitedOrders((prev) => {
            if (prev.has(data.questionNumber)) return prev;
            const next = new Set(prev);
            next.add(data.questionNumber);
            return next;
          });

          const q = readQueue(data.attemptId);
          const pendingForCurrent = q[data.question.attemptQuestionId];
          setPendingCount(Object.keys(q).length);

          if (!preserveSelection || prevPhase !== 'question') {
            if (pendingForCurrent) {
              setSelected(pendingForCurrent.selectedOption);
              setMarked(Boolean(pendingForCurrent.isMarkedForReview));
              setSaveStatus('sync_pending');
            } else {
              setSelected(data.question?.selectedOption || null);
              setMarked(Boolean(data.question?.isMarkedForReview));
            }
          }
        }
      } catch {
        if (seq !== loadSeqRef.current) return;
        setIsOnline(false);
        setSaveStatus('offline');
        if (!hasStateRef.current) {
          setLoadError('Connection issue. Check your network and try again.');
        }
      }
    },
    [sessionId, flushQueue],
  );

  // Initial load & 10s reconciliation heartbeat
  useEffect(() => {
    loadState();
    const hb = setInterval(() => loadState(undefined, true), 10000);
    return () => clearInterval(hb);
  }, [loadState]);

  // Faster 3s poll while waiting for approval or exam start
  useEffect(() => {
    if (state?.phase !== 'waiting' && state?.phase !== 'rules') return;
    const t = setInterval(() => loadState(undefined, true), 3000);
    return () => clearInterval(t);
  }, [state?.phase, loadState]);

  // Online / Offline listeners + automatic reconnect sync
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOnline(navigator.onLine);
    const onOnline = async () => {
      setIsOnline(true);
      if (attemptIdRef.current) {
        await flushQueue(attemptIdRef.current);
      }
      await loadState(undefined, true);
    };
    const onOffline = () => {
      setIsOnline(false);
      setSaveStatus('offline');
    };
    const onVisibility = () => {
      // Returning from a phone call or app switch: safely refresh remaining time & state without terminating
      if (document.visibilityState === 'visible') {
        loadState(undefined, true);
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [flushQueue, loadState]);

  // Warn before accidental refresh / tab close / back navigation while exam is in progress
  useEffect(() => {
    if (state?.phase !== 'question') return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.history.pushState(null, '', window.location.href);
    const onPopState = () => {
      window.history.pushState(null, '', window.location.href);
      setError('Use the question navigator or Finish button while your exam is in progress.');
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('popstate', onPopState);
    };
  }, [state?.phase]);

  // Server-authoritative countdown timer
  useEffect(() => {
    if (!state?.endsAt || state.phase !== 'question') return;
    const endMs = new Date(state.endsAt).getTime();
    let expiredTriggered = false;
    const tick = () => {
      const nowServer = Date.now() + offsetMsRef.current;
      const rem = Math.max(0, Math.ceil((endMs - nowServer) / 1000));
      setRemainingSec(rem);
      if (rem <= 0) {
        setConfirmOpen(false);
        setTimedOut(true);
        if (!expiredTriggered) {
          expiredTriggered = true;
          loadState();
        }
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [state?.endsAt, state?.phase, loadState]);

  // Once timed out, poll rapidly until server auto-submit finalizes the result screen
  useEffect(() => {
    if (!timedOut || state?.phase !== 'question') return;
    const t = setInterval(() => {
      loadState();
    }, 1500);
    return () => clearInterval(t);
  }, [timedOut, state?.phase, loadState]);

  const persistMutation = useCallback(
    async (mutation: Omit<PendingMutation, 'clientVersion' | 'requestId'>): Promise<boolean> => {
      const full: PendingMutation = {
        ...mutation,
        clientVersion: nextClientVersion(),
        requestId: makeRequestId(),
      };

      // Always write to local pending queue first so nothing is lost on sudden disconnect/close
      const q = readQueue(full.attemptId);
      q[full.attemptQuestionId] = full;
      writeQueue(full.attemptId, q);
      setPendingCount(Object.keys(q).length);

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsOnline(false);
        setSaveStatus('offline');
        return false;
      }

      setSaveStatus('saving');
      try {
        const res = await fetch('/api/exam/answer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(full),
        });
        const data = await res.json();
        if (!res.ok) {
          const msg = String(data.error || '');
          if (msg.toLowerCase().includes('expired') || msg.toLowerCase().includes('no longer in progress')) {
            setConfirmOpen(false);
            setTimedOut(true);
            loadState();
            return false;
          }
          setSaveStatus('sync_failed');
          setError(data.error || 'Could not save your answer.');
          return false;
        }
        // Remove from pending queue if still the latest version
        const latestQueue = readQueue(full.attemptId);
        if (
          latestQueue[full.attemptQuestionId] &&
          latestQueue[full.attemptQuestionId].clientVersion <= full.clientVersion
        ) {
          delete latestQueue[full.attemptQuestionId];
          writeQueue(full.attemptId, latestQueue);
        }
        const rem = syncPendingCount(full.attemptId);
        setSaveStatus(rem === 0 ? 'saved' : 'sync_pending');
        setError(null);
        return true;
      } catch {
        setIsOnline(false);
        setSaveStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'sync_pending');
        return false;
      }
    },
    [syncPendingCount, loadState],
  );

  // Auto-save immediately on option selection
  async function handleSelectOption(letter: OptionLetter) {
    if (!state?.question) return;
    const questionOrder = state.questionNumber;
    setSelected(letter);
    setError(null);
    const ok = await persistMutation({
      attemptId: state.attemptId,
      attemptQuestionId: state.question.attemptQuestionId,
      selectedOption: letter,
      isSkipped: false,
      isMarkedForReview: marked,
    });
    if (ok && currentOrderRef.current === questionOrder) {
      await loadState(questionOrder, true);
    }
  }

  async function handleToggleMarkForReview() {
    if (!state?.question) return;
    const questionOrder = state.questionNumber;
    const nextMarked = !marked;
    setMarked(nextMarked);
    setError(null);
    const ok = await persistMutation({
      attemptId: state.attemptId,
      attemptQuestionId: state.question.attemptQuestionId,
      selectedOption: selected,
      isSkipped: !selected,
      isMarkedForReview: nextMarked,
    });
    if (ok && currentOrderRef.current === questionOrder) {
      await loadState(questionOrder, true);
    }
  }

  async function handleClearResponse() {
    if (!state?.question || !selected) return;
    const questionOrder = state.questionNumber;
    setSelected(null);
    setError(null);
    const ok = await persistMutation({
      attemptId: state.attemptId,
      attemptQuestionId: state.question.attemptQuestionId,
      selectedOption: null,
      isSkipped: false,
      isMarkedForReview: marked,
      clearResponse: true,
    });
    if (ok && currentOrderRef.current === questionOrder) {
      await loadState(questionOrder, true);
    }
  }

  async function saveAnswerAndGo(isSkipped: boolean, nextOrder?: number) {
    if (!state?.question) return;
    if (!isSkipped && !selected) return;
    setBusy(true);
    setError(null);
    try {
      await persistMutation({
        attemptId: state.attemptId,
        attemptQuestionId: state.question.attemptQuestionId,
        selectedOption: isSkipped ? null : selected,
        isSkipped,
        isMarkedForReview: marked,
      });

      const isLast = state.questionNumber >= state.totalQuestions;
      if (nextOrder) {
        await loadState(nextOrder, false);
      } else if (!isLast) {
        await loadState(state.questionNumber + 1, false);
      } else {
        await loadState(state.questionNumber, false);
        setConfirmOpen(true);
      }
    } finally {
      setBusy(false);
    }
  }

  async function jumpToQuestion(order: number) {
    if (busy || order === currentOrder) return;
    setError(null);
    setBusy(true);
    try {
      await loadState(order, false);
    } finally {
      setBusy(false);
    }
  }

  async function finalizeExam() {
    setBusy(true);
    setError(null);
    try {
      if (state?.attemptId) {
        const flushed = await flushQueue(state.attemptId);
        if (!flushed) {
          setError('Some answers are still syncing. Check your connection and retry before submitting.');
          return;
        }
      }
      const res = await fetch('/api/exam/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ attemptId: state.attemptId }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = String(data.error || '');
        if (msg.toLowerCase().includes('expired') || msg.toLowerCase().includes('no longer in progress')) {
          setConfirmOpen(false);
          setTimedOut(true);
          await loadState();
          return;
        }
        throw new Error(data.error || 'Could not submit your exam.');
      }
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
                <Pill status={getScoreRating(r.scorePercentage).status} />
                {r.isPassed && <Pill status="cleared" />}
              </div>
            </div>
            <div>
              <div className="text-5xl font-bold tabular-nums text-navy">{r.scorePercentage}%</div>
              <p className="mt-1 text-caption text-slate-500">Target score: {r.passingPercentage}%</p>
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

  if (state.phase === 'waiting' || state.phase === 'rules') {
    const isApproved = state.phase === 'rules';
    return (
      <EmployeeShell showBottomNav>
        <div className="my-auto space-y-5 py-4">
          <div className="text-center space-y-2">
            <Pill status={isApproved ? 'approved' : 'waiting'} label={isApproved ? 'Approved · Ready' : 'Waiting for approval'} />
            <h1 className="text-2xl font-bold text-slate-900">{state.examName}</h1>
            <p className="text-sm text-slate-500">
              {isApproved
                ? 'You are approved! Keep this screen open — your exam will begin automatically when the Coordinator starts.'
                : 'Your examination participation is awaiting approval. Please wait.'}
            </p>
          </div>
          {isApproved ? (
            <Card className="rounded-2xl p-5">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">Before you start</h2>
              <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700">
                <li>Keep your phone on silent.</li>
                <li>Answer on your own without looking at other screens.</li>
                <li>Your answers save automatically and sync if your network drops.</li>
                <li>The timer starts automatically when the Coordinator begins the exam.</li>
              </ol>
            </Card>
          ) : (
            <Card className="flex items-center gap-3 rounded-2xl bg-amber-50/70 p-4 text-sm text-amber-950 ring-1 ring-amber-200">
              <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-amber-600" aria-hidden="true" />
              <span>This screen refreshes automatically as soon as you are approved.</span>
            </Card>
          )}
          <div className="space-y-2">
            <Button variant="secondary" fullWidth onClick={() => loadState()}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Refresh status
            </Button>
            <Link href="/employee/exams" className="block">
              <Button variant="ghost" fullWidth>Back to Exams</Button>
            </Link>
          </div>
        </div>
      </EmployeeShell>
    );
  }

  if (state.phase === 'question' && timedOut) {
    return (
      <EmployeeShell>
        <div className="my-auto py-10">
          <Card className="space-y-4 rounded-2xl p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-800">
              <Clock className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h1 className="text-xl font-semibold text-slate-900">Time is up</h1>
              <p className="text-sm text-slate-600">
                Your examination has ended and your saved answers are being submitted automatically.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 text-xs font-medium text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-navy" aria-hidden="true" />
              <span>Loading your result…</span>
            </div>
            <Button variant="secondary" fullWidth onClick={() => loadState()}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Check result now
            </Button>
          </Card>
        </div>
      </EmployeeShell>
    );
  }

  if (state.phase !== 'question') {
    return (
      <EmployeeShell showBottomNav>
        <div className="py-10 text-center space-y-4">
          <Card className="space-y-3 rounded-2xl p-6">
            <Pill status={state.phase === 'rejected' ? 'rejected' : 'cancelled'} />
            <h1 className="text-lg font-semibold text-slate-900">{state.examName || 'Examination'}</h1>
            <p className="text-sm text-slate-600">
              {state.phase === 'rejected'
                ? `You were not approved for this session${state.rejectionReason ? `: ${state.rejectionReason}` : '.'}`
                : state.phase === 'cancelled'
                  ? 'This examination session was cancelled.'
                  : 'You are not included in this active session.'}
            </p>
            <Link href="/employee/exams" className="block pt-2">
              <Button variant="secondary" fullWidth>Back to Exams</Button>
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
  const markedCount = Number(state.markedCount || 0);

  const renderSaveBadge = () => {
    if (!isOnline || saveStatus === 'offline') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-medium text-amber-900 ring-1 ring-amber-300">
          <CloudOff className="h-3 w-3" aria-hidden="true" />
          Offline{pendingCount > 0 ? ` · ${pendingCount} pending` : ''}
        </span>
      );
    }
    if (saveStatus === 'saving') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-medium text-sky-900 ring-1 ring-sky-200">
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
          Saving…
        </span>
      );
    }
    if (saveStatus === 'sync_pending' || pendingCount > 0) {
      return (
        <button
          type="button"
          onClick={() => state.attemptId && flushQueue(state.attemptId)}
          className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-900 ring-1 ring-amber-300"
        >
          <RefreshCw className="h-3 w-3" aria-hidden="true" />
          Sync pending ({pendingCount})
        </button>
      );
    }
    if (saveStatus === 'sync_failed') {
      return (
        <button
          type="button"
          onClick={() => state.attemptId && flushQueue(state.attemptId)}
          className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-medium text-red-800 ring-1 ring-red-300"
        >
          <RefreshCw className="h-3 w-3" aria-hidden="true" />
          Sync failed · Retry
        </button>
      );
    }
    if (saveStatus === 'saved') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 ring-1 ring-emerald-200">
          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
          Saved
        </span>
      );
    }
    return null;
  };

  return (
    <EmployeeShell>
      <div className="flex min-h-[calc(100vh-2rem)] flex-col justify-between gap-4">
        <div className="space-y-3.5">
          {/* Exam title & save status */}
          <div className="flex items-center justify-between gap-2">
            <div className="truncate text-xs font-semibold text-slate-600">{state.examName}</div>
            {renderSaveBadge()}
          </div>

          {/* Header with countdown timer & finish button */}
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-caption font-semibold tabular-nums text-navy">
                Question {state.questionNumber} of {state.totalQuestions}
              </div>
              <div className="text-xs text-slate-500 tabular-nums">
                {state.answeredCount} answered · {state.unansweredCount} remaining
                {markedCount > 0 ? ` · ${markedCount} marked` : ''}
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
                Submit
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
              <span>Less than 5 minutes remaining. Review any marked or unanswered questions.</span>
            </div>
          )}

          {/* 5-state Question Palette */}
          {navItems.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Question navigator">
                {navItems.map((item) => {
                  const isCurrent = item.order === state.questionNumber;
                  const wasVisited = visitedOrders.has(item.order);
                  const visualState =
                    item.status === 'answered_marked'
                      ? 'answered_marked'
                      : item.status === 'answered'
                        ? 'answered'
                        : item.status === 'marked'
                          ? 'marked'
                          : item.status === 'skipped' || wasVisited
                            ? 'unanswered'
                            : 'not_visited';

                  const base =
                    visualState === 'answered_marked'
                      ? 'bg-emerald-600 text-white ring-2 ring-purple-500'
                      : visualState === 'answered'
                        ? 'bg-emerald-600 text-white'
                        : visualState === 'marked'
                          ? 'bg-purple-600 text-white'
                          : visualState === 'unanswered'
                            ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-300'
                            : 'bg-white text-slate-700 ring-1 ring-slate-200';

                  return (
                    <button
                      key={item.order}
                      type="button"
                      disabled={busy}
                      onClick={() => jumpToQuestion(item.order)}
                      aria-label={`Question ${item.order}, ${visualState.replace('_', ' ')}`}
                      aria-current={isCurrent ? 'step' : undefined}
                      className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-semibold tabular-nums transition-all ${base} ${
                        isCurrent ? 'ring-2 ring-navy ring-offset-1' : ''
                      }`}
                    >
                      {item.order}
                      {visualState === 'answered_marked' && (
                        <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-purple-400 ring-1 ring-white" />
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-500">
                <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-white ring-1 ring-slate-300" />Not visited</span>
                <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-amber-200" />Unanswered</span>
                <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-emerald-600" />Answered</span>
                <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-purple-600" />Marked</span>
                <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-emerald-600 ring-1 ring-purple-500" />Answered &amp; marked</span>
              </div>
            </div>
          )}

          {error && (
            <div role="alert" className="rounded-xl bg-red-50 px-3 py-2.5 text-body-desktop text-red-700 ring-1 ring-red-200">
              {error}
            </div>
          )}

          <Card className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <h1 className="text-card leading-snug text-slate-900">{state.question.text}</h1>
              {marked && (
                <span className="shrink-0 rounded-full bg-purple-100 px-2 py-0.5 text-[11px] font-medium text-purple-800">
                  Marked
                </span>
              )}
            </div>
            <div className="space-y-2.5" role="radiogroup" aria-label="Answer options">
              {(['A', 'B', 'C', 'D'] as OptionLetter[]).map((letter) => {
                const isSelected = selected === letter;
                return (
                  <button
                    key={letter}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => handleSelectOption(letter)}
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

            {/* Mark for Review & Clear Response actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <Button
                type="button"
                variant={marked ? 'primary' : 'secondary'}
                size="sm"
                onClick={handleToggleMarkForReview}
                disabled={busy}
              >
                <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                {marked ? 'Marked for review' : 'Mark for review'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleClearResponse}
                disabled={busy || !selected}
              >
                <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                Clear response
              </Button>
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
            {isLast ? (
              <Button loading={busy} onClick={() => setConfirmOpen(true)}>
                Review &amp; submit
              </Button>
            ) : (
              <Button
                loading={busy}
                onClick={() =>
                  selected
                    ? saveAnswerAndGo(false, state.questionNumber + 1)
                    : jumpToQuestion(state.questionNumber + 1)
                }
              >
                Next
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={finalizeExam}
        title="Submit examination"
        description={`Total: ${state.totalQuestions} · Answered: ${state.answeredCount} · Unanswered: ${state.unansweredCount} · Marked for review: ${markedCount} · Time left: ${remainingSec !== null ? formatElapsed(remainingSec) : '--:--'}.${pendingCount > 0 ? ` (${pendingCount} answer(s) will be synced first.)` : ''} Confirm final submission?`}
        confirmLabel="Confirm submit"
        loading={busy}
      />
    </EmployeeShell>
  );
}
