'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Pill } from '@/components/ui/Pill';
import { Input, Select } from '@/components/ui/Input';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { formatDateIST } from '@/lib/format';
import { getScoreRating } from '@/lib/exam';

type ReportTab = 'attempts' | 'department' | 'exam' | 'employee';

export default function ReportsPage() {
  const { toast } = useToast();
  const [tab, setTab] = useState<ReportTab>('attempts');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [departmentId, setDepartmentId] = useState('all');
  const [examId, setExamId] = useState('all');

  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [exams, setExams] = useState<{ id: string; name: string }[]>([]);
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Export confirm modal
  const [exportOpen, setExportOpen] = useState(false);

  // Manual correction modal
  const [correctTarget, setCorrectTarget] = useState<any>(null);
  const [newCorrect, setNewCorrect] = useState(0);
  const [newWrong, setNewWrong] = useState(0);
  const [newUnanswered, setNewUnanswered] = useState(0);
  const [correctReason, setCorrectReason] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([fetch('/api/admin/departments').then((r) => r.json()), fetch('/api/admin/exams').then((r) => r.json())])
      .then(([d, e]) => {
        setDepartments(d.departments || []);
        setExams(e.exams || []);
      });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ type: tab });
      if (fromDate) qs.set('from', fromDate);
      if (toDate) qs.set('to', toDate);
      if (departmentId !== 'all') qs.set('departmentId', departmentId);
      if (examId !== 'all') qs.set('examId', examId);
      const res = await fetch(`/api/admin/reports?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load report.');
      setRows(data.rows || []);
    } catch (e: any) {
      setError(e.message || 'Could not load report.');
    } finally {
      setLoading(false);
    }
  }, [tab, fromDate, toDate, departmentId, examId]);

  useEffect(() => {
    load();
  }, [load]);

  function openCorrection(row: any) {
    setCorrectTarget(row);
    setNewCorrect(row.score_correct ?? 0);
    setNewWrong(row.score_wrong ?? 0);
    setNewUnanswered(row.score_unanswered ?? 0);
    setCorrectReason('');
  }

  async function submitCorrection(e: React.FormEvent) {
    e.preventDefault();
    if (!correctTarget) return;
    if (correctReason.trim().length < 5) {
      toast('Enter a reason for this correction.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/admin/results/correct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resultId: correctTarget.id,
          newCorrect: Number(newCorrect),
          newWrong: Number(newWrong),
          newUnanswered: Number(newUnanswered),
          reason: correctReason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not correct result.');
      setCorrectTarget(null);
      toast('Result corrected and logged.', 'success');
      await load();
    } catch (e: any) {
      toast(e.message || 'Could not correct result.', 'error');
    } finally {
      setSaving(false);
    }
  }

  function doExport() {
    const qs = new URLSearchParams({ type: tab });
    if (fromDate) qs.set('from', fromDate);
    if (toDate) qs.set('to', toDate);
    if (departmentId !== 'all') qs.set('departmentId', departmentId);
    if (examId !== 'all') qs.set('examId', examId);
    setExportOpen(false);
    window.location.href = `/api/admin/reports/export?${qs.toString()}`;
    toast('Report export started.', 'info');
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-page text-slate-900">Results and reports</h1>
          <p className="mt-1 text-body-desktop text-slate-500">
            Filter performance by date, department, or exam. Exports are logged in the audit trail.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/overrides">
            <Button variant="secondary">Manage overrides</Button>
          </Link>
          <Button variant="secondary" onClick={() => setExportOpen(true)} disabled={rows.length === 0}>
            Export to Excel
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1 border-b border-slate-200">
        {(
          [
            ['attempts', 'Per attempt'],
            ['department', 'Department'],
            ['exam', 'Exam'],
            ['employee', 'Employee'],
          ] as [ReportTab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-4 py-2.5 text-body-desktop font-medium transition-colors ${
              tab === key ? 'border-b-2 border-navy text-navy' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <Card padding="sm">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            label="From date"
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            onClick={(e) => {
              try { e.currentTarget.showPicker?.(); } catch { /* ignore */ }
            }}
            className="cursor-pointer [color-scheme:light]"
          />
          <Input
            label="To date"
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            onClick={(e) => {
              try { e.currentTarget.showPicker?.(); } catch { /* ignore */ }
            }}
            className="cursor-pointer [color-scheme:light]"
          />
          <Select label="Department" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
            <option value="all">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </Select>
          <Select label="Exam" value={examId} onChange={(e) => setExamId(e.target.value)}>
            <option value="all">All exams</option>
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>{ex.name}</option>
            ))}
          </Select>
        </div>
      </Card>

      {loading ? (
        <Card className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
        </Card>
      ) : error ? (
        <ErrorState title="Could not load report" description={error} onRetry={load} />
      ) : rows.length === 0 ? (
        <EmptyState title="No results match these filters" description="Adjust the date range, department, or exam filter." />
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            {tab === 'attempts' && (
              <table className="w-full text-left text-body-desktop">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-caption font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Employee</th>
                    <th className="px-4 py-3">Mobile</th>
                    <th className="px-4 py-3">Department</th>
                    <th className="px-4 py-3">Exam</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3 text-right">Score</th>
                    <th className="px-4 py-3">Rating</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r, idx) => (
                    <tr key={r.id || idx} className={idx % 2 === 1 ? 'bg-slate-50/50 hover:bg-slate-50' : 'hover:bg-slate-50'}>
                      <td className="px-4 py-3 font-medium text-slate-900">{r.employee_name}</td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-700">{r.mobile_number}</td>
                      <td className="px-4 py-3 text-slate-600">{r.department_name}</td>
                      <td className="px-4 py-3 text-slate-700">{r.exam_name}</td>
                      <td className="px-4 py-3 text-caption tabular-nums text-slate-500">
                        {r.computed_at ? formatDateIST(r.computed_at) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-navy">
                        {r.score_percentage}%
                        {r.is_corrected && <span className="ml-1 text-caption text-amber-700">(edited)</span>}
                      </td>
                      <td className="px-4 py-3"><Pill status={getScoreRating(r.score_percentage).status} /></td>
                      <td className="px-4 py-3 text-right">
                        <Button variant="ghost" size="sm" onClick={() => openCorrection(r)}>Correct result</Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {tab === 'department' && (
              <table className="w-full text-left text-body-desktop">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-caption font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Department</th>
                    <th className="px-4 py-3 text-right">Appeared</th>
                    <th className="px-4 py-3 text-right">Target achieved</th>
                    <th className="px-4 py-3 text-right">Below target</th>
                    <th className="px-4 py-3">Target %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r, idx) => (
                    <tr key={r.department_name || idx}>
                      <td className="px-4 py-3 font-medium text-slate-900">{r.department_name}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{r.appeared}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-emerald-700">{r.passed}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-amber-700">{r.failed}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-200">
                            <div className="h-full rounded-full bg-navy" style={{ width: `${r.pass_percentage || 0}%` }} />
                          </div>
                          <span className="tabular-nums font-medium">{r.pass_percentage ?? 0}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {tab === 'exam' && (
              <table className="w-full text-left text-body-desktop">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-caption font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Exam</th>
                    <th className="px-4 py-3 text-right">Participants</th>
                    <th className="px-4 py-3 text-right">Average</th>
                    <th className="px-4 py-3 text-right">Best</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r, idx) => (
                    <tr key={r.exam_name || idx}>
                      <td className="px-4 py-3 font-medium text-slate-900">{r.exam_name}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{r.participants}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{r.average_score}%</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-navy">{r.best_score}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {tab === 'employee' && (
              <table className="w-full text-left text-body-desktop">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-caption font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Employee</th>
                    <th className="px-4 py-3">Department</th>
                    <th className="px-4 py-3 text-right">Attempts</th>
                    <th className="px-4 py-3 text-right">Highest</th>
                    <th className="px-4 py-3 text-right">Latest</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r, idx) => (
                    <tr key={r.employee_id || idx}>
                      <td className="px-4 py-3 font-medium text-slate-900">{r.employee_name}</td>
                      <td className="px-4 py-3 text-slate-600">{r.department_name}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{r.attempts}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-navy">{r.highest_score}%</td>
                      <td className="px-4 py-3 text-right tabular-nums">{r.latest_score}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Card>
      )}

      <Dialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title="Export report to Excel"
        footer={
          <>
            <Button variant="secondary" onClick={() => setExportOpen(false)}>Cancel</Button>
            <Button onClick={doExport}>Export to Excel</Button>
          </>
        }
      >
        <p className="text-body-desktop text-slate-600">
          This exports <strong className="tabular-nums text-slate-900">{rows.length}</strong> rows from the current{' '}
          <strong className="text-slate-900">{tab}</strong> view. Mobile numbers stay masked for Coordinators and the export is logged.
        </p>
      </Dialog>

      <Dialog
        open={Boolean(correctTarget)}
        onClose={() => setCorrectTarget(null)}
        title={`Correct result for ${correctTarget?.employee_name || ''}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setCorrectTarget(null)}>Cancel</Button>
            <Button onClick={submitCorrection} loading={saving}>Save correction</Button>
          </>
        }
      >
        <form onSubmit={submitCorrection} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <Input label="Correct" type="number" min={0} value={newCorrect} onChange={(e) => setNewCorrect(Number(e.target.value))} />
            <Input label="Wrong" type="number" min={0} value={newWrong} onChange={(e) => setNewWrong(Number(e.target.value))} />
            <Input label="Unanswered" type="number" min={0} value={newUnanswered} onChange={(e) => setNewUnanswered(Number(e.target.value))} />
          </div>
          <Input
            label="Reason (required)"
            value={correctReason}
            onChange={(e) => setCorrectReason(e.target.value)}
            placeholder="Explain why the score is being adjusted"
            required
          />
          <p className="text-caption text-slate-500">
            Original values are preserved and clearance or cooldown status is reconciled automatically.
          </p>
        </form>
      </Dialog>
    </div>
  );
}
