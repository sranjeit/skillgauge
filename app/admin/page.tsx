'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpRight,
  Award,
  BookOpen,
  Building2,
  ClipboardCheck,
  FileSpreadsheet,
  HelpCircle,
  Monitor,
  Plus,
  Radio,
  Sparkles,
  Upload,
  Users,
} from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Pill, type PillStatus } from '@/components/ui/Pill';
import { ErrorState, Skeleton } from '@/components/ui/States';
import { tokens } from '@/lib/design/tokens';
import { formatDateIST } from '@/lib/format';
import { getScoreRating } from '@/lib/exam';

interface RatingSlice {
  key: 'outstanding' | 'excellent' | 'good' | 'average';
  name: string;
  range: string;
  count: number;
  pct: number;
}

interface RecentSession {
  id: string;
  name: string;
  examName: string;
  status: PillStatus;
  createdAt: string;
  participants: number;
  avgScore: number | null;
}

interface DashboardData {
  metrics: {
    employees: number;
    departments: number;
    exams: number;
    questions: number;
    sessions: number;
    liveSessions: number;
    appeared: number;
    uniqueEmployeesAppeared: number;
    passed: number;
    failed: number;
    passPct: number;
    avgScore: number;
  };
  charts: {
    ratingBreakdown: RatingSlice[];
    departmentPass: { name: string; passPct: number; avgScore: number; total: number }[];
    examPass: { name: string; passPct: number; avgScore: number; total: number }[];
    monthlySessions: { month: string; count: number }[];
    participationTrend: { month: string; participants: number }[];
  };
  recentSessions: RecentSession[];
}

const RATING_COLORS: Record<RatingSlice['key'], string> = {
  outstanding: '#10b981', // emerald-500
  excellent: '#0284c7',   // sky-600
  good: '#f59e0b',        // amber-500
  average: '#64748b',     // slate-500
};

const RATING_BAR_BG: Record<RatingSlice['key'], string> = {
  outstanding: 'bg-emerald-500',
  excellent: 'bg-sky-600',
  good: 'bg-amber-500',
  average: 'bg-slate-400',
};

const TOOLTIP_STYLE = {
  backgroundColor: 'rgba(15, 23, 42, 0.94)',
  border: '1px solid rgba(148, 163, 184, 0.2)',
  borderRadius: '12px',
  color: '#f8fafc',
  fontSize: '12px',
  padding: '8px 12px',
  boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.25)',
};

export default function AdminDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/dashboard', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not load dashboard.');
      setData(json);
    } catch (e: any) {
      setError(e.message || 'Could not load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-32 w-full rounded-2xl" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-32 rounded-2xl" />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-12">
          <Skeleton className="h-80 rounded-2xl lg:col-span-5" />
          <Skeleton className="h-80 rounded-2xl lg:col-span-7" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return <ErrorState title="Could not load dashboard" description={error || 'Try again.'} onRetry={load} />;
  }

  const m = data.metrics;
  const c = data.charts;
  const recent = data.recentSessions || [];
  const coveragePct =
    m.employees > 0 ? Math.min(100, Math.round((m.uniqueEmployeesAppeared / m.employees) * 100)) : 0;
  const avgRating = m.appeared > 0 ? getScoreRating(m.avgScore) : null;
  const pieSlices = (c.ratingBreakdown || []).filter((s) => s.count > 0);

  return (
    <div className="space-y-6">
      {/* Hero Executive Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0a192f] via-navy to-[#163a66] p-6 text-white shadow-md sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-sky-400/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-1/3 h-52 w-52 rounded-full bg-emerald-400/10 blur-3xl"
        />

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-sky-200 ring-1 ring-white/15">
                <Sparkles className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                {formatDateIST(new Date().toISOString())}
              </span>
              {m.liveSessions > 0 && (
                <Link
                  href="/admin/sessions"
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/20 px-3 py-1 text-xs font-semibold text-emerald-200 ring-1 ring-emerald-300/35 transition-colors hover:bg-emerald-400/30"
                >
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-300" aria-hidden="true" />
                  {m.liveSessions} active session{m.liveSessions === 1 ? '' : 's'}
                </Link>
              )}
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Assessment Overview
            </h1>
            <p className="max-w-xl text-sm text-sky-100/80">
              Track workforce competency ratings, department performance, and live examination activity.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/admin/employees/import"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-semibold text-white ring-1 ring-white/20 backdrop-blur-sm transition-colors hover:bg-white/20"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Import employees
            </Link>
            <Link
              href="/admin/exams/new"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-semibold text-white ring-1 ring-white/20 backdrop-blur-sm transition-colors hover:bg-white/20"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              Import questions
            </Link>
            <Link
              href="/admin/exam-setup"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-navy shadow-sm transition-colors hover:bg-sky-50"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create session
            </Link>
          </div>
        </div>
      </section>

      {/* 4 Spotlight KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* 1. Target Achievement with Radial Gauge */}
        <Card className="relative overflow-hidden rounded-2xl border-slate-200/80 p-5 transition-shadow hover:shadow-md">
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Target Achieved
              </p>
              <div className="text-3xl font-bold tabular-nums text-slate-900">{m.passPct}%</div>
              <p className="text-xs text-slate-500 tabular-nums">
                <span className="font-semibold text-emerald-700">{m.passed}</span> of {m.appeared} attempts
              </p>
            </div>
            <RadialGauge pct={m.passPct} />
          </div>
        </Card>

        {/* 2. Average Score with 4-Tier Rating Pill */}
        <Card className="rounded-2xl border-slate-200/80 p-5 transition-shadow hover:shadow-md">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Average Score
              </p>
              <div className="text-3xl font-bold tabular-nums text-navy">
                {m.appeared > 0 ? `${m.avgScore}%` : '—'}
              </div>
              <div className="pt-0.5">
                {avgRating ? (
                  <Pill status={avgRating.status} />
                ) : (
                  <span className="text-xs text-slate-400">No attempts yet</span>
                )}
              </div>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sky-50 text-sky-700 ring-1 ring-sky-200/70">
              <Award className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>
        </Card>

        {/* 3. Assessments Completed & Workforce Coverage */}
        <Card className="rounded-2xl border-slate-200/80 p-5 transition-shadow hover:shadow-md">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Assessments Taken
              </p>
              <div className="text-3xl font-bold tabular-nums text-slate-900">{m.appeared}</div>
              <div className="space-y-1 pt-0.5">
                <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                  <span>{m.uniqueEmployeesAppeared} of {m.employees} employees</span>
                  <span className="font-semibold text-navy">{coveragePct}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-navy to-sky-500 transition-all duration-500"
                    style={{ width: `${coveragePct}%` }}
                  />
                </div>
              </div>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-navy/10 text-navy ring-1 ring-navy/15">
              <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>
        </Card>

        {/* 4. Exam Sessions */}
        <Card className="rounded-2xl border-slate-200/80 p-5 transition-shadow hover:shadow-md">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Total Sessions
              </p>
              <div className="text-3xl font-bold tabular-nums text-slate-900">{m.sessions}</div>
              <p className="text-xs text-slate-500">
                {m.liveSessions > 0 ? (
                  <span className="font-medium text-emerald-700">{m.liveSessions} live right now</span>
                ) : (
                  'Ready to schedule next'
                )}
              </p>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70">
              <Radio className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>
        </Card>
      </div>

      {/* Compact Clickable System Inventory Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <InventoryLink
          href="/admin/employees"
          icon={<Users className="h-4 w-4 text-navy" />}
          label="Registered employees"
          value={m.employees}
        />
        <InventoryLink
          href="/admin/departments"
          icon={<Building2 className="h-4 w-4 text-sky-700" />}
          label="Departments"
          value={m.departments}
        />
        <InventoryLink
          href="/admin/exams"
          icon={<BookOpen className="h-4 w-4 text-emerald-700" />}
          label="Active exams"
          value={m.exams}
        />
        <InventoryLink
          href="/admin/exams"
          icon={<HelpCircle className="h-4 w-4 text-amber-700" />}
          label="Questions in bank"
          value={m.questions}
        />
      </div>

      {/* Primary Analytics Row: Rating Donut (5 cols) + Department Performance (7 cols) */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="flex flex-col justify-between rounded-2xl border-slate-200/80 p-6 lg:col-span-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Performance Rating Mix</h2>
            <p className="text-xs text-slate-500">Distribution across all {m.appeared} completed assessments</p>
          </div>

          {m.appeared === 0 ? (
            <NoChartData />
          ) : (
            <div className="mt-4 grid items-center gap-4 sm:grid-cols-2">
              <div className="relative h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieSlices}
                      dataKey="count"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={54}
                      outerRadius={78}
                      paddingAngle={3}
                      strokeWidth={0}
                    >
                      {pieSlices.map((entry) => (
                        <Cell key={entry.key} fill={RATING_COLORS[entry.key]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      itemStyle={{ color: '#f8fafc' }}
                      formatter={(val: any, name: any) => [`${val} attempts`, name]}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-2xl font-bold tabular-nums text-slate-900">{m.appeared}</span>
                  <span className="text-[11px] font-medium text-slate-500">Total</span>
                </div>
              </div>

              <div className="space-y-3">
                {c.ratingBreakdown.map((item) => (
                  <div key={item.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 font-medium text-slate-800">
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${RATING_BAR_BG[item.key]}`}
                          aria-hidden="true"
                        />
                        {item.name}
                        <span className="text-[11px] font-normal text-slate-400">{item.range}</span>
                      </span>
                      <span className="font-semibold tabular-nums text-slate-900">
                        {item.count} <span className="font-normal text-slate-400">({item.pct}%)</span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${RATING_BAR_BG[item.key]}`}
                        style={{ width: `${item.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        <Card className="flex flex-col justify-between rounded-2xl border-slate-200/80 p-6 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Department Performance</h2>
              <p className="text-xs text-slate-500">Average score vs. target achievement by department</p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-medium text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-sky-500" />
                Avg score %
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-navy" />
                Target %
              </span>
            </div>
          </div>

          {c.departmentPass.length === 0 ? (
            <NoChartData />
          ) : (
            <div className="mt-4 h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={c.departmentPass} barGap={6}>
                  <defs>
                    <linearGradient id="deptAvgGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0ea5e9" stopOpacity={0.95} />
                      <stop offset="100%" stopColor="#38bdf8" stopOpacity={0.75} />
                    </linearGradient>
                    <linearGradient id="deptTargetGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#1b365d" stopOpacity={1} />
                      <stop offset="100%" stopColor="#2c5282" stopOpacity={0.85} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={tokens.colors.slate200} />
                  <XAxis
                    dataKey="name"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 12, fill: tokens.colors.slate500 }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: tokens.colors.slate500 }}
                    unit="%"
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                    contentStyle={TOOLTIP_STYLE}
                    itemStyle={{ color: '#f8fafc' }}
                    formatter={(val: any, name: any) => [`${val}%`, name]}
                  />
                  <Bar
                    dataKey="avgScore"
                    name="Avg score"
                    fill="url(#deptAvgGrad)"
                    radius={[8, 8, 0, 0]}
                    maxBarSize={36}
                  />
                  <Bar
                    dataKey="passPct"
                    name="Target achieved"
                    fill="url(#deptTargetGrad)"
                    radius={[8, 8, 0, 0]}
                    maxBarSize={36}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      {/* Secondary Analytics Row: Exam Performance + Participation Trend AreaChart + Monthly Sessions */}
      <div className="grid gap-6 lg:grid-cols-3">
        <ChartCard
          title="Exam Performance"
          description="Average score by active exam"
        >
          {c.examPass.length === 0 ? (
            <NoChartData />
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={c.examPass}>
                <defs>
                  <linearGradient id="examGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0284c7" />
                    <stop offset="100%" stopColor="#38bdf8" />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={tokens.colors.slate200} />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: tokens.colors.slate500 }} />
                <YAxis domain={[0, 100]} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: tokens.colors.slate500 }} unit="%" />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                  contentStyle={TOOLTIP_STYLE}
                  itemStyle={{ color: '#f8fafc' }}
                  formatter={(val: any) => [`${val}%`, 'Average score']}
                />
                <Bar dataKey="avgScore" name="Avg score" fill="url(#examGrad)" radius={[8, 8, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>

        <ChartCard
          title="Monthly Sessions"
          description="Examination sessions conducted per month"
        >
          {c.monthlySessions.length === 0 ? (
            <NoChartData />
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={c.monthlySessions}>
                <defs>
                  <linearGradient id="sessGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#1b365d" />
                    <stop offset="100%" stopColor="#3b6ea5" />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={tokens.colors.slate200} />
                <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: tokens.colors.slate500 }} />
                <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: tokens.colors.slate500 }} />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                  contentStyle={TOOLTIP_STYLE}
                  itemStyle={{ color: '#f8fafc' }}
                />
                <Bar dataKey="count" name="Sessions" fill="url(#sessGrad)" radius={[8, 8, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>

        <ChartCard
          title="Participation Trend"
          description="Completed assessments over time"
        >
          {c.participationTrend.length === 0 ? (
            <NoChartData />
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={c.participationTrend}>
                <defs>
                  <linearGradient id="partAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0284c7" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#0284c7" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={tokens.colors.slate200} />
                <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: tokens.colors.slate500 }} />
                <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: tokens.colors.slate500 }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} itemStyle={{ color: '#f8fafc' }} />
                <Area
                  type="monotone"
                  dataKey="participants"
                  name="Participants"
                  stroke="#0284c7"
                  strokeWidth={2.5}
                  fill="url(#partAreaGrad)"
                  dot={{ fill: '#1b365d', stroke: '#ffffff', strokeWidth: 2, r: 5 }}
                  activeDot={{ r: 6 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
      </div>

      {/* Bottom Actionable Card: Recent Exam Sessions */}
      <Card padding="none" className="overflow-hidden rounded-2xl border-slate-200/80">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Recent Exam Sessions</h2>
            <p className="text-xs text-slate-500">Quick access to live projectors, monitoring, and summaries</p>
          </div>
          <Link href="/admin/sessions" className="inline-flex items-center gap-1 text-xs font-semibold text-navy hover:underline">
            View all sessions
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {recent.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No exam sessions yet. Click <strong>Create session</strong> above to launch your first assessment.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold text-slate-500">
                <tr>
                  <th className="px-6 py-3">Exam / Session</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Participants</th>
                  <th className="px-4 py-3 text-right">Avg Score</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recent.map((s) => (
                  <tr key={s.id} className="transition-colors hover:bg-slate-50/70">
                    <td className="px-6 py-3.5">
                      <div className="font-semibold text-slate-900">{s.examName}</div>
                      <div className="text-xs text-slate-500">{s.name}</div>
                    </td>
                    <td className="px-4 py-3.5">
                      <Pill status={s.status} />
                    </td>
                    <td className="px-4 py-3.5 text-right font-medium tabular-nums text-slate-700">
                      {s.participants}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      {s.avgScore !== null ? (
                        <div className="inline-flex items-center justify-end gap-2">
                          <span className="font-semibold tabular-nums text-navy">{s.avgScore}%</span>
                          <Pill status={getScoreRating(s.avgScore).status} />
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs tabular-nums text-slate-500">
                      {formatDateIST(s.createdAt)}
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        {(s.status === 'in_progress' || s.status === 'completed') && (
                          <Link href={`/admin/live/${s.id}`}>
                            <Button variant="secondary" size="sm">
                              <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                              Projector
                            </Button>
                          </Link>
                        )}
                        <Link href={`/admin/sessions/${s.id}`}>
                          <Button variant="ghost" size="sm">
                            {s.status === 'ready' ? 'Open' : 'Details'}
                          </Button>
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function RadialGauge({ pct }: { pct: number }) {
  const clamped = Math.max(0, Math.min(100, pct));
  const r = 24;
  const circ = 2 * Math.PI * r;
  const offset = circ - (clamped / 100) * circ;
  const strokeColor = clamped >= 80 ? '#10b981' : clamped >= 60 ? '#0284c7' : clamped >= 40 ? '#f59e0b' : '#64748b';

  return (
    <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
      <svg className="h-16 w-16 -rotate-90" viewBox="0 0 60 60" aria-hidden="true">
        <circle cx="30" cy="30" r={r} fill="none" stroke="#e2e8f0" strokeWidth="6" />
        <circle
          cx="30"
          cy="30"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          className="transition-all duration-700 ease-out"
        />
      </svg>
      <span className="absolute text-xs font-bold tabular-nums text-slate-800">{clamped}%</span>
    </div>
  );
}

function InventoryLink({
  href,
  icon,
  label,
  value,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  value: number;
}) {
  return (
    <Link
      href={href}
      className="group flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-4 py-3 shadow-sm transition-all hover:border-navy/30 hover:shadow"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-50 ring-1 ring-slate-200/70 transition-colors group-hover:bg-navy/5">
          {icon}
        </div>
        <div className="min-w-0">
          <div className="truncate text-xs font-medium text-slate-500">{label}</div>
          <div className="text-lg font-bold tabular-nums text-slate-900">{value}</div>
        </div>
      </div>
      <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-navy" />
    </Link>
  );
}

function ChartCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="space-y-4 rounded-2xl border-slate-200/80 p-6">
      <div>
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        <p className="text-xs text-slate-500">{description}</p>
      </div>
      {children}
    </Card>
  );
}

function NoChartData() {
  return (
    <div className="flex h-52 items-center justify-center rounded-xl bg-slate-50 text-xs font-medium text-slate-400">
      No assessment data yet
    </div>
  );
}
