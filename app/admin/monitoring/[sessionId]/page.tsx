'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { Monitor } from 'lucide-react';
import { Card, MetricTile } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Pill } from '@/components/ui/Pill';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { formatDateTimeIST, formatElapsed } from '@/lib/format';

export default function SessionMonitoringPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const { toast } = useToast();

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [closeOpen, setCloseOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/sessions/${sessionId}`);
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
    if (!data?.session?.started_at || data.session.status !== 'in_progress') return;
    const startMs = new Date(data.session.started_at).getTime();
    const tick = () => setElapsedSec(Math.max(0, (Date.now() - startMs) / 1000));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [data?.session?.started_at, data?.session?.status]);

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
            {session.status === 'in_progress' && (
              <span className="rounded-lg bg-slate-200 px-2.5 py-1 font-mono text-body-desktop font-semibold tabular-nums text-slate-800">
                {formatElapsed(elapsedSec)} / {session.duration_minutes}m
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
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
          <div className="overflow-x-auto">
            <table className="w-full text-left text-body-desktop">
              <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-caption font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Progress</th>
                  <th className="px-4 py-3">Last seen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {participants.map((p: any, idx: number) => {
                  const totalQ = session.questions_per_attempt || 1;
                  const currentQ = p.current_question_order ?? 0;
                  const pct = Math.min(100, Math.round(((p.answered_count ?? 0) / totalQ) * 100));
                  return (
                    <tr key={p.id} className={idx % 2 === 1 ? 'bg-slate-50/50 hover:bg-slate-50' : 'hover:bg-slate-50'}>
                      <td className="px-4 py-3 font-medium text-slate-900">{p.full_name}</td>
                      <td className="px-4 py-3 text-slate-600">{p.department_name}</td>
                      <td className="px-4 py-3">
                        <Pill status={p.display_status} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="w-44 space-y-1">
                          <div className="text-caption tabular-nums text-slate-700">
                            Question {currentQ} of {totalQ}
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
