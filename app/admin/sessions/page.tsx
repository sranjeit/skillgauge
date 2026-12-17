'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

interface Exam { id: string; name: string; is_active: boolean; questions_per_attempt: number; active_question_count: number; duration_minutes: number }
interface SessionItem {
  id: string; name: string; exam_name: string; status: string;
  questions_per_attempt: number; duration_minutes: number; passing_percentage: number;
  created_at: string; counts: { waiting: number; approved: number; active: number };
}

export default function SessionsPage() {
  const router = useRouter();
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [examId, setExamId] = useState('');
  const [name, setName] = useState('');
  const [duration, setDuration] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function loadAll() {
    setLoading(true);
    const [sRes, eRes] = await Promise.all([fetch('/api/admin/sessions'), fetch('/api/admin/exams')]);
    const sData = await sRes.json();
    const eData = await eRes.json();
    setSessions(sData.sessions || []);
    const eligible = (eData.exams || []).filter((ex: Exam) => ex.is_active && ex.active_question_count >= ex.questions_per_attempt);
    setExams(eligible);
    if (eligible.length > 0 && !examId) {
      setExamId(eligible[0].id);
      setDuration(String(eligible[0].duration_minutes));
    }
    setLoading(false);
  }

  useEffect(() => { loadAll(); }, []);

  async function createSession(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setErr(null);
    try {
      const res = await fetch('/api/admin/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ exam_id: examId, ...(name.trim() ? { name: name.trim() } : {}), ...(duration ? { duration_minutes: Number(duration) } : {}) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create session');
      setModalOpen(false);
      router.push(`/admin/sessions/${data.session.id}`);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-navy">Exam Sessions</h1>
          <p className="text-sm text-slate-500">Create a conference-room session to display QR and approve participants.</p>
        </div>
        <button onClick={() => { setErr(null); setModalOpen(true); }} className="rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-dark">
          + New Session
        </button>
      </div>

      <div className="overflow-x-auto rounded-lg border bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-slate-50 text-xs uppercase text-slate-600">
            <tr>
              <th className="px-4 py-3">Session</th>
              <th className="px-4 py-3">Exam</th>
              <th className="px-4 py-3">Rules</th>
              <th className="px-4 py-3">Participants</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Open</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {loading ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">Loading...</td></tr>
            ) : sessions.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">No sessions created yet.</td></tr>
            ) : sessions.map((s) => (
              <tr key={s.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-medium text-slate-900">{s.name}</td>
                <td className="px-4 py-3 text-slate-600">{s.exam_name}</td>
                <td className="px-4 py-3 text-xs text-slate-600">{s.questions_per_attempt} Q · {s.duration_minutes} min · Pass {s.passing_percentage}%</td>
                <td className="px-4 py-3 text-xs text-slate-600">Waiting {s.counts.waiting} · Approved {s.counts.approved} · Active {s.counts.active}</td>
                <td className="px-4 py-3">
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium uppercase">{s.status}</span>
                </td>
                <td className="px-4 py-3 text-right">
                  <Link href={`/admin/sessions/${s.id}`} className="font-medium text-navy hover:underline">Manage</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={createSession} className="w-full max-w-md space-y-4 rounded-lg bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-navy">Create Session</h2>
            {err && <div className="rounded bg-red-50 p-2 text-sm text-red-700">{err}</div>}
            {exams.length === 0 ? (
              <p className="text-sm text-amber-700">No active exam has enough active questions yet. Add questions under Exams first.</p>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Select Active Exam *</label>
                  <select
                    value={examId}
                    onChange={(e) => {
                      setExamId(e.target.value);
                      const found = exams.find((x) => x.id === e.target.value);
                      if (found) setDuration(String(found.duration_minutes));
                    }}
                    className="mt-1 w-full rounded border px-3 py-2 text-sm"
                  >
                    {exams.map((ex) => (
                      <option key={ex.id} value={ex.id}>{ex.name} ({ex.active_question_count} Qs)</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Session Label (optional)</label>
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Auto-generated if blank" className="mt-1 w-full rounded border px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Duration (minutes)</label>
                  <input type="number" min={1} max={300} value={duration} onChange={(e) => setDuration(e.target.value)} required className="mt-1 w-full rounded border px-3 py-2 text-sm" />
                </div>
              </>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="rounded border px-4 py-2 text-sm">Cancel</button>
              {exams.length > 0 && (
                <button type="submit" disabled={saving} className="rounded bg-navy px-4 py-2 text-sm font-medium text-white">{saving ? 'Creating...' : 'Create Ready Session'}</button>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
