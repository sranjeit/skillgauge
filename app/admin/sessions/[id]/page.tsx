'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';

interface Participant {
  id: string; employee_id: string; full_name: string; department_name: string;
  mobile_number: string; status: string; display_status?: string;
  joined_at: string | null; rejection_reason: string | null;
  current_question_order?: number | null; answered_count?: number | null;
}

export default function SessionDetailPage() {
  const { id: sessionId } = useParams<{ id: string }>();
  const [session, setSession] = useState<any>(null);
  const [joinDisplay, setJoinDisplay] = useState<{ sessionCode: string; joinUrl: string; qrDataUrl: string; expiresAt: string } | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [counts, setCounts] = useState({ waiting: 0, approved: 0, rejected: 0, active: 0 });
  const [fullscreenQr, setFullscreenQr] = useState(false);
  const [startModalOpen, setStartModalOpen] = useState(false);
  const [startDuration, setStartDuration] = useState('');
  const [skippedNotice, setSkippedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Add latecomer search
  const [lateQuery, setLateQuery] = useState('');
  const [lateResults, setLateResults] = useState<any[]>([]);

  const loadSession = useCallback(async () => {
    const res = await fetch(`/api/admin/sessions/${sessionId}`);
    const data = await res.json();
    if (!res.ok) { setError(data.error || 'Failed to load session'); return; }
    setSession(data.session);
    setJoinDisplay(data.joinDisplay);
    setParticipants(data.participants || []);
    setCounts(data.counts || { waiting: 0, approved: 0, rejected: 0, active: 0 });
  }, [sessionId]);

  useEffect(() => {
    loadSession();
    const timer = setInterval(loadSession, 3000);
    return () => clearInterval(timer);
  }, [loadSession]);

  async function postAction(payload: Record<string, any>) {
    setError(null);
    const res = await fetch(`/api/admin/sessions/${sessionId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) { setError(data.error || 'Action failed'); return; }
    if (payload.action === 'start' && data.result?.skipped_participants?.length > 0) {
      setSkippedNotice(`${data.result.skipped_participants.length} approved participant(s) were skipped at Start due to eligibility re-check.`);
    }
    loadSession();
  }

  async function searchLatecomers(q: string) {
    setLateQuery(q);
    if (q.trim().length < 2) { setLateResults([]); return; }
    const res = await fetch(`/api/admin/employees?search=${encodeURIComponent(q)}&status=active&pageSize=10`);
    const data = await res.json();
    setLateResults(data.employees || []);
  }

  if (!session) return <div className="p-6 text-sm text-slate-500">{error || 'Loading session...'}</div>;

  if (fullscreenQr && joinDisplay) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950 p-8 text-white">
        <button onClick={() => setFullscreenQr(false)} className="absolute right-6 top-6 rounded border border-white/30 px-4 py-2 text-sm hover:bg-white/10">
          Exit Full Screen
        </button>
        <h1 className="mb-2 text-4xl font-bold">{session.exam_name}</h1>
        <p className="mb-8 text-lg text-slate-300">Scan the QR code with your phone to join</p>
        <img src={joinDisplay.qrDataUrl} alt="Session QR" className="h-80 w-80 rounded-2xl bg-white p-4 shadow-2xl" />
        <div className="mt-8 text-center">
          <div className="text-sm uppercase tracking-widest text-slate-400">Fallback Session Code</div>
          <div className="mt-1 font-mono text-6xl font-bold tracking-[0.25em] text-amber-400">{joinDisplay.sessionCode}</div>
        </div>
        <div className="mt-8 flex gap-10 text-xl">
          <span>Waiting: <strong>{counts.waiting}</strong></span>
          <span>Approved: <strong className="text-emerald-400">{counts.approved}</strong></span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/admin/sessions" className="text-xs text-slate-500 hover:underline">&larr; Back to Sessions</Link>
          <h1 className="text-2xl font-semibold text-navy">{session.name}</h1>
          <p className="text-xs text-slate-500">
            {session.exam_name} · {session.questions_per_attempt} Q · {session.duration_minutes} min · Pass {session.passing_percentage}% · Status: <strong className="uppercase">{session.status}</strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {session.status === 'ready' && (
            <button
              onClick={() => { setStartDuration(String(session.duration_minutes)); setStartModalOpen(true); }}
              disabled={counts.approved === 0}
              className="rounded bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-40"
            >
              Start Exam ({counts.approved})
            </button>
          )}
          {session.status === 'ready' && joinDisplay && (
            <button onClick={() => setFullscreenQr(true)} className="rounded border border-navy px-3 py-2 text-sm font-medium text-navy">Full-Screen QR</button>
          )}
          {['in_progress', 'completed'].includes(session.status) && (
            <Link href={`/admin/live/${sessionId}`} className="rounded bg-navy px-3 py-2 text-sm font-medium text-white">Big Screen</Link>
          )}
          {session.status === 'in_progress' && (
            <button
              onClick={() => { if (confirm('Close session now? Remaining in-progress attempts will be auto-submitted.')) postAction({ action: 'close' }); }}
              className="rounded border border-amber-400 px-3 py-2 text-sm text-amber-800 hover:bg-amber-50"
            >
              Close Session
            </button>
          )}
          {['ready', 'in_progress'].includes(session.status) && (
            <button
              onClick={() => {
                const reason = prompt('Enter reason to cancel this session:');
                if (reason && reason.trim()) postAction({ action: 'cancel', reason: reason.trim() });
              }}
              className="rounded border border-red-300 px-3 py-2 text-sm text-red-700 hover:bg-red-50"
            >
              Cancel Session
            </button>
          )}
        </div>
      </div>

      {error && <div className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {skippedNotice && <div className="rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">{skippedNotice}</div>}

      {session.status === 'ready' && joinDisplay && (
        <div className="grid gap-6 rounded-lg border bg-white p-6 md:grid-cols-2">
          <div className="flex flex-col items-center justify-center rounded-lg bg-slate-50 p-4">
            <img src={joinDisplay.qrDataUrl} alt="Session QR" className="h-56 w-56 rounded bg-white p-2 shadow" />
            <div className="mt-3 text-xs text-slate-500">Session Code</div>
            <div className="font-mono text-3xl font-bold tracking-widest text-navy">{joinDisplay.sessionCode}</div>
          </div>
          <div className="flex flex-col justify-between space-y-4">
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-lg bg-amber-50 p-3"><div className="text-2xl font-bold text-amber-700">{counts.waiting}</div><div className="text-xs text-amber-800">Waiting</div></div>
              <div className="rounded-lg bg-emerald-50 p-3"><div className="text-2xl font-bold text-emerald-700">{counts.approved}</div><div className="text-xs text-emerald-800">Approved</div></div>
              <div className="rounded-lg bg-slate-100 p-3"><div className="text-2xl font-bold text-slate-700">{counts.rejected}</div><div className="text-xs text-slate-600">Rejected</div></div>
            </div>
            <div className="space-y-2 rounded border p-3">
              <div className="text-xs font-medium text-slate-700">Add Latecomer (search active employees)</div>
              <input value={lateQuery} onChange={(e) => searchLatecomers(e.target.value)} placeholder="Name or mobile..." className="w-full rounded border px-3 py-1.5 text-sm" />
              {lateResults.length > 0 && (
                <div className="max-h-32 space-y-1 overflow-y-auto pt-1 text-xs">
                  {lateResults.map((emp) => (
                    <div key={emp.id} className="flex items-center justify-between rounded bg-slate-50 px-2 py-1">
                      <span>{emp.full_name} ({emp.department_name}) · {emp.masked_mobile}</span>
                      <button onClick={() => { postAction({ action: 'add_latecomer', employeeId: emp.id }); setLateQuery(''); setLateResults([]); }} className="font-medium text-navy hover:underline">Add</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="rounded-lg border bg-white">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="font-semibold text-navy">Live Participants ({participants.length})</h2>
          {session.status === 'ready' && counts.waiting > 0 && (
            <button
              onClick={() => { if (confirm(`Approve all ${counts.waiting} waiting participants?`)) postAction({ action: 'approve_all' }); }}
              className="rounded bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
            >
              Approve All ({counts.waiting})
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-slate-50 text-xs uppercase text-slate-600">
              <tr>
                <th className="px-4 py-2.5">Name</th>
                <th className="px-4 py-2.5">Department</th>
                <th className="px-4 py-2.5">Mobile</th>
                <th className="px-4 py-2.5">Joined</th>
                <th className="px-4 py-2.5">Status</th>
                {session.status !== 'ready' && <th className="px-4 py-2.5">Progress</th>}
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {participants.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-400">Waiting for employees to scan QR...</td></tr>
              ) : participants.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-2.5 font-medium text-slate-900">{p.full_name}</td>
                  <td className="px-4 py-2.5 text-slate-600">{p.department_name}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{p.mobile_number}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-500">{p.joined_at ? new Date(p.joined_at).toLocaleTimeString('en-IN') : '—'}</td>
                  <td className="px-4 py-2.5">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${p.display_status === 'disconnected' ? 'bg-red-100 text-red-700' : 'bg-slate-100'}`}>
                      {p.display_status || p.status}
                    </span>
                    {p.rejection_reason && <span className="ml-2 text-xs text-red-600">({p.rejection_reason})</span>}
                  </td>
                  {session.status !== 'ready' && (
                    <td className="px-4 py-2.5 text-xs text-slate-600">
                      {p.current_question_order ? `Q ${p.current_question_order} of ${session.questions_per_attempt} (${p.answered_count ?? 0} ans)` : '—'}
                    </td>
                  )}
                  <td className="space-x-2 px-4 py-2.5 text-right">
                    {session.status === 'ready' && p.status === 'waiting' && (
                      <button onClick={() => postAction({ action: 'approve', participantId: p.id })} className="font-medium text-emerald-700 hover:underline">Approve</button>
                    )}
                    {session.status === 'ready' && ['waiting', 'approved'].includes(p.status) && (
                      <button
                        onClick={() => {
                          const reason = prompt(`Reason for rejecting ${p.full_name}:`);
                          if (reason && reason.trim()) postAction({ action: 'reject', participantId: p.id, reason: reason.trim() });
                        }}
                        className="text-red-600 hover:underline"
                      >
                        Reject
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {startModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md space-y-4 rounded-xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-navy">Confirm Start Exam</h2>
            <div className="space-y-1 rounded-lg bg-slate-50 p-3 text-sm">
              <div>Exam: <strong>{session.exam_name}</strong></div>
              <div>Questions per attempt: <strong>{session.questions_per_attempt}</strong></div>
              <div>Passing percentage: <strong>{session.passing_percentage}%</strong></div>
              <div>Approved participants: <strong className="text-emerald-700">{counts.approved}</strong></div>
              <div>Waiting (excluded at Start): <strong className="text-amber-700">{counts.waiting}</strong></div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Duration (minutes)</label>
              <input type="number" min={1} max={300} value={startDuration} onChange={(e) => setStartDuration(e.target.value)} className="mt-1 w-full rounded border px-3 py-2 text-sm" />
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setStartModalOpen(false)} className="rounded border px-4 py-2 text-sm">Cancel</button>
              <button
                onClick={async () => {
                  setStartModalOpen(false);
                  await postAction({ action: 'start', durationMinutes: Number(startDuration) });
                }}
                className="rounded bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                Start Now
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
