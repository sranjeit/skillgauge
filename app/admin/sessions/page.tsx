'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Pill } from '@/components/ui/Pill';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { formatDateTimeIST } from '@/lib/format';

interface SessionRow {
  id: string;
  exam_name: string;
  status: 'ready' | 'in_progress' | 'completed' | 'cancelled';
  questions_per_attempt: number;
  duration_minutes: number;
  passing_percentage: number;
  created_at: string;
}

export default function SessionsListPage() {
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/sessions');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load sessions.');
      setSessions(data.sessions || []);
    } catch (e: any) {
      setError(e.message || 'Could not load sessions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-page text-slate-900">Live examination sessions</h1>
          <p className="mt-1 text-body-desktop text-slate-500">
            Open a ready session to display the QR code and approve participants, or open the projector screen.
          </p>
        </div>
        <Link href="/admin/exam-setup">
          <Button>Create session</Button>
        </Link>
      </div>

      {loading ? (
        <Card className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </Card>
      ) : error ? (
        <ErrorState title="Could not load sessions" description={error} onRetry={load} />
      ) : sessions.length === 0 ? (
        <EmptyState
          title="No sessions yet"
          description="Create a session to generate a QR code for the conference room."
          action={
            <Link href="/admin/exam-setup">
              <Button>Create session</Button>
            </Link>
          }
        />
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-body-desktop">
              <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-caption font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Exam</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Questions</th>
                  <th className="px-4 py-3 text-right">Duration</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sessions.map((s, idx) => (
                  <tr key={s.id} className={idx % 2 === 1 ? 'bg-slate-50/50 hover:bg-slate-50' : 'hover:bg-slate-50'}>
                    <td className="px-4 py-3 font-medium text-slate-900">{s.exam_name}</td>
                    <td className="px-4 py-3"><Pill status={s.status} /></td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700">{s.questions_per_attempt}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700">{s.duration_minutes} min</td>
                    <td className="px-4 py-3 text-caption tabular-nums text-slate-500">{formatDateTimeIST(s.created_at)}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-2">
                        {s.status === 'ready' && (
                          <Link href={`/admin/sessions/${s.id}/approvals`}>
                            <Button variant="secondary" size="sm">Approvals</Button>
                          </Link>
                        )}
                        {(s.status === 'in_progress' || s.status === 'completed') && (
                          <>
                            <Link href={`/admin/monitoring/${s.id}`}>
                              <Button variant="secondary" size="sm">Monitor</Button>
                            </Link>
                            <Link href={`/admin/live/${s.id}`}>
                              <Button size="sm">Projector</Button>
                            </Link>
                          </>
                        )}
                        <Link href={`/admin/sessions/${s.id}`}>
                          <Button variant={s.status === 'ready' ? 'primary' : 'ghost'} size="sm">
                            {s.status === 'ready' ? 'Open ready screen' : 'Details'}
                          </Button>
                        </Link>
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
  );
}
