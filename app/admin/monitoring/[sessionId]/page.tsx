'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { AlertTriangle, Clock, Monitor, Volume2, VolumeX } from 'lucide-react';
import { Card, MetricTile } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Pill } from '@/components/ui/Pill';
import { Input } from '@/components/ui/Input';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { formatDateTimeIST, formatElapsed } from '@/lib/format';
import { getCountdownBand, playTimerAlert } from '@/lib/sound';
import { useScreenWakeLock } from '@/lib/useWakeLock';

export default function SessionMonitoringPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const { toast } = useToast();

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const [soundOn, setSoundOn] = useState(true);
  const [closeOpen, setCloseOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');

  const warned5mRef = useRef(false);
  const warned1mRef = useRef(false);
  const soundOnRef = useRef(true);

  useScreenWakeLock(data?.session?.status === 'in_progress');

  useEffect(() => {
    soundOnRef.current = soundOn;
  }, [soundOn]);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/sessions/${sessionId}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not load monitoring data.');
      setData(json);
      setError(null);
    } catch (e: any) {
      setError(e.message || 'Could not load monitoring data.');
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (!data?.session?.ends_at || data.session.status !== 'in_progress') return;
    const endMs = new Date(data.session.ends_at).getTime();
    let expiredTriggered = false;
    const tick = () => {
      const rem = Math.max(0, Math.ceil((endMs - Date.now()) / 1000));
      setRemainingSec(rem);
      if (rem <= 300 && rem > 60 && !warned5mRef.current) {
        warned5mRef.current = true;
        if (soundOnRef.current) playTimerAlert('warning');
      }
      if (rem <= 60 && rem > 0 && !warned1mRef.current) {
        warned1mRef.current = true;
        if (soundOnRef.current) playTimerAlert('danger');
      }
      if (rem <= 0 && !expiredTriggered) {
        expiredTriggered = true;
        setCloseOpen(false);
        load();
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [data?.session?.ends_at, data?.session?.status, load]);

  async function closeSession() {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/sessions/${sessionId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'close' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not close session.');
      setCloseOpen(false);
      toast('Session closed and remaining attempts auto-submitted.', 'info');
      await load();
    } catch (e: any) {
      toast(e.message || 'Could not close session.', 'error');
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-4 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24" />)}
        </div>
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (error && !data) {
    return <ErrorState title="Could not load monitoring" description={error} onRetry={load} />;
  }

  const session = data.session;
  const participants = (data.participants || []).filter((p: any) =>
    ['approved', 'in_progress', 'completed', 'auto_submitted', 'disconnected'].includes(p.display_status)
  );

  const inProgressCount = participants.filter((p: any) => p.display_status === 'in_progress').length;
  const completedCount = participants.filter((p: any) => p.display_status === 'completed').length;
  const autoSubCount = participants.filter((p: any) => p.display_status === 'auto_submitted').length;
  const disconnectedCount = participants.filter((p: any) => p.display_status === 'disconnected').length;

  const band = remainingSec !== null ? getCountdownBand(remainingSec) : 'normal';
  const timerCls =
    band === 'danger'
      ? 'bg-red-100 text-red-800 ring-1 ring-red-300'
      : band === 'warning'
      ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-300'
      : 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-caption text-slate-500">
            <Link href={`/admin/sessions/${sessionId}`} className="hover:underline">Session</Link> / Monitoring
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-page text-slate-900">{session.exam_name}</h1>
            <Pill status={session.status} />
            {session.status === 'in_progress' && data.rejoinCode && (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-sky-50 px-3 py-1 text-caption font-semibold text-navy ring-1 ring-sky-200">
                <span className="uppercase tracking-wider text-slate-500">Rejoin code</span>
                <span className="font-mono text-sm font-bold tracking-[0.18em]">{data.rejoinCode}</span>
              </span>
            )}
            {session.status === 'in_progress' && remainingSec !== null && (
              <span className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 font-mono text-body-desktop font-semibold tabular-nums ${timerCls}`}>
                <Clock className="h-4 w-4" aria-hidden="true" />
                {formatElapsed(remainingSec)} left
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {session.status === 'in_progress' && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                const next = !soundOn;
                setSoundOn(next);
                if (next) playTimerAlert('warning');
              }}
            >
              {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              {soundOn ? 'Sound on' : 'Muted'}
            </Button>
          )}
          <Link href={`/admin/live/${sessionId}`}>
            <Button variant="secondary">
              <Monitor className="h-4 w-4" /> Open projector
            </Button>
          </Link>
          {session.status === 'in_progress' && (
            <Button variant="danger" onClick={() => setCloseOpen(true)}>Close session</Button>
          )}
        </div>
      </div>

      {session.status === 'in_progress' && band === 'danger' && (
        <div role="alert" className="flex items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-body-desktop font-semibold text-red-800 ring-1 ring-red-300">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Less than 1 minute remaining. Remaining attempts will auto-submit when the timer reaches 00:00.</span>
        </div>
      )}
      {session.status === 'in_progress' && band === 'warning' && (
        <div role="status" className="flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-body-desktop font-medium text-amber-900 ring-1 ring-amber-300">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Less than 5 minutes remaining in this session.</span>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile label="In progress" value={inProgressCount} />
        <MetricTile label="Completed" value={completedCount} />
        <MetricTile label="Auto-submitted" value={autoSubCount} />
        <MetricTile label="Disconnected" value={disconnectedCount} />
      </div>

      {participants.length === 0 ? (
        <EmptyState title="No active participants" description="Approved participants appear here once the exam starts." />
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="border-b border-slate-200 px-4 py-3 sm:max-w-xs">
            <Input
              label="Search participants"
              placeholder="Name, Employee ID, or department"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-body-desktop">
              <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-caption font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Employee ID</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Progress</th>
                  <th className="px-4 py-3">Last seen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {participants
                  .filter((p: any) => {
                    const q = search.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      (p.full_name || '').toLowerCase().includes(q) ||
                      (p.employee_code || '').toLowerCase().includes(q) ||
                      (p.department_name || '').toLowerCase().includes(q)
                    );
                  })
                  .map((p: any, idx: number) => {
                  const totalQ = session.questions_per_attempt || 1;
                  const answered = p.answered_count ?? 0;
                  const pct = Math.min(100, Math.round((answered / totalQ) * 100));
                  return (
                    <tr key={p.id} className={idx % 2 === 1 ? 'bg-slate-50/50 hover:bg-slate-50' : 'hover:bg-slate-50'}>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-navy">{p.employee_code || '—'}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{p.full_name}</td>
                      <td className="px-4 py-3 text-slate-600">{p.department_name}</td>
                      <td className="px-4 py-3">
                        <Pill status={p.display_status} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="w-44 space-y-1">
                          <div className="text-caption tabular-nums text-slate-700">
                            {answered} of {totalQ} answered
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                            <div className="h-full rounded-full bg-navy" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-caption tabular-nums text-slate-500">
                        {p.last_seen_at ? formatDateTimeIST(p.last_seen_at) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={closeOpen}
        onClose={() => setCloseOpen(false)}
        onConfirm={closeSession}
        title="Close session now"
        description="Any remaining in-progress attempts will be auto-submitted using the answers saved so far."
        confirmLabel="Close session"
        danger
        loading={busy}
      />
    </div>
  );
}
