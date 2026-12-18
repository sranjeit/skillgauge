'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { Trophy, Volume2, VolumeX } from 'lucide-react';
import { createSupabaseBrowserClient } from '@/lib/supabase/browser';
import { Logo } from '@/components/ui/Logo';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { formatElapsed } from '@/lib/format';
import { getCountdownBand, playTimerAlert } from '@/lib/sound';

export default function BigScreenPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [darkMode, setDarkMode] = useState(true);
  const [soundOn, setSoundOn] = useState(true);
  const [endOpen, setEndOpen] = useState(false);
  const [ending, setEnding] = useState(false);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const offsetMsRef = useRef(0);
  const warned5mRef = useRef(false);
  const warned1mRef = useRef(false);
  const soundOnRef = useRef(true);

  useEffect(() => {
    soundOnRef.current = soundOn;
  }, [soundOn]);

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
    if (data?.mode !== 'live' || !data.leaderboard?.ends_at) return;
    const endMs = new Date(data.leaderboard.ends_at).getTime();
    const tick = () => {
      const rem = Math.max(0, Math.ceil((endMs - (Date.now() + offsetMsRef.current)) / 1000));
      setRemainingSec(rem);
      if (rem <= 300 && rem > 60 && !warned5mRef.current) {
        warned5mRef.current = true;
        if (soundOnRef.current) playTimerAlert('warning');
      }
      if (rem <= 60 && rem > 0 && !warned1mRef.current) {
        warned1mRef.current = true;
        if (soundOnRef.current) playTimerAlert('danger');
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [data]);

  async function handleEndExam() {
    setEnding(true);
    try {
      const res = await fetch(`/api/admin/sessions/${sessionId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'close' }),
      });
      if (!res.ok) {
        const j = await res.json();
        setError(j.error || 'Could not end exam.');
      } else {
        setEndOpen(false);
        await loadData();
      }
    } finally {
      setEnding(false);
    }
  }

  const bg = darkMode ? 'bg-navy-projector text-white' : 'bg-slate-50 text-slate-900';
  const cardBg = darkMode ? 'bg-navy/70 ring-1 ring-white/10' : 'bg-white ring-1 ring-slate-200';
  const muted = darkMode ? 'text-slate-300' : 'text-slate-600';
  const btnCls = darkMode
    ? 'inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-4 py-2 text-body-desktop font-medium text-white hover:bg-white/20 transition-colors'
    : 'inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-body-desktop font-medium text-slate-800 ring-1 ring-slate-300 hover:bg-slate-100 transition-colors';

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
  const band = remainingSec !== null ? getCountdownBand(remainingSec) : 'normal';
  const timerColor =
    band === 'danger'
      ? darkMode ? 'text-red-400' : 'text-red-600'
      : band === 'warning'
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
            <div className={`text-caption ${muted}`}>
              {band === 'danger'
                ? 'Final minute'
                : band === 'warning'
                ? 'Last 5 minutes'
                : 'Time remaining'}
            </div>
            <div className={`font-mono text-5xl font-bold tabular-nums transition-colors duration-200 ${timerColor}`}>
              {remainingSec !== null ? formatElapsed(remainingSec) : '--:--'}
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = !soundOn;
                  setSoundOn(next);
                  if (next) playTimerAlert('warning');
                }}
                className={btnCls}
                aria-label={soundOn ? 'Mute timer alerts' : 'Enable timer alerts'}
              >
                {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                {soundOn ? 'Sound on' : 'Muted'}
              </button>
              <button type="button" onClick={() => setDarkMode(!darkMode)} className={btnCls}>
                {darkMode ? 'Light' : 'Dark'}
              </button>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setEndOpen(true)}
                className="inline-flex items-center justify-center rounded-xl bg-red-600 px-4 py-2 text-body-desktop font-medium text-white hover:bg-red-700 transition-colors"
              >
                End exam
              </button>
              <Link href={`/admin/sessions/${sessionId}`} className={`${btnCls} justify-center`}>
                Exit
              </Link>
            </div>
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
          <h2 className="text-section">Live standings</h2>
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

      <ConfirmDialog
        open={endOpen}
        onClose={() => setEndOpen(false)}
        onConfirm={handleEndExam}
        title="End exam now"
        description="Any remaining in-progress participants will be auto-submitted using their saved answers, and the summary screen will appear."
        confirmLabel="End exam"
        danger
        loading={ending}
      />
    </div>
  );
}
