'use client';

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  Award,
  BarChart3,
  CheckCircle2,
  Maximize2,
  Minimize2,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import { createSupabaseBrowserClient } from '@/lib/supabase/browser';
import { CompanyLogo, Logo } from '@/components/ui/Logo';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { formatDateTimeIST, formatElapsed, formatSessionTitle } from '@/lib/format';
import { getCountdownBand, playTimerAlert } from '@/lib/sound';
import { useScreenWakeLock } from '@/lib/useWakeLock';

function renderSessionTitle(name: string | null | undefined) {
  const formatted = formatSessionTitle(name);
  const parts = formatted.split(/(\b\d+(?:st|nd|rd|th)\b)/gi);
  return parts.map((part, idx) => {
    const match = part.match(/^(\d+)(st|nd|rd|th)$/i);
    if (!match) return <Fragment key={idx}>{part}</Fragment>;
    return (
      <Fragment key={idx}>
        {match[1]}
        <sup className="ml-[1px] text-[0.55em] font-semibold">{match[2]}</sup>
      </Fragment>
    );
  });
}

export default function BigScreenPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [darkMode, setDarkMode] = useState(true);
  const [soundOn, setSoundOn] = useState(true);
  const [endOpen, setEndOpen] = useState(false);
  const [ending, setEnding] = useState(false);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsIdle, setControlsIdle] = useState(false);
  const [milestoneMsg, setMilestoneMsg] = useState<string | null>(null);
  const offsetMsRef = useRef(0);
  const warned5mRef = useRef(false);
  const warned1mRef = useRef(false);
  const soundOnRef = useRef(true);
  const reachedMilestonesRef = useRef<Set<string>>(new Set());
  const milestoneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keep projector / display awake while the exam session is live
  const wakeLock = useScreenWakeLock(data?.mode === 'live');

  // #2: Track browser fullscreen state
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if fullscreen is blocked by browser policy
    }
  }

  // #5: Auto-hide top-right controls after 10s of mouse/touch inactivity
  useEffect(() => {
    const resetIdle = () => {
      setControlsIdle(false);
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      idleTimerRef.current = setTimeout(() => setControlsIdle(true), 10000);
    };
    resetIdle();
    window.addEventListener('mousemove', resetIdle);
    window.addEventListener('pointerdown', resetIdle);
    window.addEventListener('keydown', resetIdle);
    return () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      window.removeEventListener('mousemove', resetIdle);
      window.removeEventListener('pointerdown', resetIdle);
      window.removeEventListener('keydown', resetIdle);
    };
  }, []);

  // #3: Live milestone ticker (completion % & submission milestones)
  useEffect(() => {
    if (data?.mode !== 'live' || !data.leaderboard) return;
    const lbNow = data.leaderboard;
    const comp = Number(lbNow.avg_completion_pct ?? 0);
    const sub = Number(lbNow.submitted_count ?? 0);
    const total = Number(lbNow.approved_count ?? 0);

    const triggerMilestone = (key: string, msg: string) => {
      if (reachedMilestonesRef.current.has(key)) return;
      reachedMilestonesRef.current.add(key);
      setMilestoneMsg(msg);
      if (milestoneTimerRef.current) clearTimeout(milestoneTimerRef.current);
      milestoneTimerRef.current = setTimeout(() => setMilestoneMsg(null), 5500);
    };

    if (total > 0 && sub === total) {
      triggerMilestone('sub_100', `All ${total} participants have submitted!`);
    } else if (total >= 2 && sub >= Math.ceil(total / 2)) {
      triggerMilestone('sub_50', `${sub} of ${total} participants have submitted!`);
    } else if (comp >= 75) {
      triggerMilestone('comp_75', '75% of exam questions completed across the room!');
    } else if (comp >= 50) {
      triggerMilestone('comp_50', 'Halfway there — 50% of questions completed!');
    } else if (comp >= 25) {
      triggerMilestone('comp_25', '25% of exam questions completed across the room!');
    }
  }, [data]);

  useEffect(() => {
    soundOnRef.current = soundOn;
  }, [soundOn]);

  const loadData = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/sessions/${sessionId}/leaderboard`, { cache: 'no-store' });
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
    let expiredTriggered = false;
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
      if (rem <= 0) {
        setEndOpen(false);
        if (!expiredTriggered) {
          expiredTriggered = true;
          loadData();
        }
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [data, loadData]);

  // Once timer hits 00:00 in live mode, poll rapidly until summary mode is ready
  useEffect(() => {
    if (data?.mode !== 'live' || remainingSec !== 0) return;
    const t = setInterval(() => {
      loadData();
    }, 1500);
    return () => clearInterval(t);
  }, [data?.mode, remainingSec, loadData]);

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

  const bg = darkMode
    ? 'bg-gradient-to-br from-[#09182f] via-navy-projector to-[#10294a] text-white'
    : 'bg-gradient-to-br from-slate-50 via-white to-sky-50/60 text-slate-900';
  const cardBg = darkMode
    ? 'bg-white/[0.06] ring-1 ring-white/12 backdrop-blur-md'
    : 'bg-white ring-1 ring-slate-200/90 shadow-sm';
  const muted = darkMode ? 'text-sky-200/75' : 'text-slate-500';
  const btnCls = darkMode
    ? 'inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-4 py-2 text-body-desktop font-medium text-white ring-1 ring-white/15 hover:bg-white/20 transition-colors'
    : 'inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-body-desktop font-medium text-slate-800 ring-1 ring-slate-300 hover:bg-slate-100 transition-colors';

  if (!data) {
    return (
      <div className={`fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 p-8 ${bg}`}>
        <Logo variant={darkMode ? 'white' : 'navy'} />
        <p className={`text-section ${muted}`}>{error || 'Loading live screen...'}</p>
      </div>
    );
  }

  // =========================================================================
  // SUMMARY MODE (Session Completed — Executive Projector View)
  // =========================================================================
  if (data.mode === 'summary') {
    const s = data.summary;
    const holders = (s.all_time_best?.holders || []).join(', ');
    const distribution: { label: string; count: number; is_not_participated?: boolean }[] = s.distribution || [];
    const maxBucket = Math.max(1, ...distribution.map((b) => b.count));

    return (
      <div className={`fixed inset-0 z-50 flex flex-col justify-between overflow-y-auto p-8 lg:p-10 ${bg}`}>
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
          <div className="flex flex-wrap items-center gap-4">
            <CompanyLogo size="md" framed />
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                    darkMode
                      ? 'bg-emerald-400/15 text-emerald-300 ring-1 ring-emerald-400/30'
                      : 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Session completed
                </span>
                {s.completed_at && (
                  <span className={`text-xs ${muted}`}>{formatDateTimeIST(s.completed_at)}</span>
                )}
              </div>
              <h1 className="text-3xl font-bold tracking-tight lg:text-4xl">{renderSessionTitle(s.session_name)}</h1>
            </div>
          </div>
          <div
            className={`flex flex-wrap gap-2 transition-opacity duration-300 ${
              controlsIdle ? 'opacity-20 hover:opacity-100' : 'opacity-100'
            }`}
          >
            <button type="button" onClick={toggleFullscreen} className={btnCls} aria-label="Toggle fullscreen">
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              {isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            </button>
            <Link href="/admin/reports" className={btnCls}>
              <BarChart3 className="h-4 w-4" aria-hidden="true" />
              View Reports
            </Link>
            <button type="button" onClick={() => setDarkMode(!darkMode)} className={btnCls}>
              {darkMode ? 'Light theme' : 'Dark theme'}
            </button>
            <Link
              href={`/admin/sessions/${sessionId}`}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-body-desktop font-semibold shadow-sm transition-colors ${
                darkMode
                  ? 'bg-sky-400 text-slate-950 hover:bg-sky-300'
                  : 'bg-navy text-white hover:bg-navy-light'
              }`}
            >
              Back to session
            </Link>
          </div>
        </div>

        {/* Main Content Grid: Hero Top Performer Spotlight + Metrics + Vertical Score Distribution */}
        <div className="my-auto grid gap-6 py-6 lg:grid-cols-12">
          {/* Left: Top Performer Hero Spotlight */}
          <div
            className={`relative flex flex-col justify-between overflow-hidden rounded-3xl p-8 lg:col-span-5 ${
              darkMode
                ? 'bg-gradient-to-br from-amber-500/15 via-white/[0.07] to-emerald-500/10 ring-1 ring-amber-300/30'
                : 'bg-gradient-to-br from-amber-50 via-white to-emerald-50/70 ring-1 ring-amber-200 shadow-md'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 text-sm font-semibold uppercase tracking-wider text-amber-400">
                <Trophy className="h-5 w-5" aria-hidden="true" />
                <span>Top Performer</span>
              </div>
              {s.is_new_record && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-3 py-1 text-xs font-bold text-slate-950 shadow-sm">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  All-Time Record
                </span>
              )}
            </div>

            <div className="my-8">
              {s.top_scorers?.length > 0 ? (
                <div className="space-y-4">
                  {s.top_scorers.map((t: any, idx: number) => (
                    <div key={idx} className="space-y-1">
                      <div
                        className={`text-4xl font-bold tracking-tight lg:text-5xl ${
                          darkMode ? 'text-emerald-300' : 'text-emerald-700'
                        }`}
                      >
                        {t.full_name}
                      </div>
                      <div className="text-6xl font-extrabold tabular-nums tracking-tight lg:text-7xl">
                        {t.score_percentage}%
                      </div>
                      {t.time_taken_seconds !== null && t.time_taken_seconds !== undefined && (
                        <div className={`text-sm font-medium tabular-nums ${muted}`}>
                          Time taken: {formatElapsed(Number(t.time_taken_seconds))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-4xl font-semibold opacity-60">No submissions</div>
              )}
            </div>

            <div className={`border-t pt-4 ${darkMode ? 'border-white/10' : 'border-slate-200'}`}>
              <div className={`text-xs font-medium uppercase tracking-wider ${muted}`}>All-Time Best</div>
              <div className="mt-1 flex items-baseline gap-3">
                <span className="text-2xl font-bold tabular-nums text-amber-400">
                  {s.all_time_best?.score_percentage !== null && s.all_time_best?.score_percentage !== undefined
                    ? `${s.all_time_best.score_percentage}%`
                    : '—'}
                </span>
                {holders && <span className="truncate text-base font-semibold">{holders}</span>}
              </div>
            </div>
          </div>

          {/* Right: 3 KPI Tiles + Vertical Score Distribution Chart */}
          <div className="flex flex-col gap-6 lg:col-span-7">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className={`rounded-2xl p-6 ${cardBg}`}>
                <div className={`flex items-center gap-2 text-xs font-semibold uppercase tracking-wider ${muted}`}>
                  <Users className="h-4 w-4" aria-hidden="true" />
                  Participants
                </div>
                <div className="mt-3 text-5xl font-bold tabular-nums">{s.participant_count}</div>
              </div>

              <div className={`rounded-2xl p-6 ${cardBg}`}>
                <div className={`flex items-center gap-2 text-xs font-semibold uppercase tracking-wider ${muted}`}>
                  <BarChart3 className="h-4 w-4" aria-hidden="true" />
                  Session Average
                </div>
                <div className="mt-3 text-5xl font-bold tabular-nums text-sky-400">
                  {s.average_score !== null ? `${s.average_score}%` : '—'}
                </div>
              </div>

              <div className={`rounded-2xl p-6 ${cardBg}`}>
                <div className={`flex items-center gap-2 text-xs font-semibold uppercase tracking-wider ${muted}`}>
                  <Award className="h-4 w-4" aria-hidden="true" />
                  Outstanding
                </div>
                <div className="mt-3 text-5xl font-bold tabular-nums text-emerald-400">
                  {s.participant_count > 0
                    ? `${Math.round(((distribution.find((b) => b.label === '80–100%')?.count ?? 0) / s.participant_count) * 100)}%`
                    : '—'}
                </div>
                <div className={`mt-1.5 text-xs ${muted}`}>
                  {distribution.find((b) => b.label === '80–100%')?.count ?? 0} of {s.participant_count} scored 80%+
                </div>
              </div>
            </div>

            {/* Vertical Score Distribution Chart (Anonymous Aggregate) */}
            <div className={`flex flex-1 flex-col justify-between rounded-3xl p-6 ${cardBg}`}>
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold">Score Distribution (Anonymous)</h2>
                <span className={`text-xs ${muted}`}>Number of participants per band</span>
              </div>

              <div
                className={`mt-6 grid h-48 items-end gap-4 px-2 sm:gap-6 sm:px-4 ${
                  distribution.length >= 5 ? 'grid-cols-5' : 'grid-cols-4'
                }`}
              >
                {distribution.map((bucket) => {
                  const pctH = bucket.count === 0 ? 6 : Math.max(16, Math.round((bucket.count / maxBucket) * 100));
                  const barColor = bucket.is_not_participated
                    ? 'from-slate-500 to-slate-400'
                    : bucket.label === '<40%'
                      ? 'from-indigo-400 to-slate-400'
                      : bucket.label === '40–59%'
                        ? 'from-amber-500 to-amber-400'
                        : bucket.label === '60–79%'
                          ? 'from-sky-500 to-sky-400'
                          : 'from-emerald-500 to-emerald-400';
                  const tierName = bucket.is_not_participated
                    ? ''
                    : bucket.label === '<40%'
                      ? 'Average'
                      : bucket.label === '40–59%'
                        ? 'Good'
                        : bucket.label === '60–79%'
                          ? 'Excellent'
                          : 'Outstanding';
                  return (
                    <div key={bucket.label} className="flex h-full flex-col items-center justify-end gap-2">
                      <span className="text-lg font-bold tabular-nums">{bucket.count}</span>
                      <div className="flex w-full max-w-[72px] flex-1 items-end">
                        <div
                          className={`w-full rounded-t-xl bg-gradient-to-t transition-all duration-500 ${
                            bucket.count === 0
                              ? darkMode
                                ? 'bg-white/10'
                                : 'bg-slate-200'
                              : barColor
                          }`}
                          style={{ height: `${pctH}%` }}
                        />
                      </div>
                      <div className="text-center leading-tight">
                        {tierName && <div className="text-xs font-semibold">{tierName}</div>}
                        <span className={`text-[11px] font-medium ${muted}`}>{bucket.label}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* #3: Live Milestone Ticker Pill */}
      {milestoneMsg && (
        <div
          role="status"
          className="pointer-events-none fixed bottom-16 left-1/2 z-[60] -translate-x-1/2 animate-bounce"
        >
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-2xl ring-2 ring-white/40">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>{milestoneMsg}</span>
          </div>
        </div>
      )}

      {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4">
          <Logo variant={darkMode ? 'white' : 'navy'} />
          <span className={`text-xs font-medium tracking-wide ${muted}`}>
            Designed &amp; Developed by Power Plant - C&amp;I Team
          </span>
        </div>
      </div>
    );
  }

  // =========================================================================
  // LIVE MODE (Exam In Progress — Vertical Standings + Average Completion %)
  // =========================================================================
  const lb = data.leaderboard;
  const band = remainingSec !== null ? getCountdownBand(remainingSec) : 'normal';
  const timerColor =
    band === 'danger'
      ? darkMode
        ? 'text-red-400'
        : 'text-red-600'
      : band === 'warning'
        ? darkMode
          ? 'text-amber-300'
          : 'text-amber-600'
        : darkMode
          ? 'text-emerald-400'
          : 'text-emerald-600';

  const topParticipants: {
    rank: number;
    display_key: string;
    full_name: string;
    score_percentage: number;
    time_taken_seconds?: number;
  }[] = lb.top_participants || [];
  const unlabelledCount: number = lb.unlabelled_bar_count || 0;
  const avgCompletionPct: number = Number(lb.avg_completion_pct ?? 0);
  const submittedCount: number = Number(lb.submitted_count ?? 0);
  const disconnectedCount: number = Number(lb.disconnected_count ?? 0);

  return (
    <div className={`fixed inset-0 z-50 flex flex-col justify-between overflow-y-auto p-6 lg:p-8 ${bg}`}>
      {/* Header */}
      <div className="grid items-center gap-4 border-b border-white/10 pb-5 lg:grid-cols-[1fr_auto_1fr]">
        <div className="flex flex-wrap items-center gap-4">
          <CompanyLogo size="md" framed />
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-400" aria-hidden="true" />
              <p className={`text-xs font-semibold uppercase tracking-wider ${muted}`}>Live examination</p>
              {wakeLock.active && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                    darkMode
                      ? 'bg-emerald-400/15 text-emerald-200 ring-1 ring-emerald-400/30'
                      : 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                  }`}
                  title="Screen Wake Lock is active so the display won't sleep during the exam"
                >
                  Screen awake
                </span>
              )}
              {disconnectedCount > 0 && (
                <span
                  role="status"
                  className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-2.5 py-0.5 text-xs font-semibold text-amber-300 ring-1 ring-amber-400/40"
                >
                  <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                  {disconnectedCount} disconnected
                </span>
              )}
            </div>
            <h1 className="truncate text-2xl font-bold tracking-tight xl:text-3xl">{renderSessionTitle(lb.session_name)}</h1>
          </div>
        </div>

        {/* Centered Aesthetic Session Code */}
        <div className="flex justify-center">
          {lb.session_code && (
            <div
              className={`flex flex-col items-center rounded-2xl px-6 py-2.5 backdrop-blur-md ${
                darkMode
                  ? 'bg-gradient-to-b from-sky-400/15 to-white/[0.04] ring-1 ring-sky-300/35 shadow-[0_0_28px_rgba(56,189,248,0.14)]'
                  : 'bg-gradient-to-b from-sky-50 to-white ring-1 ring-sky-200 shadow-sm'
              }`}
            >
              <span
                className={`text-[10px] font-semibold uppercase tracking-[0.24em] ${
                  darkMode ? 'text-sky-300/90' : 'text-sky-700'
                }`}
              >
                Session code
              </span>
              <span
                className={`mt-0.5 pl-[0.28em] font-mono text-3xl font-extrabold tracking-[0.28em] tabular-nums xl:text-4xl ${
                  darkMode ? 'text-white' : 'text-navy'
                }`}
              >
                {lb.session_code}
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-6">
          <div className="text-right">
            <div className={`text-xs font-medium uppercase tracking-wider ${muted}`}>
              {band === 'danger' ? 'Final minute' : band === 'warning' ? 'Last 5 minutes' : 'Time remaining'}
            </div>
            <div className={`font-mono text-5xl font-extrabold tabular-nums transition-colors duration-200 ${timerColor}`}>
              {remainingSec !== null ? formatElapsed(remainingSec) : '--:--'}
            </div>
          </div>
          <div
            className={`flex flex-col gap-2 transition-opacity duration-300 ${
              controlsIdle && !endOpen ? 'opacity-15 hover:opacity-100' : 'opacity-100'
            }`}
          >
            <div className="flex gap-2">
              <button
                type="button"
                onClick={toggleFullscreen}
                className={btnCls}
                aria-label="Toggle fullscreen"
              >
                {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                {isFullscreen ? 'Exit' : 'Full'}
              </button>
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
                {soundOn ? 'Sound' : 'Muted'}
              </button>
              <button type="button" onClick={() => setDarkMode(!darkMode)} className={btnCls}>
                {darkMode ? 'Light' : 'Dark'}
              </button>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setEndOpen(true)}
                className="inline-flex flex-1 items-center justify-center rounded-xl bg-red-600 px-4 py-2 text-body-desktop font-medium text-white hover:bg-red-700 transition-colors"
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

      {/* 4 KPI Cards including Average Completion % */}
      <div className="my-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className={`rounded-2xl p-5 ${cardBg}`}>
          <div className={`text-xs font-semibold uppercase tracking-wider ${muted}`}>Participants</div>
          <div className="mt-1.5 flex items-baseline gap-2.5">
            <span className="text-4xl font-bold tabular-nums">{lb.approved_count}</span>
            <span className={`text-xs font-medium ${muted}`}>{submittedCount} submitted</span>
          </div>
        </div>

        <div className={`rounded-2xl p-5 ${cardBg}`}>
          <div className={`text-xs font-semibold uppercase tracking-wider ${muted}`}>Average completion</div>
          <div className="mt-1.5 text-4xl font-bold tabular-nums text-emerald-400">{avgCompletionPct}%</div>
          <div className={`mt-2 h-2 w-full overflow-hidden rounded-full ${darkMode ? 'bg-white/10' : 'bg-slate-200'}`}>
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-sky-400 transition-all duration-500"
              style={{ width: `${Math.min(100, avgCompletionPct)}%` }}
            />
          </div>
        </div>

        <div className={`rounded-2xl p-5 ${cardBg}`}>
          <div className={`text-xs font-semibold uppercase tracking-wider ${muted}`}>Live average</div>
          <div className="mt-1.5 text-4xl font-bold tabular-nums">
            {lb.average_score !== null ? `${lb.average_score}%` : '—'}
          </div>
        </div>

        <div className={`rounded-2xl p-5 ${cardBg}`}>
          <div className={`text-xs font-semibold uppercase tracking-wider ${muted}`}>Peak score</div>
          <div className="mt-1.5 text-4xl font-bold tabular-nums text-sky-400">
            {lb.peak_score !== null ? `${lb.peak_score}%` : '—'}
          </div>
        </div>
      </div>

      {/* Vertical Standings Chart */}
      <div className={`flex flex-1 flex-col justify-between rounded-3xl p-6 ${cardBg}`}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h2 className="text-section font-semibold">Live standings</h2>
            <span className={`text-xs font-medium ${muted}`}>Top 50% (max 10)</span>
          </div>
          {unlabelledCount > 0 && (
            <span className={`rounded-full px-3 py-1 text-xs font-medium ${darkMode ? 'bg-white/10 text-sky-200' : 'bg-slate-100 text-slate-600'}`}>
              +{unlabelledCount} other participant{unlabelledCount === 1 ? '' : 's'} active
            </span>
          )}
        </div>

        {topParticipants.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center py-12 text-center">
            <p className={`text-lg font-medium ${muted}`}>
              Waiting for participants to answer questions…
            </p>
          </div>
        ) : (
          <div
            className={`flex flex-1 items-end justify-center overflow-x-auto px-2 pb-2 pt-6 ${
              topParticipants.length > 6 ? 'gap-3 sm:gap-4' : 'gap-4 sm:gap-6'
            }`}
          >
            {topParticipants.map((p) => {
              const barH = Math.max(10, Math.min(100, p.score_percentage));
              const medalCls =
                p.rank === 1
                  ? 'from-amber-500 via-amber-400 to-yellow-300'
                  : p.rank === 2
                    ? 'from-slate-400 via-slate-300 to-slate-200'
                    : p.rank === 3
                      ? 'from-orange-500 via-amber-600 to-orange-400'
                      : 'from-sky-600 via-sky-500 to-sky-400';

              return (
                <div
                  key={p.display_key}
                  className={`flex h-72 shrink-0 flex-col items-center justify-end gap-2 ${
                    topParticipants.length > 6 ? 'w-20 sm:w-24' : 'w-24 sm:w-28'
                  }`}
                >
                  <div className="text-center">
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        p.rank === 1
                          ? 'bg-amber-400 text-slate-950'
                          : darkMode
                            ? 'bg-white/15 text-white'
                            : 'bg-slate-200 text-slate-800'
                      }`}
                    >
                      #{p.rank}
                    </span>
                    <div className="mt-1 font-mono text-xl font-extrabold tabular-nums text-sky-400">
                      {p.score_percentage}%
                    </div>
                  </div>

                  <div className="flex w-14 flex-1 items-end sm:w-16">
                    <div
                      className={`w-full rounded-t-2xl bg-gradient-to-t shadow-lg transition-all duration-500 ease-out ${medalCls}`}
                      style={{ height: `${barH}%` }}
                    />
                  </div>

                  <div className="w-full truncate text-center text-sm font-semibold" title={p.full_name}>
                    {p.full_name}
                  </div>
                </div>
              );
            })}

            {unlabelledCount > 0 && (
              <div className="flex h-72 shrink-0 flex-col items-center justify-end gap-2 pl-2">
                <div className={`text-xs font-semibold ${muted}`}>+{unlabelledCount}</div>
                <div className="flex flex-1 items-end gap-1.5">
                  {Array.from({ length: Math.min(unlabelledCount, 5) }).map((_, idx) => (
                    <div
                      key={idx}
                      aria-label="Participant progress bar"
                      className={`w-3 rounded-t-md ${darkMode ? 'bg-white/15' : 'bg-slate-300'}`}
                      style={{ height: `${22 + ((idx * 13) % 35)}%` }}
                    />
                  ))}
                </div>
                <div className={`text-xs font-medium ${muted}`}>Others</div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* #3: Live Milestone Ticker Pill */}
      {milestoneMsg && (
        <div
          role="status"
          className="pointer-events-none fixed bottom-16 left-1/2 z-[60] -translate-x-1/2 animate-bounce"
        >
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-2xl ring-2 ring-white/40">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>{milestoneMsg}</span>
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-2">
        <Logo variant={darkMode ? 'white' : 'navy'} />
        <span className={`text-xs font-medium tracking-wide ${muted}`}>
          Designed &amp; Developed by Power Plant - C&amp;I Team
        </span>
      </div>

      <ConfirmDialog
        open={endOpen}
        onClose={() => setEndOpen(false)}
        onConfirm={handleEndExam}
        title="End exam for everyone"
        description="Remaining in-progress attempts will be auto-submitted with their latest confirmed answers."
        confirmLabel="End exam"
        danger
        loading={ending}
      />
    </div>
  );
}
