'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { KeyRound, LogOut, Smartphone } from 'lucide-react';
import { EmployeeShell } from '@/components/shell/EmployeeShell';
import { Card } from '@/components/ui/Card';
import { Pill } from '@/components/ui/Pill';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Dialog } from '@/components/ui/Dialog';
import { useToast } from '@/components/ui/Toast';
import { MetricTile, Skeleton, EmptyState, ErrorState } from '@/components/ui/States';
import { formatDateIST } from '@/lib/format';

export default function EmployeeDashboardPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [data, setData] = useState<any>(null);
  const [requests, setRequests] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [mobileModalOpen, setMobileModalOpen] = useState(false);
  const [newMobile, setNewMobile] = useState('');
  const [reqBusy, setReqBusy] = useState(false);
  const [reqErr, setReqErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [res, reqRes] = await Promise.all([
        fetch('/api/employee/dashboard'),
        fetch('/api/employee/requests'),
      ]);
      if (res.status === 401) { router.replace('/employee/login'); return; }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Couldn't load your dashboard.");
      setData(json);
      if (reqRes.ok) {
        const reqJson = await reqRes.json();
        setRequests(reqJson.requests || []);
      }
    } catch (e: any) {
      setError(e.message);
    }
  }, [router]);

  async function submitMobileChange(e: React.FormEvent) {
    e.preventDefault();
    setReqErr(null);
    const clean = newMobile.replace(/\D/g, '');
    if (!/^[6-9][0-9]{9}$/.test(clean)) {
      setReqErr('Enter a valid 10-digit mobile number.');
      return;
    }
    setReqBusy(true);
    try {
      const res = await fetch('/api/employee/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'mobile_change', newMobile: clean }),
      });
      const json = await res.json();
      if (!res.ok) {
        setReqErr(json.error || 'Could not submit request.');
        return;
      }
      setMobileModalOpen(false);
      setNewMobile('');
      toast('Mobile number change request submitted for Coordinator verification.', 'success');
      await load();
    } catch {
      setReqErr('Connection issue. Try again.');
    } finally {
      setReqBusy(false);
    }
  }

  async function submitPinResetRequest() {
    setReqBusy(true);
    try {
      const res = await fetch('/api/employee/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'pin_reset' }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast(json.error || 'Could not submit PIN reset request.', 'error');
        return;
      }
      toast('PIN reset request submitted. Contact your Coordinator for verification.', 'success');
      await load();
    } catch {
      toast('Connection issue. Try again.', 'error');
    } finally {
      setReqBusy(false);
    }
  }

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
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-semibold text-slate-900">Hello, {firstName}</h1>
                <Pill status={data.employee.account_status || 'active'} />
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                {data.employee.employee_code && (
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono font-semibold text-navy">
                    {data.employee.employee_code}
                  </span>
                )}
                <span>{data.employee.department_name}</span>
              </div>
            </div>
            <Button variant="ghost" size="sm" onClick={logout} aria-label="Sign out">
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Sign out</span>
            </Button>
          </div>

          {data.activeExam && (
            <Card className="border-sky-200 bg-sky-50/70 p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Pill
                      status={data.activeExam.session_status === 'in_progress' ? 'in_progress' : 'waiting'}
                      label={data.activeExam.session_status === 'in_progress' ? 'Exam in progress' : 'Session ready'}
                    />
                  </div>
                  <div className="pt-1 text-sm font-semibold text-slate-900">{data.activeExam.exam_name}</div>
                  <div className="text-xs text-slate-600">{data.activeExam.session_name}</div>
                </div>
                <Link href={`/exam/${data.activeExam.session_id}`}>
                  <Button size="sm">
                    {data.activeExam.session_status === 'in_progress' ? 'Resume exam' : 'Open'}
                  </Button>
                </Link>
              </div>
            </Card>
          )}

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

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-slate-900">Account &amp; security</h2>
            <Card className="space-y-3 p-4">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => { setReqErr(null); setNewMobile(''); setMobileModalOpen(true); }}
                >
                  <Smartphone className="h-4 w-4" aria-hidden="true" />
                  Change mobile number
                </Button>
                <Button variant="secondary" size="sm" disabled={reqBusy} onClick={submitPinResetRequest}>
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                  Request PIN reset
                </Button>
              </div>
              {requests.length > 0 && (
                <div className="divide-y divide-slate-100 rounded-xl bg-slate-50 px-3">
                  {requests.slice(0, 3).map((r) => (
                    <div key={r.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                      <div>
                        <div className="font-medium text-slate-800">
                          {r.request_type === 'mobile_change'
                            ? `Mobile change → ${r.requested_mobile_masked || ''}`
                            : 'PIN reset request'}
                        </div>
                        <div className="text-slate-500">{formatDateIST(r.created_at)}</div>
                      </div>
                      <Pill
                        status={
                          r.status === 'approved'
                            ? 'approved'
                            : r.status === 'rejected'
                              ? 'rejected'
                              : 'pending_approval'
                        }
                        label={r.status === 'pending' ? 'Pending' : r.status === 'approved' ? 'Approved' : 'Rejected'}
                      />
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </section>
        </div>
      )}

      <Dialog
        open={mobileModalOpen}
        onClose={() => setMobileModalOpen(false)}
        title="Change mobile number"
        footer={
          <>
            <Button variant="secondary" onClick={() => setMobileModalOpen(false)} disabled={reqBusy}>
              Cancel
            </Button>
            <Button onClick={submitMobileChange} loading={reqBusy}>
              Submit request
            </Button>
          </>
        }
      >
        <form onSubmit={submitMobileChange} className="space-y-3">
          <p className="text-xs text-slate-600">
            Your Employee ID ({data?.employee?.employee_code || '—'}) and exam history will remain unchanged. Your Coordinator will verify and approve the new number.
          </p>
          {reqErr && (
            <div role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 ring-1 ring-red-200">
              {reqErr}
            </div>
          )}
          <Input
            label="New 10-digit mobile number"
            inputMode="numeric"
            maxLength={10}
            value={newMobile}
            onChange={(e) => setNewMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
            placeholder="10-digit mobile number"
          />
        </form>
      </Dialog>
    </EmployeeShell>
  );
}
