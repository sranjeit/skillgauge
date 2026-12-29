'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, MetricTile } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ErrorState, Skeleton } from '@/components/ui/States';
import { tokens } from '@/lib/design/tokens';
import { formatDateIST } from '@/lib/format';

interface DashboardData {
  metrics: {
    employees: number;
    departments: number;
    exams: number;
    questions: number;
    sessions: number;
    appeared: number;
    passed: number;
    failed: number;
    passPct: number;
  };
  charts: {
    departmentPass: { name: string; passPct: number; total: number }[];
    examPass: { name: string; passPct: number; total: number }[];
    monthlySessions: { month: string; count: number }[];
    participationTrend: { month: string; participants: number }[];
  };
}

export default function AdminDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/dashboard');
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
        <Skeleton className="h-8 w-56" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-72" />
          <Skeleton className="h-72" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return <ErrorState title="Could not load dashboard" description={error || 'Try again.'} onRetry={load} />;
  }

  const m = data.metrics;
  const c = data.charts;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-page text-slate-900">Dashboard</h1>
          <p className="mt-1 text-caption text-slate-500">{formatDateIST(new Date().toISOString())}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/employees/import">
            <Button variant="secondary" size="sm">Import employees</Button>
          </Link>
          <Link href="/admin/exams/new">
            <Button variant="secondary" size="sm">Import questions</Button>
          </Link>
          <Link href="/admin/exam-setup">
            <Button size="sm">Create session</Button>
          </Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <MetricTile label="Registered employees" value={m.employees} />
        <MetricTile label="Departments" value={m.departments} />
        <MetricTile label="Active exams" value={m.exams} />
        <MetricTile label="Questions in bank" value={m.questions} />
        <MetricTile label="Total sessions" value={m.sessions} />
        <MetricTile label="Employees appeared" value={m.appeared} />
        <MetricTile label="Target achieved" value={m.passed} />
        <MetricTile label="Below target" value={m.failed} />
        <MetricTile label="Target achievement rate" value={`${m.passPct}%`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <ChartCard title="Department-wise target rate" description="Target achievement percentage across completed attempts by department">
          {c.departmentPass.length === 0 ? (
            <NoChartData />
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={c.departmentPass}>
                <CartesianGrid strokeDasharray="3 3" stroke={tokens.colors.slate200} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: tokens.colors.slate500 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: tokens.colors.slate500 }} unit="%" />
                <Tooltip />
                <Legend />
                <Bar dataKey="passPct" name="Target %" fill={tokens.colors.navy} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>

        <ChartCard title="Exam-wise target rate" description="Target achievement percentage across completed attempts by exam">
          {c.examPass.length === 0 ? (
            <NoChartData />
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={c.examPass}>
                <CartesianGrid strokeDasharray="3 3" stroke={tokens.colors.slate200} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: tokens.colors.slate500 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: tokens.colors.slate500 }} unit="%" />
                <Tooltip />
                <Legend />
                <Bar dataKey="passPct" name="Target %" fill={tokens.colors.sky} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>

        <ChartCard title="Monthly sessions" description="Number of exam sessions created each month">
          {c.monthlySessions.length === 0 ? (
            <NoChartData />
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={c.monthlySessions}>
                <CartesianGrid strokeDasharray="3 3" stroke={tokens.colors.slate200} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: tokens.colors.slate500 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: tokens.colors.slate500 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="count" name="Sessions" fill={tokens.colors.navy} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>

        <ChartCard title="Participation trend" description="Employees completing assessments over time">
          {c.participationTrend.length === 0 ? (
            <NoChartData />
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={c.participationTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke={tokens.colors.slate200} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: tokens.colors.slate500 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: tokens.colors.slate500 }} />
                <Tooltip />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="participants"
                  name="Participants"
                  stroke={tokens.colors.sky}
                  strokeWidth={2.5}
                  dot={{ fill: tokens.colors.navy, r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
      </div>
    </div>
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
    <Card className="space-y-4">
      <div>
        <h2 className="text-card text-slate-900">{title}</h2>
        <p className="text-caption text-slate-500">{description}</p>
      </div>
      {children}
    </Card>
  );
}

function NoChartData() {
  return (
    <div className="flex h-60 items-center justify-center rounded-xl bg-slate-50 text-body-desktop text-slate-500">
      No data yet
    </div>
  );
}
