'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { EmployeeShell } from '@/components/shell/EmployeeShell';

export default function EmployeeDashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/employee/dashboard')
      .then(async (res) => {
        if (res.status === 401) { router.replace('/employee/login'); return; }
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Failed to load dashboard');
        setData(json);
      })
      .catch((e) => setError(e.message));
  }, [router]);

  async function logout() {
    await fetch('/api/employee/logout', { method: 'POST' });
    router.replace('/employee/login');
  }

  if (!data) return <EmployeeShell showBottomNav><div className="p-6 text-center text-sm text-slate-500">{error || 'Loading your dashboard...'}</div></EmployeeShell>;

  return (
    <EmployeeShell showBottomNav>
    <main className="space-y-6">
      <div className="flex items-center justify-between border-b pb-4">
        <div>
          <h1 className="text-xl font-bold text-navy">{data.employee.full_name}</h1>
          <p className="text-xs text-slate-500">{data.employee.department_name}</p>
        </div>
        <div className="flex gap-2">
          <Link href="/join" className="rounded bg-navy px-3 py-1.5 text-xs font-medium text-white">Join Session</Link>
          <button onClick={logout} className="rounded border px-3 py-1.5 text-xs text-slate-600">Sign out</button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 text-center">
        <div className="rounded-xl border bg-white p-4">
          <div className="text-3xl font-bold text-navy">{data.examsTakenCount}</div>
          <div className="text-xs text-slate-500">Exams Taken (Distinct)</div>
        </div>
        <div className="rounded-xl border bg-white p-4">
          <div className="text-3xl font-bold text-amber-700">{data.pendingExams.length}</div>
          <div className="text-xs text-slate-500">Exams Pending</div>
        </div>
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-600">Pending Exams</h2>
        {data.pendingExams.length === 0 ? (
          <div className="rounded-lg border bg-emerald-50 p-4 text-sm text-emerald-800">All applicable exams are cleared!</div>
        ) : (
          <div className="space-y-2">
            {data.pendingExams.map((p: any) => (
              <div key={p.exam_id} className="flex items-center justify-between rounded-lg border bg-white p-3 text-sm">
                <div>
                  <div className="font-medium text-slate-900">{p.exam_name}</div>
                  <div className="text-xs text-slate-500">Pass mark: {p.passing_percentage}%</div>
                </div>
                {p.cooldown_ends_at ? (
                  <span className="rounded bg-amber-100 px-2 py-1 text-xs text-amber-900">
                    Retake after {new Date(p.cooldown_ends_at).toLocaleDateString('en-IN')}
                  </span>
                ) : (
                  <span className="rounded bg-slate-100 px-2 py-1 text-xs text-slate-700">Available</span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {data.bestPerExam.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-600">Best Score per Exam</h2>
          <div className="divide-y rounded-lg border bg-white text-sm">
            {data.bestPerExam.map((b: any) => (
              <div key={b.exam_id} className="flex items-center justify-between px-4 py-3">
                <span className="font-medium">{b.exam_name}</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-navy">{b.best_score}%</span>
                  {b.cleared && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">Cleared</span>}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-600">Past Attempts</h2>
        {data.pastAttempts.length === 0 ? (
          <div className="rounded-lg border bg-white p-4 text-sm text-slate-400">No attempts yet.</div>
        ) : (
          <div className="divide-y rounded-lg border bg-white text-sm">
            {data.pastAttempts.map((a: any) => (
              <div key={a.id} className="flex items-center justify-between px-4 py-3">
                <div>
                  <div className="font-medium">{a.exam_name}</div>
                  <div className="text-xs text-slate-500">{new Date(a.computed_at).toLocaleString('en-IN')}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold">{a.score_percentage}%</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${a.is_passed ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>
                    {a.is_passed ? 'PASS' : 'FAIL'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
    </EmployeeShell>
  );
}
