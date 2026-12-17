'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { Trophy } from 'lucide-react';
import { createSupabaseBrowserClient } from '@/lib/supabase/browser';
import { getTimerBand } from '@/lib/exam';
import { Logo } from '@/components/ui/Logo';
import { formatElapsed } from '@/lib/format';

export default function BigScreenPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [darkMode, setDarkMode] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);
  const offsetMsRef = useRef(0);

  const loadData = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/sessions/${sessionId}/leaderboard`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not load live screen.');
        return;
      }
      if (json.mode === 'live' && json.leaderboard?.server_now) {
        offsetMsRef.current = new Date(json.leaderboard.server_now).getTime() - Date.now();
      }
      setError(null);
      setData(json);
    } catch {
      setError('Connection interrupted. Retrying automatically.');
    }
  }, [sessionId]);

  useEffect(() => {
    loadData();
    const poll = setInterval(loadData, 4000);

    let channel: any = null;
    try {
      const supabase = createSupabaseBrowserClient();
      channel = supabase
        .channel(`session:${sessionId}:ping`)
        .on('broadcast', { event: 'state_changed' }, () => {
          loadData();
        })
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

  const bg = darkMode ? 'bg-navy-projector text-white' : 'bg-slate-50 text-slate-900';
  const cardBg = darkMode ? 'bg-navy/70 ring-1 ring-white/10' : 'bg-white ring-1 ring-slate-200';
  const muted = darkMode ? 'text-slate-300' : 'text-slate-600';
  const btnCls = darkMode
    ? 'rounded-xl bg-white/10 px-4 py-2 text-body-desktop font-medium text-white hover:bg-white/20 transition-colors'
    : 'rounded-xl bg-white px-4 py-2 text-body-desktop font-medium text-slate-800 ring-1 ring-slate-300 hover:bg-slate-100 transition-colors';

  if (!data) {
    return (
      <div className={`fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 p-8 ${bg}`}>
        <Logo variant={darkMode ? 'white' : 'navy'} />
        <p className={`text-section ${muted}`}>{error || 'Loading live screen...'}</p>
      </div>
    );
  }

  if (data.mode === 'summary') {
    const s = data.summary;
    const holders = (s.all_time_best?.holders || []).join(', ');
    return (
      <div className={`fixed inset-0 z-50 flex flex-col justify-between overflow-y-auto p-10 transition-opacity duration-200 ${bg}`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className={`text-body-desktop font-medium ${muted}`}>Session completed</p>
            <h1 className="text-4xl font-semibold">{s.session_name}</h1>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setDarkMode(!darkMode)} className={btnCls}>
              {darkMode ? 'Light theme' : 'Dark theme'}
            </button>
            <Link href={`/admin/sessions/${sessionId}`} className={btnCls}>
              Back to session
            </Link>
          </div>
        </div>

        <div className="my-auto grid gap-6 py-8 md:grid-cols-2 lg:grid-cols-4">
          <div className={`rounded-2xl p-8 md:col-span-2 lg:col-span-1 ${cardBg}`}>
            <div className={`flex items-center gap-2 text-body-desktop font-medium ${muted}`}>
              <Trophy className="h-5 w-5 text-amber-400" /> Top scorer
            </div>
            {s.top_scorers?.length > 0 ? (
              <div className="mt-4 space-y-2">
                {s.top_scorers.map((t: any, idx: number) => (
                  <div key={idx}>
                    <div className="text-3xl font-semibold text-emerald-400">{t.full_name}</div>
                    <div className="text-5xl font-bold tabular-nums">{t.score_percentage}%</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-4 text-3xl font-semibold">—</div>
            )}
          </div>

          <div className={`rounded-2xl p-8 ${cardBg}`}>
            <div className={`text-body-desktop font-medium ${muted}`}>Participants</div>
            <div className="mt-4 text-6xl font-bold tabular-nums">{s.participant_count}</div>
          </div>

          <div className={`rounded-2xl p-8 ${cardBg}`}>
            <div className={`text-body-desktop font-medium ${muted}`}>Session average</div>
            <div className="mt-4 text-6xl font-bold tabular-nums">
              {s.average_score !== null ? `${s.average_score}%` : '—'}
            </div>
          </div>

          <div className={`rounded-2xl p-8 ${cardBg}`}>
            <div className={`text-body-desktop font-medium ${muted}`}>All-time best</div>
            <div className="mt-4 text-5xl font-bold tabular-nums text-amber-400">
              {s.all_time_best?.score_percentage !== null && s.all_time_best?.score_percentage !== undefined
                ? `${s.all_time_best.score_percentage}%`
                : '—'}
            </div>
            {holders && <div className="mt-2 text-xl font-semibold">{holders}</div>}
          </div>
        </div>

        <div className="flex items-center justify-between">
          <Logo variant={darkMode ? 'white' : 'navy'} />
          <span className={`text-caption ${muted}`}>Live room assessment</span>
        </div>
      </div>
    );
  }

  const lb = data.leaderboard;
  const band = getTimerBand(elapsedSec, lb.duration_minutes || 20);
  const timerColor =
    band === 'red'
      ? darkMode ? 'text-red-400' : 'text-red-600'
      : band === 'amber'
      ? darkMode ? 'text-amber-300' : 'text-amber-600'
      : darkMode ? 'text-emerald-400' : 'text-emerald-600';
  const topParticipants: { rank: number; display_key: string; full_name: string; score_percentage: number }[] =
    lb.top_participants || [];
  const unlabelledCount: number = lb.unlabelled_bar_count || 0;

  return (
    <div className={`fixed inset-0 z-50 flex flex-col overflow-y-auto p-8 ${bg}`}>
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1">
          <p className={`text-caption font-medium ${muted}`}>Live examination</p>
          <h1 className="text-3xl font-semibold">{lb.session_name}</h1>
        </div>

        <div className="flex items-center gap-6">
          <div className="text-right">
            <div className={`text-caption ${muted}`}>Elapsed / {lb.duration_minutes} min</div>
            <div className={`font-mono text-5xl font-bold tabular-nums transition-colors duration-200 ${timerColor}`}>
              {formatElapsed(elapsedSec)}
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <button type="button" onClick={() => setDarkMode(!darkMode)} className={btnCls}>
              {darkMode ? 'Light mode' : 'Dark mode'}
            </button>
            <Link href={`/admin/sessions/${sessionId}`} className={`${btnCls} text-center`}>
              Exit
            </Link>
          </div>
        </div>
      </div>

      <div className="my-6 grid grid-cols-3 gap-4">
        <div className={`rounded-2xl p-5 ${cardBg}`}>
          <div className={`text-caption font-medium ${muted}`}>Participants</div>
          <div className="mt-1 text-4xl font-bold tabular-nums">{lb.approved_count}</div>
        </div>
        <div className={`rounded-2xl p-5 ${cardBg}`}>
          <div className={`text-caption font-medium ${muted}`}>Live average</div>
          <div className="mt-1 text-4xl font-bold tabular-nums">
            {lb.average_score !== null ? `${lb.average_score}%` : '—'}
          </div>
        </div>
        <div className={`rounded-2xl p-5 ${cardBg}`}>
          <div className={`text-caption font-medium ${muted}`}>Peak score</div>
          <div className="mt-1 text-4xl font-bold tabular-nums text-sky">
            {lb.peak_score !== null ? `${lb.peak_score}%` : '—'}
          </div>
        </div>
      </div>

      <div className={`flex-1 rounded-2xl p-6 ${cardBg}`}>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-section">Live standings (top 20%, max 10)</h2>
          <span className={`text-caption ${muted}`}>Lower bars stay unlabelled for privacy</span>
        </div>

        <div className="space-y-3.5">
          {topParticipants.map((p) => (
            <div key={p.display_key} className="transition-all duration-200 ease-out">
              <div className="mb-1 flex items-center justify-between text-lg font-semibold">
                <span>
                  <span className="mr-2 tabular-nums opacity-75">#{p.rank}</span>
                  {p.full_name}
                </span>
                <span className="font-mono tabular-nums text-sky">{p.score_percentage}%</span>
              </div>
              <div className={`h-7 w-full overflow-hidden rounded-xl ${darkMode ? 'bg-white/10' : 'bg-slate-200'}`}>
                <div
                  className="h-full rounded-xl bg-sky transition-all duration-200 ease-out"
                  style={{ width: `${Math.max(4, Math.min(100, p.score_percentage))}%` }}
                />
              </div>
            </div>
          ))}

          {unlabelledCount > 0 && (
            <div className="pt-4">
              <div className={`mb-2 text-caption font-medium ${muted}`}>
                Other participants ({unlabelledCount})
              </div>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8">
                {Array.from({ length: unlabelledCount }).map((_, idx) => (
                  <div
                    key={idx}
                    aria-label="Participant progress bar"
                    className={`h-5 rounded-lg ${darkMode ? 'bg-white/15' : 'bg-slate-300'}`}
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
