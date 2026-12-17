'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Check, Copy, Maximize2, Minimize2, Monitor, Users } from 'lucide-react';
import { Card, MetricTile } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Pill } from '@/components/ui/Pill';
import { Input } from '@/components/ui/Input';
import { Dialog } from '@/components/ui/Dialog';
import { ErrorState, Skeleton } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { formatElapsed } from '@/lib/format';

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

  // Start modal
  const [startOpen, setStartOpen] = useState(false);
  const [startDuration, setStartDuration] = useState(20);
  const [busy, setBusy] = useState(false);

  // Cancel modal
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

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
    const timer = setInterval(load, 4000);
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
      router.push(`/admin/monitoring/${id}`);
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
                <img src={joinDisplay.qrDataUrl} alt="Session join QR code" className="h-80 w-80" />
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
            <div className="py-12 space-y-2">
              <Pill status={session.status} />
              <p className="text-card text-slate-900">
                {session.status === 'in_progress'
                  ? 'Exam is in progress'
                  : session.status === 'completed'
                  ? 'Exam completed'
                  : 'Joining is closed'}
              </p>
              <p className="text-body-desktop text-slate-500">
                The QR code and session code have been purged.
              </p>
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

          {session.status === 'ready' && (
            <Link href={`/admin/sessions/${id}/approvals`} className="block">
              <Card className="flex items-center justify-between transition-colors hover:bg-slate-50">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy/10 text-navy">
                    <Users className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-card text-slate-900">Approve participants</div>
                    <div className="text-caption text-slate-500">
                      {counts.waiting} waiting, {counts.approved} approved
                    </div>
                  </div>
                </div>
                <Button size="sm">Open approvals</Button>
              </Card>
            </Link>
          )}
        </div>
      </div>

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
