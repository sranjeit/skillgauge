'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { LogOut } from 'lucide-react';
import { EmployeeShell } from '@/components/shell/EmployeeShell';
import { Card } from '@/components/ui/Card';
import { Pill } from '@/components/ui/Pill';
import { Button } from '@/components/ui/Button';
import { MetricTile, Skeleton, EmptyState, ErrorState } from '@/components/ui/States';
import { formatDateIST } from '@/lib/format';

export default function EmployeeDashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch('/api/employee/dashboard');
      if (res.status === 401) { router.replace('/employee/login'); return; }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Couldn't load your dashboard.");
      setData(json);
    } catch (e: any) {
      setError(e.message);
    }
  }, [router]);

  useEffect(() => { load(); }, [load]);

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
          <Skeleton className="h-10 w-1/2" />
          <div className="grid grid-cols-2 gap-3"><Skeleton className="h-24" /><Skeleton className="h-24" /></div>
          <Skeleton className="h-32" />
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex items-start justify-between">
            <div>
              <h1 className="text-2xl font-semibold text-slate-900">Hello, {firstName}</h1>
              <p className="text-xs text-slate-500">{data.employee.department_name}</p>
            </div>
            <Button variant="ghost" size="sm" onClick={logout} aria-label="Sign out">
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Sign out</span>
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <MetricTile label="Exams taken" value={data.examsTakenCount} />
            <MetricTile label="Exams pending" value={data.pendingExams.length} />
            <div className="col-span-2">
              <MetricTile label="Cleared" value={clearedCount} />
            </div>
          </div>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-slate-900">Pending exams</h2>
            {data.pendingExams.length === 0 ? (
              <EmptyState
                title="No pending exams"
                description="Your admin will tell you when the next session starts."
              />
            ) : (
              <div className="space-y-2.5">
                {data.pendingExams.map((p: any) => (
                  <Card key={p.exam_id} className="flex items-center justify-between gap-3 p-4">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{p.exam_name}</div>
                      <div className="text-xs text-slate-500">Pass mark {p.passing_percentage}%</div>
                    </div>
                    {p.cooldown_ends_at ? (
                      <Pill status="cooldown" label={`Retake on ${formatDateIST(p.cooldown_ends_at)}`} />
                    ) : (
                      <Pill status="pending" />
                    )}
                  </Card>
                ))}
              </div>
            )}
          </section>

          {data.bestPerExam.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="text-lg font-semibold text-slate-900">Best per exam</h2>
              <Card className="divide-y divide-slate-200">
                {data.bestPerExam.map((b: any) => (
                  <div key={b.exam_id} className="space-y-1.5 p-4">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-slate-900">{b.exam_name}</span>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold tabular-nums text-navy">{b.best_score}%</span>
                        {b.cleared && <Pill status="cleared" />}
                      </div>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-navy" style={{ width: `${Math.min(100, b.best_score)}%` }} />
                    </div>
                  </div>
                ))}
              </Card>
            </section>
          )}

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-slate-900">Past attempts</h2>
            {data.pastAttempts.length === 0 ? (
              <EmptyState
                title="No exams yet"
                description="Your admin will tell you when the next session starts."
              />
            ) : (
              <Card className="divide-y divide-slate-200">
                {data.pastAttempts.map((a: any) => (
                  <Link
                    key={a.id}
                    href={`/employee/result/${a.attempt_id || a.id}`}
                    className="flex min-h-[56px] items-center justify-between px-4 py-3 transition-colors duration-150 hover:bg-slate-50"
                  >
                    <div>
                      <div className="text-sm font-medium text-slate-900">{a.exam_name}</div>
                      <div className="text-xs text-slate-500">{formatDateIST(a.computed_at)}</div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="text-sm font-semibold tabular-nums text-slate-900">{a.score_percentage}%</span>
                      <Pill status={a.is_passed ? 'pass' : 'fail'} />
                    </div>
                  </Link>
                ))}
              </Card>
            )}
          </section>
        </div>
      )}
    </EmployeeShell>
  );
}
