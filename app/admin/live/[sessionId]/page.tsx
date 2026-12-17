'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { createSupabaseBrowserClient } from '@/lib/supabase/browser';
import { getTimerBand } from '@/lib/exam';

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export default function BigScreenPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [darkMode, setDarkMode] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);
  const offsetMsRef = useRef(0);

  const loadData = useCallback(async () => {
    const res = await fetch(`/api/admin/sessions/${sessionId}/leaderboard`);
    const json = await res.json();
    if (!res.ok) { setError(json.error || 'Failed to load leaderboard'); return; }
    if (json.mode === 'live' && json.leaderboard?.server_now) {
      offsetMsRef.current = new Date(json.leaderboard.server_now).getTime() - Date.now();
    }
    setData(json);
  }, [sessionId]);

  useEffect(() => {
    loadData();
    const poll = setInterval(loadData, 4000);

    // Optional Realtime broadcast listener for PII-free "state_changed" pings
    let channel: any = null;
    try {
      const supabase = createSupabaseBrowserClient();
      channel = supabase
        .channel(`session:${sessionId}:ping`)
        .on('broadcast', { event: 'state_changed' }, () => { loadData(); })
        .subscribe();
    } catch {
      // Polling fallback handles updates
    }

    return () => {
      clearInterval(poll);
      if (channel) channel.unsubscribe();
    };
  }, [sessionId, loadData]);

  useEffect(() => {
    if (data?.mode !== 'live' || !data.leaderboard?.started_at) return;
    const startMs = new Date(data.leaderboard.started_at).getTime();
    const tick = () => setElapsedSec((Date.now() + offsetMsRef.current - startMs) / 1000);
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [data]);

  const bg = darkMode ? 'bg-slate-950 text-white' : 'bg-white text-slate-950';
  const cardBg = darkMode ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200';
  const muted = darkMode ? 'text-slate-400' : 'text-slate-500';

  if (!data) {
    return <div className={`fixed inset-0 z-50 flex items-center justify-center text-xl ${bg}`}>{error || 'Loading live screen...'}</div>;
  }

  if (data.mode === 'summary') {
    const s = data.summary;
    const holders = (s.all_time_best?.holders || []).join(', ');
    return (
      <div className={`fixed inset-0 z-50 flex flex-col justify-between overflow-y-auto p-10 ${bg}`}>
        <div className="flex items-center justify-between">
          <div>
            <div className={`text-sm font-semibold uppercase tracking-widest ${muted}`}>Session Completed</div>
            <h1 className="text-4xl font-bold">{s.session_name}</h1>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setDarkMode(!darkMode)} className="rounded-lg border px-4 py-2 text-sm">
              {darkMode ? 'Light Theme' : 'Dark Theme'}
            </button>
            <Link href={`/admin/sessions/${sessionId}`} className="rounded-lg border px-4 py-2 text-sm">Back to Session</Link>
          </div>
        </div>

        <div className="my-auto grid gap-6 py-8 md:grid-cols-2 lg:grid-cols-4">
          <div className={`rounded-2xl border p-8 ${cardBg}`}>
            <div className={`text-sm uppercase tracking-wider ${muted}`}>Top Scorer</div>
            {s.top_scorers?.length > 0 ? (
              <div className="mt-3 space-y-1">
                {s.top_scorers.map((t: any, idx: number) => (
                  <div key={idx}>
                    <div className="text-3xl font-bold text-emerald-500">{t.full_name}</div>
                    <div className="text-5xl font-extrabold">{t.score_percentage}%</div>
                  </div>
                ))}
              </div>
            ) : <div className="mt-3 text-3xl font-bold">—</div>}
          </div>

          <div className={`rounded-2xl border p-8 ${cardBg}`}>
            <div className={`text-sm uppercase tracking-wider ${muted}`}>Participants</div>
            <div className="mt-4 text-6xl font-extrabold">{s.participant_count}</div>
          </div>

          <div className={`rounded-2xl border p-8 ${cardBg}`}>
            <div className={`text-sm uppercase tracking-wider ${muted}`}>Session Average</div>
            <div className="mt-4 text-6xl font-extrabold">{s.average_score !== null ? `${s.average_score}%` : '—'}</div>
          </div>

          <div className={`rounded-2xl border p-8 ${cardBg}`}>
            <div className={`text-sm uppercase tracking-wider ${muted}`}>All-Time Best</div>
            <div className="mt-3 text-5xl font-extrabold text-amber-500">
              {s.all_time_best?.score_percentage !== null && s.all_time_best?.score_percentage !== undefined
                ? `${s.all_time_best.score_percentage}%`
                : '—'}
            </div>
            {holders && <div className="mt-2 text-xl font-semibold">{holders}</div>}
          </div>
        </div>

        <div className={`text-center text-xs ${muted}`}>SkillGauge Live Assessment</div>
      </div>
    );
  }

  const lb = data.leaderboard;
  const band = getTimerBand(elapsedSec, lb.duration_minutes || 20);
  const timerColor =
    band === 'red' ? 'text-red-500' : band === 'amber' ? 'text-amber-400' : 'text-emerald-500';
  const topParticipants: { rank: number; display_key: string; full_name: string; score_percentage: number }[] =
    lb.top_participants || [];
  const unlabelledCount: number = lb.unlabelled_bar_count || 0;

  return (
    <div className={`fixed inset-0 z-50 flex flex-col overflow-y-auto p-8 ${bg}`}>
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-700/30 pb-5">
        <div>
          <div className={`text-xs font-semibold uppercase tracking-widest ${muted}`}>Live Examination</div>
          <h1 className="text-3xl font-bold">{lb.session_name}</h1>
        </div>

        <div className="flex items-center gap-6">
          <div className="text-right">
            <div className={`text-xs uppercase ${muted}`}>Elapsed / {lb.duration_minutes}m</div>
            <div className={`font-mono text-5xl font-extrabold ${timerColor}`}>{fmtTime(elapsedSec)}</div>
          </div>
          <div className="flex flex-col gap-1.5">
            <button onClick={() => setDarkMode(!darkMode)} className="rounded border px-3 py-1.5 text-xs">
              {darkMode ? 'Light Mode' : 'Dark Mode'}
            </button>
            <Link href={`/admin/sessions/${sessionId}`} className="rounded border px-3 py-1.5 text-center text-xs">Exit</Link>
          </div>
        </div>
      </div>

      <div className="my-6 grid grid-cols-3 gap-4">
        <div className={`rounded-xl border p-5 ${cardBg}`}>
          <div className={`text-xs uppercase ${muted}`}>Participants</div>
          <div className="mt-1 text-4xl font-extrabold">{lb.approved_count}</div>
        </div>
        <div className={`rounded-xl border p-5 ${cardBg}`}>
          <div className={`text-xs uppercase ${muted}`}>Live Average</div>
          <div className="mt-1 text-4xl font-extrabold">{lb.average_score !== null ? `${lb.average_score}%` : '—'}</div>
        </div>
        <div className={`rounded-xl border p-5 ${cardBg}`}>
          <div className={`text-xs uppercase ${muted}`}>Peak Score</div>
          <div className="mt-1 text-4xl font-extrabold text-emerald-500">{lb.peak_score !== null ? `${lb.peak_score}%` : '—'}</div>
        </div>
      </div>

      <div className={`flex-1 rounded-2xl border p-6 ${cardBg}`}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-bold">Live Standings (Top 20% — max 10)</h2>
          <span className={`text-xs ${muted}`}>Lower bars are unlabelled for privacy</span>
        </div>

        <div className="space-y-3">
          {topParticipants.map((p) => (
            <div key={p.display_key} className="transition-all duration-700 ease-out">
              <div className="mb-1 flex items-center justify-between text-lg font-semibold">
                <span>#{p.rank} {p.full_name}</span>
                <span className="font-mono text-emerald-500">{p.score_percentage}%</span>
              </div>
              <div className={`h-7 w-full overflow-hidden rounded-lg ${darkMode ? 'bg-slate-800' : 'bg-slate-200'}`}>
                <div
                  className="h-full rounded-lg bg-emerald-500 transition-all duration-700 ease-out"
                  style={{ width: `${Math.max(4, Math.min(100, p.score_percentage))}%` }}
                />
              </div>
            </div>
          ))}

          {unlabelledCount > 0 && (
            <div className="pt-3">
              <div className={`mb-2 text-xs uppercase tracking-wider ${muted}`}>Other Participants ({unlabelledCount})</div>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8">
                {Array.from({ length: unlabelledCount }).map((_, idx) => (
                  <div
                    key={idx}
                    aria-label="Participant bar"
                    className={`h-5 rounded ${darkMode ? 'bg-slate-700' : 'bg-slate-300'}`}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
