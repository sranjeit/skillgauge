'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Check, Copy, Maximize2, Minimize2, Monitor } from 'lucide-react';
import { Card, MetricTile } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Pill } from '@/components/ui/Pill';
import { Input } from '@/components/ui/Input';
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { formatDateTimeIST, formatElapsed } from '@/lib/format';
import { useScreenWakeLock } from '@/lib/useWakeLock';

type FilterTab = 'waiting' | 'approved' | 'rejected';

export default function SessionReadyPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { toast } = useToast();

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [fullScreenQr, setFullScreenQr] = useState(false);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);

  // Inline approval controls
  const [tab, setTab] = useState<FilterTab>('waiting');
  const [approveAllOpen, setApproveAllOpen] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<any>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectRegTarget, setRejectRegTarget] = useState<any>(null);
  const [rejectRegReason, setRejectRegReason] = useState('');

  // Start modal
  const [startOpen, setStartOpen] = useState(false);
  const [startDuration, setStartDuration] = useState(20);
  const [busy, setBusy] = useState(false);

  // Cancel modal
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  // Keep projector awake while QR join screen is open or session is live
  useScreenWakeLock(fullScreenQr || data?.session?.status === 'ready' || data?.session?.status === 'in_progress');

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/sessions/${id}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not load session.');
      setData(json);
      setError(null);
      if (json.session?.duration_minutes) {
        setStartDuration((prev) => (prev === 20 && !startOpen ? json.session.duration_minutes : prev));
      }
    } catch (e: any) {
      setError(e.message || 'Could not load session.');
    } finally {
      setLoading(false);
    }
  }, [id, startOpen]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 3000);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    const exp = data?.joinDisplay?.expiresAt;
    if (!exp) {
      setRemainingSec(null);
      return;
    }
    const tick = () => setRemainingSec(Math.max(0, Math.floor((new Date(exp).getTime() - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [data?.joinDisplay?.expiresAt]);

  async function postAction(payload: Record<string, any>, successMsg: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/sessions/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Action failed.');
      toast(successMsg, 'success');
      await load();
    } catch (e: any) {
      toast(e.message || 'Action failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function copyCode() {
    const code = data?.joinDisplay?.sessionCode;
    if (!code) return;
    await navigator.clipboard.writeText(code);
    setCopied(true);
    toast('Session code copied.', 'info');
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleStart() {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/sessions/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start', durationMinutes: Number(startDuration) }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not start exam.');
      setStartOpen(false);
      toast('Exam started.', 'success');
      router.push(`/admin/live/${id}`);
    } catch (e: any) {
      toast(e.message || 'Could not start exam.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel() {
    if (cancelReason.trim().length < 5) {
      toast('Enter a reason of at least 5 characters.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/sessions/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'cancel', reason: cancelReason.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not cancel session.');
      setCancelOpen(false);
      toast('Session cancelled.', 'info');
      await load();
    } catch (e: any) {
      toast(e.message || 'Could not cancel session.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function confirmReject() {
    if (!rejectTarget || rejectReason.trim().length < 3) {
      toast('Enter a reason for rejecting this participant.', 'error');
      return;
    }
    await postAction(
      { action: 'reject', participantId: rejectTarget.id, reason: rejectReason.trim() },
      `${rejectTarget.full_name} rejected.`
    );
    setRejectTarget(null);
    setRejectReason('');
  }

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-96" />
          <Skeleton className="h-96" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return <ErrorState title="Could not load session" description={error} onRetry={load} />;
  }

  const session = data.session;
  const counts = data.counts;
  const joinDisplay = data.joinDisplay;
  const participants: any[] = data.participants || [];
  const pendingRegistrations: any[] = data.pendingRegistrations || [];
  const pendingCooldownRequests: any[] = data.pendingCooldownRequests || [];
  const filteredParticipants = participants.filter((p) => p.status === tab);

  if (fullScreenQr && joinDisplay) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-navy-projector p-8 text-white">
        <button
          type="button"
          onClick={() => setFullScreenQr(false)}
          className="absolute right-6 top-6 inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2 text-body-desktop font-medium text-white hover:bg-white/20"
        >
          <Minimize2 className="h-4 w-4" /> Exit full screen
        </button>
        <p className="text-section text-white/80">{session.exam_name}</p>
        <h1 className="mt-1 text-3xl font-semibold text-white">Scan to join the exam</h1>
        <div className="mt-8 rounded-3xl bg-white p-6">
          <img src={joinDisplay.qrDataUrl} alt="Session join QR code" className="h-80 w-80" />
        </div>
        <div className="mt-6 text-center">
          <p className="text-caption text-white/70">Or enter session code</p>
          <p className="mt-1 font-mono text-5xl font-bold tracking-[0.25em] tabular-nums text-white">
            {joinDisplay.sessionCode}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-caption text-slate-500">
            <Link href="/admin/sessions" className="hover:underline">Live examination</Link> / {session.exam_name}
          </div>
          <div className="flex items-center gap-3">
            <h1 className="text-page text-slate-900">{session.exam_name}</h1>
            <Pill status={session.status} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {(session.status === 'in_progress' || session.status === 'completed') && (
            <>
              <Link href={`/admin/monitoring/${id}`}>
                <Button variant="secondary">Monitoring</Button>
              </Link>
              <Link href={`/admin/live/${id}`}>
                <Button>
                  <Monitor className="h-4 w-4" /> Open projector
                </Button>
              </Link>
            </>
          )}
          {session.status === 'ready' && (
            <>
              <Button variant="danger" onClick={() => setCancelOpen(true)}>Cancel session</Button>
              <Button
                onClick={() => {
                  setStartDuration(session.duration_minutes);
                  setStartOpen(true);
                }}
                disabled={counts.approved === 0}
              >
                Start exam
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="flex flex-col items-center justify-center space-y-5 text-center">
          {session.status === 'ready' && joinDisplay ? (
            <>
              <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
                <img src={joinDisplay.qrDataUrl} alt="Session join QR code" className="h-72 w-72" />
              </div>
              <div className="space-y-2">
                <p className="text-caption text-slate-500">Session code</p>
                <div className="flex items-center justify-center gap-3">
                  <span className="font-mono text-3xl font-bold tracking-[0.2em] tabular-nums text-navy">
                    {joinDisplay.sessionCode}
                  </span>
                  <Button variant="secondary" size="sm" onClick={copyCode}>
                    {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    {copied ? 'Copied' : 'Copy'}
                  </Button>
                </div>
              </div>
              <Button variant="secondary" onClick={() => setFullScreenQr(true)}>
                <Maximize2 className="h-4 w-4" /> Open full screen
              </Button>
            </>
          ) : (
            <div className="py-12 space-y-3">
              <Pill status={session.status} />
              <p className="text-card text-slate-900">
                {session.status === 'in_progress'
                  ? 'Exam is in progress'
                  : session.status === 'completed'
                  ? 'Exam completed'
                  : 'Joining is closed'}
              </p>
              {session.status === 'in_progress' && data.rejoinCode ? (
                <div className="space-y-1.5 pt-1">
                  <p className="text-caption text-slate-500">Rejoin code for approved participants</p>
                  <p className="font-mono text-3xl font-bold tracking-[0.2em] tabular-nums text-navy">
                    {data.rejoinCode}
                  </p>
                </div>
              ) : (
                <p className="text-body-desktop text-slate-500">
                  The QR code and session code have been purged.
                </p>
              )}
            </div>
          )}
        </Card>

        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <MetricTile label="Joined" value={counts.waiting + counts.approved} />
            <MetricTile label="Waiting" value={counts.waiting} />
            <MetricTile label="Approved" value={counts.approved} />
          </div>

          <Card className="space-y-3">
            <h2 className="text-card text-slate-900">Session details</h2>
            <dl className="grid grid-cols-2 gap-3 text-body-desktop">
              <div>
                <dt className="text-caption text-slate-500">Questions</dt>
                <dd className="font-semibold tabular-nums text-slate-900">{session.questions_per_attempt}</dd>
              </div>
              <div>
                <dt className="text-caption text-slate-500">Duration</dt>
                <dd className="font-semibold tabular-nums text-slate-900">{session.duration_minutes} minutes</dd>
              </div>
              <div>
                <dt className="text-caption text-slate-500">Passing score</dt>
                <dd className="font-semibold tabular-nums text-slate-900">{session.passing_percentage}%</dd>
              </div>
              {remainingSec !== null && (
                <div>
                  <dt className="text-caption text-slate-500">Join expiry</dt>
                  <dd className="font-mono font-semibold tabular-nums text-slate-900">{formatElapsed(remainingSec)}</dd>
                </div>
              )}
            </dl>
          </Card>
        </div>
      </div>

      {/* Live New Employee Registrations (same-page real-time approval) */}
      {pendingRegistrations.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/50 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-amber-500" aria-hidden="true" />
                <h2 className="text-section text-amber-950">
                  New registrations awaiting verification ({pendingRegistrations.length})
                </h2>
              </div>
              <p className="text-caption text-amber-900">
                First-time employees who scanned this QR appear here live. Once approved, their phone prompts them to create a 4-digit PIN and join the waiting list below.
              </p>
            </div>
            {pendingRegistrations.length > 1 && (
              <Button
                size="sm"
                disabled={busy}
                onClick={() =>
                  postAction(
                    { action: 'approve_all_registrations' },
                    `Approved ${pendingRegistrations.length} new registrations.`,
                  )
                }
              >
                Approve all ({pendingRegistrations.length})
              </Button>
            )}
          </div>

          <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-amber-200/80">
            <table className="w-full text-left text-body-desktop">
              <thead className="border-b border-slate-200 bg-slate-50 text-caption font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-2.5">Employee ID</th>
                  <th className="px-4 py-2.5">Name</th>
                  <th className="px-4 py-2.5">Department</th>
                  <th className="px-4 py-2.5">Mobile</th>
                  <th className="px-4 py-2.5">Submitted</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pendingRegistrations.map((reg) => (
                  <tr key={reg.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono text-xs font-semibold text-navy">{reg.employee_code}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{reg.full_name}</td>
                    <td className="px-4 py-2.5 text-slate-600">{reg.department_name}</td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-slate-700">{reg.mobile_number}</td>
                    <td className="px-4 py-2.5 text-caption tabular-nums text-slate-500">
                      {formatDateTimeIST(reg.registered_at)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex gap-2">
                        <Button
                          size="sm"
                          disabled={busy}
                          onClick={() =>
                            postAction(
                              { action: 'approve_registration', employeeId: reg.id },
                              `${reg.full_name} (${reg.employee_code}) approved. They can now set their PIN.`,
                            )
                          }
                        >
                          Approve
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          disabled={busy}
                          onClick={() => {
                            setRejectRegTarget(reg);
                            setRejectRegReason('');
                          }}
                        >
                          Reject
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Live Cooldown Reset Requests for this exam */}
      {pendingCooldownRequests.length > 0 && (
        <Card className="border-sky-200 bg-sky-50/60 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-sky-500" aria-hidden="true" />
              <h2 className="text-section text-sky-950">
                Cooldown reset requests ({pendingCooldownRequests.length})
              </h2>
            </div>
            <span className="text-caption text-sky-900">
              Approving lets the employee join this session immediately.
            </span>
          </div>
          <div className="divide-y divide-sky-200/80 rounded-xl bg-white ring-1 ring-sky-200/80">
            {pendingCooldownRequests.map((cr) => (
              <div key={cr.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-navy">{cr.employee_code || '—'}</span>
                    <span className="font-medium text-slate-900">{cr.full_name}</span>
                    <span className="text-xs text-slate-500">({cr.department_name})</span>
                  </div>
                  <div className="text-xs text-slate-500">
                    {cr.mobile_number} · Requested {formatDateTimeIST(cr.created_at)}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      postAction(
                        { action: 'approve_cooldown_request', requestId: cr.id },
                        `Cooldown reset approved for ${cr.full_name}.`,
                      )
                    }
                  >
                    Approve reset
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      postAction(
                        { action: 'reject_cooldown_request', requestId: cr.id },
                        `Cooldown reset rejected for ${cr.full_name}.`,
                      )
                    }
                  >
                    Reject
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Inline Live Approvals & Rejections */}
      {session.status === 'ready' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-section text-slate-900">Participants</h2>
              <p className="text-caption text-slate-500">
                Approve or reject participants right here as they scan the QR code.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {counts.waiting > 0 && (
                <Button size="sm" onClick={() => setApproveAllOpen(true)}>
                  Approve all ({counts.waiting})
                </Button>
              )}
            </div>
          </div>

          <div className="flex gap-1 border-b border-slate-200">
            {(['waiting', 'approved', 'rejected'] as FilterTab[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`px-4 py-2 text-body-desktop font-medium capitalize transition-colors ${
                  tab === t ? 'border-b-2 border-navy text-navy' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {t} ({counts[t]})
              </button>
            ))}
          </div>

          {filteredParticipants.length === 0 ? (
            <EmptyState
              title={`No ${tab} participants`}
              description={
                tab === 'waiting'
                  ? 'Employees who scan the QR code appear here automatically every few seconds.'
                  : `No participants are in the ${tab} list yet.`
              }
            />
          ) : (
            <Card padding="none" className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-body-desktop">
                  <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-caption font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Employee ID</th>
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Department</th>
                      <th className="px-4 py-3">Mobile</th>
                      <th className="px-4 py-3">Joined</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredParticipants.map((p, idx) => (
                      <tr key={p.id} className={idx % 2 === 1 ? 'bg-slate-50/50 hover:bg-slate-50' : 'hover:bg-slate-50'}>
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-navy">{p.employee_code || '—'}</td>
                        <td className="px-4 py-3 font-medium text-slate-900">{p.full_name}</td>
                        <td className="px-4 py-3 text-slate-600">{p.department_name}</td>
                        <td className="px-4 py-3 font-mono tabular-nums text-slate-700">{p.mobile_number}</td>
                        <td className="px-4 py-3 text-caption tabular-nums text-slate-500">{formatDateTimeIST(p.joined_at)}</td>
                        <td className="px-4 py-3">
                          <Pill status={p.status} />
                          {p.rejection_reason && (
                            <p className="mt-1 text-caption text-red-700">{p.rejection_reason}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex gap-2">
                            {p.status === 'waiting' && (
                              <Button
                                size="sm"
                                disabled={busy}
                                onClick={() => postAction({ action: 'approve', participantId: p.id }, `${p.full_name} approved.`)}
                              >
                                Approve
                              </Button>
                            )}
                            {(p.status === 'waiting' || p.status === 'approved') && (
                              <Button
                                variant="danger"
                                size="sm"
                                disabled={busy}
                                onClick={() => {
                                  setRejectTarget(p);
                                  setRejectReason('');
                                }}
                              >
                                Reject
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      <ConfirmDialog
        open={approveAllOpen}
        onClose={() => setApproveAllOpen(false)}
        onConfirm={async () => {
          await postAction({ action: 'approve_all' }, `Approved ${counts.waiting} waiting participants.`);
          setApproveAllOpen(false);
        }}
        title={`Approve all ${counts.waiting} waiting participants?`}
        description="Confirm everyone waiting is physically present in the conference room."
        confirmLabel="Approve all"
        loading={busy}
      />

      <Dialog
        open={Boolean(rejectRegTarget)}
        onClose={() => setRejectRegTarget(null)}
        title={`Reject registration for ${rejectRegTarget?.full_name || 'employee'}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRejectRegTarget(null)}>Cancel</Button>
            <Button
              variant="danger"
              loading={busy}
              onClick={async () => {
                if (!rejectRegTarget) return;
                await postAction(
                  { action: 'reject_registration', employeeId: rejectRegTarget.id, reason: rejectRegReason.trim() },
                  `${rejectRegTarget.full_name} registration rejected.`,
                );
                setRejectRegTarget(null);
                setRejectRegReason('');
              }}
            >
              Reject registration
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-body-desktop text-slate-600">
            Rejected accounts cannot join examinations and Employee ID ({rejectRegTarget?.employee_code || '—'}) will not be reused.
          </p>
          <Input
            label="Reason (optional)"
            value={rejectRegReason}
            onChange={(e) => setRejectRegReason(e.target.value)}
            placeholder="e.g. Incorrect details or not an employee"
          />
        </div>
      </Dialog>

      <Dialog
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title={`Reject ${rejectTarget?.full_name || 'participant'}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRejectTarget(null)}>Cancel</Button>
            <Button variant="danger" onClick={confirmReject} loading={busy}>Reject</Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-body-desktop text-slate-600">
            Rejected participants cannot rejoin this session. Enter a reason for the audit log.
          </p>
          <Input
            label="Reason"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="e.g. Not present in the room"
            required
          />
        </div>
      </Dialog>

      <Dialog
        open={startOpen}
        onClose={() => setStartOpen(false)}
        title="Start exam"
        footer={
          <>
            <Button variant="secondary" onClick={() => setStartOpen(false)} disabled={busy}>Cancel</Button>
            <Button onClick={handleStart} loading={busy}>Confirm and start</Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-body-desktop text-slate-600">
            Joining will close immediately and the server timer will start for all approved participants.
          </p>
          <dl className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-body-desktop">
            <div><dt className="text-caption text-slate-500">Exam</dt><dd className="font-medium text-slate-900">{session.exam_name}</dd></div>
            <div><dt className="text-caption text-slate-500">Questions</dt><dd className="font-semibold tabular-nums">{session.questions_per_attempt}</dd></div>
            <div><dt className="text-caption text-slate-500">Passing %</dt><dd className="font-semibold tabular-nums">{session.passing_percentage}%</dd></div>
            <div><dt className="text-caption text-slate-500">Approved</dt><dd className="font-semibold tabular-nums text-emerald-700">{counts.approved}</dd></div>
            <div><dt className="text-caption text-slate-500">Waiting (excluded)</dt><dd className="font-semibold tabular-nums text-amber-700">{counts.waiting}</dd></div>
          </dl>
          <Input
            label="Duration (minutes)"
            type="number"
            min={1}
            max={180}
            value={startDuration}
            onChange={(e) => setStartDuration(Number(e.target.value))}
          />
        </div>
      </Dialog>

      <Dialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="Cancel session"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelOpen(false)} disabled={busy}>Keep session</Button>
            <Button variant="danger" onClick={handleCancel} loading={busy}>Cancel session</Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-body-desktop text-slate-600">
            Cancelling expires the QR code and closes this session. Enter a reason for the audit log.
          </p>
          <Input
            label="Reason"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="e.g. Room rescheduled"
            required
          />
        </div>
      </Dialog>
    </div>
  );
}
