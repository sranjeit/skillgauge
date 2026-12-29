'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  LogOut,
  QrCode,
  ShieldCheck,
} from 'lucide-react';
import { EmployeeShell } from '@/components/shell/EmployeeShell';
import { Card } from '@/components/ui/Card';
import { Pill } from '@/components/ui/Pill';
import { Button } from '@/components/ui/Button';
import { Skeleton, EmptyState, ErrorState } from '@/components/ui/States';
import { formatDateIST } from '@/lib/format';
import { getScoreRating } from '@/lib/exam';

export default function EmployeeDashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch('/api/employee/dashboard');
      if (res.status === 401) {
        router.replace('/employee/login');
        return;
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Couldn't load your dashboard.");
      setData(json);
    } catch (e: any) {
      setError(e.message || "Couldn't load your dashboard.");
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  async function logout() {
    await fetch('/api/employee/logout', { method: 'POST' });
    router.replace('/employee/login');
  }

  const firstName = data?.employee?.full_name?.split(' ')[0] || 'there';
  const clearedCount = (data?.bestPerExam || []).filter((b: any) => b.cleared).length;

  return (
    <EmployeeShell showBottomNav>
      {error ? (
        <ErrorState title="Couldn't load dashboard" description={error} onRetry={load} />
      ) : !data ? (
        <div className="space-y-4">
          <Skeleton className="h-36 w-full rounded-3xl" />
          <div className="grid grid-cols-3 gap-2.5">
            <Skeleton className="h-20 rounded-2xl" />
            <Skeleton className="h-20 rounded-2xl" />
            <Skeleton className="h-20 rounded-2xl" />
          </div>
          <Skeleton className="h-28 w-full rounded-2xl" />
        </div>
      ) : (
        <div className="space-y-5">
          {/* Hero Header Card with high-contrast Sign out button */}
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-navy via-[#133560] to-[#1e4976] p-5 text-white shadow-lg">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-medium text-sky-200">Welcome back</p>
                <h1 className="truncate text-2xl font-bold tracking-tight text-white">
                  {firstName}
                </h1>
              </div>
              <button
                type="button"
                onClick={logout}
                aria-label="Sign out"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold text-white ring-1 ring-white/25 backdrop-blur-sm transition-colors hover:bg-white/25 active:bg-white/30"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              {data.employee.employee_code && (
                <span className="rounded-lg bg-white/15 px-2.5 py-1 font-mono text-xs font-semibold text-sky-100 ring-1 ring-white/20">
                  {data.employee.employee_code}
                </span>
              )}
              <span className="rounded-lg bg-white/10 px-2.5 py-1 text-xs text-sky-100">
                {data.employee.department_name}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/20 px-2.5 py-1 text-[11px] font-medium text-emerald-100 ring-1 ring-emerald-300/30">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                Active
              </span>
            </div>
          </div>

          {/* Active Examination Live Banner */}
          {data.activeExam && (
            <div className="rounded-3xl bg-gradient-to-r from-sky-600 to-navy p-4 text-white shadow-md">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-300" aria-hidden="true" />
                    {data.activeExam.session_status === 'in_progress' ? 'Exam in progress' : 'Session ready'}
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

          {/* 3-Column Compact KPI Strip */}
          <div className="grid grid-cols-3 gap-2.5">
            <Card className="flex flex-col items-center justify-center rounded-2xl p-3.5 text-center">
              <div className="mb-1.5 flex h-8 w-8 items-center justify-center rounded-xl bg-navy/10 text-navy">
                <BookOpen className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="text-xl font-bold tabular-nums text-slate-900">{data.examsTakenCount}</div>
              <div className="text-[11px] font-medium text-slate-500">Taken</div>
            </Card>
            <Card className="flex flex-col items-center justify-center rounded-2xl p-3.5 text-center">
              <div className="mb-1.5 flex h-8 w-8 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                <Clock className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="text-xl font-bold tabular-nums text-slate-900">{data.pendingExams.length}</div>
              <div className="text-[11px] font-medium text-slate-500">Pending</div>
            </Card>
            <Card className="flex flex-col items-center justify-center rounded-2xl p-3.5 text-center">
              <div className="mb-1.5 flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <Award className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="text-xl font-bold tabular-nums text-slate-900">{clearedCount}</div>
              <div className="text-[11px] font-medium text-slate-500">Cleared</div>
            </Card>
          </div>

          {/* Quick Join CTA */}
          <Link href="/employee/exams" className="block">
            <Card className="flex items-center justify-between gap-3 rounded-2xl p-4 transition-all hover:shadow-md active:scale-[0.99]">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-navy text-white shadow-sm">
                  <QrCode className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-900">Join a live exam</div>
                  <div className="text-xs text-slate-500">Scan QR code or enter 6-char session code</div>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            </Card>
          </Link>

          {/* Pending Exams */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Pending exams</h2>
              {data.pendingExams.length > 0 && (
                <Link href="/employee/exams" className="text-xs font-semibold text-navy">
                  View all
                </Link>
              )}
            </div>
            {data.pendingExams.length === 0 ? (
              <EmptyState
                title="No pending exams"
                description="Your Coordinator will tell you when the next session opens."
              />
            ) : (
              <div className="space-y-2">
                {data.pendingExams.slice(0, 4).map((p: any) => (
                  <Card key={p.exam_id} className="flex items-center justify-between gap-3 rounded-2xl p-3.5">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-slate-900">{p.exam_name}</div>
                      <div className="text-xs text-slate-500">Target score {p.passing_percentage}%</div>
                    </div>
                    {p.cooldown_ends_at ? (
                      <Pill status="cooldown" label={`Retake ${formatDateIST(p.cooldown_ends_at)}`} />
                    ) : (
                      <Pill status="pending" />
                    )}
                  </Card>
                ))}
              </div>
            )}
          </section>

          {/* Best Scores */}
          {data.bestPerExam.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Best per exam
              </h2>
              <Card padding="none" className="divide-y divide-slate-100 overflow-hidden rounded-2xl">
                {data.bestPerExam.map((b: any) => (
                  <div key={b.exam_id} className="space-y-2 p-4">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="truncate font-semibold text-slate-900">{b.exam_name}</span>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-bold tabular-nums text-navy">{b.best_score}%</span>
                        {b.cleared && <Pill status="cleared" />}
                      </div>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full transition-all ${b.cleared ? 'bg-emerald-500' : 'bg-navy'}`}
                        style={{ width: `${Math.min(100, b.best_score)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </Card>
            </section>
          )}

          {/* Recent Attempts */}
          <section className="space-y-2.5">
            <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Recent attempts
            </h2>
            {data.pastAttempts.length === 0 ? (
              <EmptyState
                title="No exams taken yet"
                description="Once you complete an exam, your results will appear here."
              />
            ) : (
              <Card padding="none" className="divide-y divide-slate-100 overflow-hidden rounded-2xl">
                {data.pastAttempts.slice(0, 5).map((a: any) => {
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
