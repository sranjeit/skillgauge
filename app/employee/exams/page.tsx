'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, BookOpen, CalendarClock, CheckCircle2, Clock, QrCode, RotateCcw } from 'lucide-react';
import { EmployeeShell } from '@/components/shell/EmployeeShell';
import { Card } from '@/components/ui/Card';
import { Pill } from '@/components/ui/Pill';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { QrScanner, type QrScanResult } from '@/components/ui/QrScanner';
import { useToast } from '@/components/ui/Toast';
import { formatDateIST, formatDateTimeIST } from '@/lib/format';
import { getScoreRating } from '@/lib/exam';

export default function EmployeeExamsPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [sessionCode, setSessionCode] = useState('');
  const [joinBusy, setJoinBusy] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [cooldownBlock, setCooldownBlock] = useState<{
    examId: string;
    examName: string;
    cooldownEndsAt: string;
  } | null>(null);
  const [pendingCooldownExamIds, setPendingCooldownExamIds] = useState<Set<string>>(new Set());
  const [resetBusyExamId, setResetBusyExamId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [res, reqRes] = await Promise.all([
        fetch('/api/employee/dashboard'),
        fetch('/api/employee/requests'),
      ]);
      if (res.status === 401) {
        router.replace('/employee/login');
        return;
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Couldn't load exams.");
      setData(json);
      if (reqRes.ok) {
        const reqJson = await reqRes.json();
        const pendingIds = new Set<string>(
          (reqJson.requests || [])
            .filter((r: any) => r.request_type === 'cooldown_reset' && r.status === 'pending' && r.exam_id)
            .map((r: any) => r.exam_id),
        );
        setPendingCooldownExamIds(pendingIds);
      }
    } catch (e: any) {
      setError(e.message || "Couldn't load exams.");
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  async function requestCooldownReset(examId: string, examName: string) {
    setResetBusyExamId(examId);
    try {
      const res = await fetch('/api/employee/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'cooldown_reset', examId }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast(json.error || 'Could not submit cooldown reset request.', 'error');
        return;
      }
      setPendingCooldownExamIds((prev) => new Set(prev).add(examId));
      toast(`Cooldown reset requested for ${examName}. Your Coordinator can approve it live.`, 'success');
    } catch {
      toast('Connection issue. Please try again.', 'error');
    } finally {
      setResetBusyExamId(null);
    }
  }

  async function joinWithTokenOrCode(qrToken: string, code: string) {
    setJoinBusy(true);
    setJoinError(null);
    setCooldownBlock(null);
    try {
      const res = await fetch('/api/join/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          qrToken,
          sessionCode: code.trim().toUpperCase(),
          useSession: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (json.code === 'COOLDOWN_BLOCKED' && json.examId) {
          setCooldownBlock({
            examId: json.examId,
            examName: json.examName || 'this exam',
            cooldownEndsAt: json.cooldownEndsAt,
          });
        } else {
          setJoinError(json.error || "Couldn't join this session. Check the code and try again.");
        }
        return;
      }
      if (json.sessionId) {
        router.push(`/exam/${json.sessionId}`);
      }
    } catch {
      setJoinError("Couldn't reach the server. Check your connection.");
    } finally {
      setJoinBusy(false);
    }
  }

  function handleCodeSubmit(e: FormEvent) {
    e.preventDefault();
    const clean = sessionCode.trim().toUpperCase();
    if (clean.length < 6) {
      setJoinError('Enter the 6-character session code shown on the screen.');
      return;
    }
    joinWithTokenOrCode('', clean);
  }

  return (
    <EmployeeShell showBottomNav>
      {error ? (
        <ErrorState title="Couldn't load exams" description={error} onRetry={load} />
      ) : !data ? (
        <div className="space-y-4">
          <Skeleton className="h-44 w-full rounded-3xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
        </div>
      ) : (
        <div className="space-y-5">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Exams</h1>
            <p className="text-xs text-slate-500">Scan a live session QR code or review your exam history.</p>
          </div>

          {/* Active Exam Banner */}
          {data.activeExam && (
            <div className="rounded-3xl bg-gradient-to-r from-sky-600 to-navy p-4 text-white shadow-md">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-300" aria-hidden="true" />
                    {data.activeExam.session_status === 'in_progress' ? 'Exam in progress' : 'Joined · Waiting room'}
                  </div>
                  <div className="truncate text-base font-semibold">{data.activeExam.exam_name}</div>
                  <div className="truncate text-xs text-sky-100">{data.activeExam.session_name}</div>
                </div>
                <Link href={`/exam/${data.activeExam.session_id}`} className="shrink-0">
                  <Button size="sm" className="bg-white text-navy hover:bg-sky-50">
                    {data.activeExam.session_status === 'in_progress' ? 'Resume' : 'Open'}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </Link>
              </div>
            </div>
          )}

          {/* Join Live Session Card (QR + 6-char code) */}
          <Card className="space-y-4 rounded-3xl p-5">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-navy/10 text-navy">
                <QrCode className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">Join a live session</h2>
                <p className="text-xs text-slate-500">
                  Signed in as <span className="font-medium text-slate-700">{data.employee.full_name}</span> ({data.employee.employee_code})
                </p>
              </div>
            </div>

            {cooldownBlock && (
              <div
                role="alert"
                className="space-y-3 rounded-2xl bg-amber-50 p-4 text-xs text-amber-950 ring-1 ring-amber-200"
              >
                <div className="flex items-start gap-2.5">
                  <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                  <div className="space-y-0.5">
                    <div className="font-semibold text-amber-950">Retake cooldown active</div>
                    <p className="leading-relaxed text-amber-900">
                      You can retake <strong>{cooldownBlock.examName}</strong> after{' '}
                      <strong>{formatDateTimeIST(cooldownBlock.cooldownEndsAt)}</strong>.
                    </p>
                  </div>
                </div>
                {pendingCooldownExamIds.has(cooldownBlock.examId) ? (
                  <div className="rounded-xl bg-white/80 px-3 py-2 text-center text-[11px] font-semibold text-amber-900 ring-1 ring-amber-200">
                    Cooldown reset requested · Waiting for Admin approval
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    fullWidth
                    loading={resetBusyExamId === cooldownBlock.examId}
                    onClick={() => requestCooldownReset(cooldownBlock.examId, cooldownBlock.examName)}
                    className="border border-amber-300 bg-white text-amber-950 hover:bg-amber-100/60"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Request cooldown reset from Admin
                  </Button>
                )}
              </div>
            )}

            {joinError && (
              <div role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs text-red-800 ring-1 ring-red-200">
                {joinError}
              </div>
            )}

            {scannerOpen ? (
              <QrScanner
                onClose={() => setScannerOpen(false)}
                onDetected={(res: QrScanResult) => {
                  setScannerOpen(false);
                  if (res.qrToken) {
                    joinWithTokenOrCode(res.qrToken, '');
                  } else if (res.sessionCode) {
                    setSessionCode(res.sessionCode);
                    joinWithTokenOrCode('', res.sessionCode);
                  }
                }}
              />
            ) : (
              <div className="space-y-3">
                <Button
                  type="button"
                  fullWidth
                  size="lg"
                  disabled={joinBusy}
                  onClick={() => {
                    setJoinError(null);
                    setScannerOpen(true);
                  }}
                >
                  <QrCode className="h-5 w-5" aria-hidden="true" />
                  Scan session QR code
                </Button>

                <div className="relative py-0.5">
                  <div className="absolute inset-0 flex items-center" aria-hidden="true">
                    <div className="w-full border-t border-slate-200" />
                  </div>
                  <div className="relative flex justify-center text-[11px]">
                    <span className="bg-white px-2.5 text-slate-400">or enter 6-character code</span>
                  </div>
                </div>

                <form onSubmit={handleCodeSubmit} className="flex items-end gap-2">
                  <div className="flex-1">
                    <Input
                      id="exams-session-code"
                      label="Session code"
                      maxLength={6}
                      value={sessionCode}
                      onChange={(e) => setSessionCode(e.target.value.toUpperCase())}
                      placeholder="ABC123"
                      className="font-mono tracking-widest uppercase"
                    />
                  </div>
                  <Button type="submit" variant="secondary" size="lg" loading={joinBusy}>
                    Join
                  </Button>
                </form>
              </div>
            )}
          </Card>

          {/* Pending / Available Exams */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Pending exams ({data.pendingExams.length})
              </h2>
            </div>
            {data.pendingExams.length === 0 ? (
              <EmptyState
                title="All caught up"
                description="No pending exams right now. Your Coordinator will announce the next session."
              />
            ) : (
              <div className="space-y-2.5">
                {data.pendingExams.map((p: any) => {
                  const hasRequested = pendingCooldownExamIds.has(p.exam_id);
                  return (
                    <Card key={p.exam_id} className="space-y-3 rounded-2xl p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                            <BookOpen className="h-4 w-4" aria-hidden="true" />
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold text-slate-900">{p.exam_name}</div>
                            <div className="text-xs text-slate-500">Target score {p.passing_percentage}%</div>
                          </div>
                        </div>
                        {p.cooldown_ends_at ? (
                          <Pill status="cooldown" label={`Retake ${formatDateIST(p.cooldown_ends_at)}`} />
                        ) : (
                          <Pill status="pending" />
                        )}
                      </div>

                      {p.cooldown_ends_at && (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                          <span className="text-[11px] text-slate-500">
                            Cooldown ends {formatDateTimeIST(p.cooldown_ends_at)}
                          </span>
                          {hasRequested ? (
                            <Pill status="pending_approval" label="Reset requested" />
                          ) : (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              loading={resetBusyExamId === p.exam_id}
                              onClick={() => requestCooldownReset(p.exam_id, p.exam_name)}
                            >
                              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                              Request reset
                            </Button>
                          )}
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            )}
          </section>

          {/* Completed / Past Attempts */}
          <section className="space-y-2.5">
            <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Completed history ({data.pastAttempts.length})
            </h2>
            {data.pastAttempts.length === 0 ? (
              <Card className="p-5 text-center text-xs text-slate-500">
                Completed exam results will appear here.
              </Card>
            ) : (
              <Card padding="none" className="divide-y divide-slate-100 overflow-hidden rounded-2xl">
                {data.pastAttempts.map((a: any) => {
                  const rating = getScoreRating(a.score_percentage);
                  const iconBoxCls =
                    rating.status === 'outstanding'
                      ? 'bg-emerald-50 text-emerald-700'
                      : rating.status === 'excellent'
                        ? 'bg-sky-50 text-sky-700'
                        : rating.status === 'good'
                          ? 'bg-amber-50 text-amber-800'
                          : 'bg-slate-100 text-slate-600';
                  return (
                  <Link
                    key={a.id}
                    href={`/employee/result/${a.attempt_id || a.id}`}
                    className="flex min-h-[60px] items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-slate-50"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${iconBoxCls}`}
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-slate-900">{a.exam_name}</div>
                        <div className="text-xs text-slate-500">{formatDateIST(a.computed_at)}</div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-sm font-bold tabular-nums text-slate-900">{a.score_percentage}%</span>
                      <Pill status={rating.status} />
                    </div>
                  </Link>
                  );
                })}
              </Card>
            )}
          </section>
        </div>
      )}
    </EmployeeShell>
  );
}
