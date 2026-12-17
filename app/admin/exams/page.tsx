'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Pill } from '@/components/ui/Pill';
import { Input } from '@/components/ui/Input';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';

interface ExamRow {
  id: string;
  name: string;
  description: string | null;
  passing_percentage: number;
  cooldown_days: number | null;
  questions_per_attempt: number;
  duration_minutes: number;
  allow_skip: boolean;
  all_departments: boolean;
  is_active: boolean;
  active_question_count: number;
  department_ids: string[];
}

export default function ExamsListPage() {
  const [exams, setExams] = useState<ExamRow[]>([]);
  const [defaultCooldown, setDefaultCooldown] = useState(7);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/exams');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load exams.');
      setExams(data.exams || []);
      setDefaultCooldown(data.defaultCooldownDays ?? 7);
    } catch (e: any) {
      setError(e.message || 'Could not load exams.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = exams.filter((e) => e.name.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-page text-slate-900">Question bank and exams</h1>
          <p className="mt-1 text-body-desktop text-slate-500">
            Each exam owns one question bank and its own passing, cooldown, and department settings.
          </p>
        </div>
        <Link href="/admin/exams/new">
          <Button>Create exam</Button>
        </Link>
      </div>

      <Card padding="sm">
        <div className="max-w-sm">
          <Input
            label="Search exams"
            placeholder="Filter by exam name"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </Card>

      {loading ? (
        <Card className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </Card>
      ) : error ? (
        <ErrorState title="Could not load exams" description={error} onRetry={load} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={exams.length === 0 ? 'No exams yet' : 'No matching exams'}
          description={
            exams.length === 0
              ? 'Create one by importing a question bank.'
              : 'Try a different search term.'
          }
          action={
            exams.length === 0 ? (
              <Link href="/admin/exams/new">
                <Button>Create exam</Button>
              </Link>
            ) : undefined
          }
        />
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-body-desktop">
              <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-caption font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Exam name</th>
                  <th className="px-4 py-3 text-right">Active questions</th>
                  <th className="px-4 py-3 text-right">Passing %</th>
                  <th className="px-4 py-3 text-right">Cooldown</th>
                  <th className="px-4 py-3">Departments</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((ex, idx) => (
                  <tr key={ex.id} className={idx % 2 === 1 ? 'bg-slate-50/50 hover:bg-slate-50' : 'hover:bg-slate-50'}>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <Link href={`/admin/exams/${ex.id}`} className="hover:text-navy hover:underline">
                        {ex.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                      {ex.active_question_count}
                      <span className="text-caption text-slate-400"> / {ex.questions_per_attempt} req</span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700">{ex.passing_percentage}%</td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                      {ex.cooldown_days ?? defaultCooldown}d
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {ex.all_departments ? 'All' : `${ex.department_ids.length} selected`}
                    </td>
                    <td className="px-4 py-3">
                      <Pill status={ex.is_active ? 'active' : 'inactive'} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link href={`/admin/exams/${ex.id}`}>
                        <Button variant="secondary" size="sm">Manage</Button>
                      </Link>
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
