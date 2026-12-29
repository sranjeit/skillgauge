'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Check, UploadCloud } from 'lucide-react';
import { Card, MetricTile } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Pill } from '@/components/ui/Pill';
import { Input, Select } from '@/components/ui/Input';
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { formatDateIST } from '@/lib/format';
import { getScoreRating } from '@/lib/exam';

type Tab = 'settings' | 'questions' | 'sessions' | 'history';

interface Question {
  id: string;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: 'A' | 'B' | 'C' | 'D';
  is_active: boolean;
  used_in_attempts: boolean;
}

export default function ExamDetailPage() {
  const { id } = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const { toast } = useToast();

  const initialTab = (searchParams.get('tab') as Tab) || 'settings';
  const [tab, setTab] = useState<Tab>(
    ['settings', 'questions', 'sessions', 'history'].includes(initialTab) ? initialTab : 'settings'
  );

  const [exam, setExam] = useState<any>(null);
  const [sessions, setSessions] = useState<any[]>([]);
  const [history, setHistory] = useState<any>({ clearanceCount: 0, activeCooldownCount: 0, recentResults: [] });
  const [departments, setDepartments] = useState<{ id: string; name: string; is_active: boolean }[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [qSearch, setQSearch] = useState('');
  const [qStatus, setQStatus] = useState('all');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Settings form state
  const [form, setForm] = useState<any>(null);

  // Question modal
  const [qModalOpen, setQModalOpen] = useState(false);
  const [editingQ, setEditingQ] = useState<Question | null>(null);
  const [qForm, setQForm] = useState({
    question_text: '',
    option_a: '',
    option_b: '',
    option_c: '',
    option_d: '',
    correct_option: 'A' as 'A' | 'B' | 'C' | 'D',
    is_active: true,
  });
  const [previewQ, setPreviewQ] = useState<Question | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Question | null>(null);

  // Inline import modal
  const [importOpen, setImportOpen] = useState(false);
  const [importPreview, setImportPreview] = useState<any>(null);

  const loadExam = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [examRes, deptRes, qRes] = await Promise.all([
        fetch(`/api/admin/exams/${id}`),
        fetch('/api/admin/departments'),
        fetch(`/api/admin/exams/${id}/questions`),
      ]);
      const [examData, deptData, qData] = await Promise.all([examRes.json(), deptRes.json(), qRes.json()]);
      if (!examRes.ok) throw new Error(examData.error || 'Could not load exam.');
      setExam(examData.exam);
      setForm({
        name: examData.exam.name,
        description: examData.exam.description || '',
        passing_percentage: examData.exam.passing_percentage,
        cooldown_days: examData.exam.cooldown_days ?? '',
        questions_per_attempt: examData.exam.questions_per_attempt,
        duration_minutes: examData.exam.duration_minutes,
        allow_skip: examData.exam.allow_skip,
        all_departments: examData.exam.all_departments,
        department_ids: examData.exam.department_ids || [],
        is_active: examData.exam.is_active,
      });
      setSessions(examData.sessions || []);
      setHistory(examData.history || { clearanceCount: 0, activeCooldownCount: 0, recentResults: [] });
      setDepartments(deptData.departments || []);
      setQuestions(qData.questions || []);
    } catch (e: any) {
      setError(e.message || 'Could not load exam.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadExam();
  }, [loadExam]);

  const activeQCount = questions.filter((q) => q.is_active).length;

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    if (activeQCount > 0 && form.questions_per_attempt > activeQCount) {
      toast(`Questions per attempt cannot exceed ${activeQCount} active questions.`, 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/admin/exams', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          name: form.name.trim(),
          description: form.description.trim() || null,
          passing_percentage: Number(form.passing_percentage),
          cooldown_days: form.cooldown_days === '' ? null : Number(form.cooldown_days),
          questions_per_attempt: Number(form.questions_per_attempt),
          duration_minutes: Number(form.duration_minutes),
          allow_skip: form.allow_skip,
          all_departments: form.all_departments,
          department_ids: form.all_departments ? [] : form.department_ids,
          is_active: form.is_active,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save settings.');
      toast('Exam settings saved.', 'success');
      await loadExam();
    } catch (e: any) {
      toast(e.message || 'Could not save settings.', 'error');
    } finally {
      setSaving(false);
    }
  }

  function openAddQ() {
    setEditingQ(null);
    setQForm({
      question_text: '',
      option_a: '',
      option_b: '',
      option_c: '',
      option_d: '',
      correct_option: 'A',
      is_active: true,
    });
    setQModalOpen(true);
  }

  function openEditQ(q: Question) {
    setEditingQ(q);
    setQForm({
      question_text: q.question_text,
      option_a: q.option_a,
      option_b: q.option_b,
      option_c: q.option_c,
      option_d: q.option_d,
      correct_option: q.correct_option,
      is_active: q.is_active,
    });
    setQModalOpen(true);
  }

  async function saveQuestion(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const method = editingQ ? 'PATCH' : 'POST';
      const body = editingQ ? { id: editingQ.id, ...qForm } : qForm;
      const res = await fetch(`/api/admin/exams/${id}/questions`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save question.');
      setQModalOpen(false);
      toast(editingQ ? 'Question updated.' : 'Question added.', 'success');
      await loadExam();
    } catch (e: any) {
      toast(e.message || 'Could not save question.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function toggleQuestionActive(q: Question) {
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/exams/${id}/questions`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: q.id, is_active: !q.is_active }),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || 'Could not update question.');
      }
      toast(q.is_active ? 'Question deactivated.' : 'Question activated.', 'success');
      await loadExam();
    } catch (e: any) {
      toast(e.message || 'Could not update question.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function deleteQuestion() {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/exams/${id}/questions?questionId=${deleteTarget.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not delete question.');
      setDeleteTarget(null);
      toast('Question deleted.', 'success');
      await loadExam();
    } catch (e: any) {
      toast(e.message || 'Could not delete question.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleImportFile(file: File) {
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`/api/admin/exams/${id}/questions/import`, { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not parse file.');
      setImportPreview(data);
    } catch (e: any) {
      toast(e.message || 'Could not read file.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function commitImport() {
    if (!importPreview) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/exams/${id}/questions/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: importPreview.preview }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Import failed.');
      setImportOpen(false);
      setImportPreview(null);
      toast(`Imported ${data.summary?.inserted ?? 0} questions.`, 'success');
      await loadExam();
    } catch (e: any) {
      toast(e.message || 'Import failed.', 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error || !exam || !form) {
    return <ErrorState title="Could not load exam" description={error || 'Exam not found.'} onRetry={loadExam} />;
  }

  const filteredQuestions = questions.filter((q) => {
    if (qStatus === 'active' && !q.is_active) return false;
    if (qStatus === 'inactive' && q.is_active) return false;
    if (qSearch.trim() && !q.question_text.toLowerCase().includes(qSearch.trim().toLowerCase())) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-caption text-slate-500">
            <Link href="/admin/exams" className="hover:underline">Question bank</Link> / {exam.name}
          </div>
          <div className="flex items-center gap-3">
            <h1 className="text-page text-slate-900">{exam.name}</h1>
            <Pill status={exam.is_active ? 'active' : 'inactive'} />
          </div>
        </div>
        <Link href={`/admin/exam-setup?examId=${exam.id}`}>
          <Button>Create session</Button>
        </Link>
      </div>

      <div className="flex flex-wrap gap-1 border-b border-slate-200">
        {(['settings', 'questions', 'sessions', 'history'] as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-4 py-2.5 text-body-desktop font-medium capitalize transition-colors ${
              tab === t
                ? 'border-b-2 border-navy text-navy'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {t} {t === 'questions' ? `(${activeQCount})` : t === 'sessions' ? `(${sessions.length})` : ''}
          </button>
        ))}
      </div>

      {tab === 'settings' && (
        <form onSubmit={saveSettings} className="space-y-6">
          <Card className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <Input label="Exam name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              <Input label="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              <Input
                label="Passing percentage"
                type="number"
                min={1}
                max={100}
                value={form.passing_percentage}
                onChange={(e) => setForm({ ...form, passing_percentage: e.target.value })}
              />
              <Input
                label="Cooldown days"
                type="number"
                min={1}
                max={365}
                value={form.cooldown_days}
                onChange={(e) => setForm({ ...form, cooldown_days: e.target.value })}
                helper="Leave blank to inherit the global default."
              />
              <Input
                label="Questions per attempt"
                type="number"
                min={1}
                max={Math.max(1, activeQCount || 200)}
                value={form.questions_per_attempt}
                onChange={(e) => setForm({ ...form, questions_per_attempt: e.target.value })}
                helper={`Active questions in bank: ${activeQCount}`}
              />
              <Input
                label="Default duration (minutes)"
                type="number"
                min={1}
                max={180}
                value={form.duration_minutes}
                onChange={(e) => setForm({ ...form, duration_minutes: e.target.value })}
              />
            </div>

            <div className="flex flex-wrap gap-6 pt-1">
              <label className="flex items-center gap-2 text-body-desktop text-slate-700">
                <input
                  type="checkbox"
                  checked={form.allow_skip}
                  onChange={(e) => setForm({ ...form, allow_skip: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-navy"
                />
                Allow skipping questions
              </label>
              <label className="flex items-center gap-2 text-body-desktop text-slate-700">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-navy"
                />
                Exam active
              </label>
              <label className="flex items-center gap-2 text-body-desktop text-slate-700">
                <input
                  type="checkbox"
                  checked={form.all_departments}
                  onChange={(e) => setForm({ ...form, all_departments: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-navy"
                />
                All departments
              </label>
            </div>

            {!form.all_departments && (
              <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
                <p className="mb-2 text-caption font-semibold text-slate-600">Applicable departments</p>
                <div className="flex flex-wrap gap-2">
                  {departments.map((d) => {
                    const checked = form.department_ids.includes(d.id);
                    return (
                      <label key={d.id} className="inline-flex items-center gap-2 rounded-lg bg-white px-3 py-1.5 text-body-desktop ring-1 ring-slate-200">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              department_ids: e.target.checked
                                ? [...form.department_ids, d.id]
                                : form.department_ids.filter((x: string) => x !== d.id),
                            })
                          }
                        />
                        {d.name}
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </Card>

          <div className="sticky bottom-4 flex justify-end rounded-2xl bg-white/95 p-3 ring-1 ring-slate-200 backdrop-blur">
            <Button type="submit" loading={saving}>Save settings</Button>
          </div>
        </form>
      )}

      {tab === 'questions' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap gap-3">
              <div className="w-64">
                <Input label="Search questions" placeholder="Filter text" value={qSearch} onChange={(e) => setQSearch(e.target.value)} />
              </div>
              <div className="w-40">
                <Select label="Status" value={qStatus} onChange={(e) => setQStatus(e.target.value)}>
                  <option value="all">All</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </Select>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <a href={`/api/admin/exams/${id}/questions/export`}>
                <Button variant="secondary" size="sm">Export</Button>
              </a>
              <Button variant="secondary" size="sm" onClick={() => { setImportPreview(null); setImportOpen(true); }}>
                Import from Excel
              </Button>
              <Button size="sm" onClick={openAddQ}>Add question</Button>
            </div>
          </div>

          {filteredQuestions.length === 0 ? (
            <EmptyState
              title="No questions in this bank"
              description="Import questions from Excel or add them one by one."
              action={<Button onClick={() => setImportOpen(true)}>Import questions</Button>}
            />
          ) : (
            <Card padding="none" className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-body-desktop">
                  <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-caption font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Question</th>
                      <th className="px-4 py-3">Correct (admin only)</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredQuestions.map((q, idx) => (
                      <tr key={q.id} className={idx % 2 === 1 ? 'bg-slate-50/50 hover:bg-slate-50' : 'hover:bg-slate-50'}>
                        <td className="max-w-lg truncate px-4 py-3 text-slate-900">{q.question_text}</td>
                        <td className="px-4 py-3 font-mono font-semibold text-navy">{q.correct_option}</td>
                        <td className="px-4 py-3">
                          <Pill status={q.is_active ? 'active' : 'inactive'} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <Button variant="ghost" size="sm" onClick={() => setPreviewQ(q)}>Preview</Button>
                            <Button variant="ghost" size="sm" onClick={() => openEditQ(q)}>Edit</Button>
                            <Button variant="ghost" size="sm" onClick={() => toggleQuestionActive(q)}>
                              {q.is_active ? 'Deactivate' : 'Activate'}
                            </Button>
                            {!q.used_in_attempts && (
                              <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(q)}>Delete</Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      {tab === 'sessions' && (
        sessions.length === 0 ? (
          <EmptyState
            title="No sessions yet"
            description="Create a session when you're ready to run this exam in the room."
            action={
              <Link href={`/admin/exam-setup?examId=${exam.id}`}>
                <Button>Create session</Button>
              </Link>
            }
          />
        ) : (
          <Card padding="none" className="overflow-hidden">
            <table className="w-full text-left text-body-desktop">
              <thead className="border-b border-slate-200 bg-slate-50 text-caption font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Questions</th>
                  <th className="px-4 py-3 text-right">Duration</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sessions.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 tabular-nums text-slate-700">{formatDateIST(s.created_at)}</td>
                    <td className="px-4 py-3"><Pill status={s.status} /></td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700">{s.total_questions}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700">{s.duration_minutes} min</td>
                    <td className="px-4 py-3 text-right">
                      <Link href={`/admin/sessions/${s.id}`}>
                        <Button variant="secondary" size="sm">Open</Button>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )
      )}

      {tab === 'history' && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <MetricTile label="Employees cleared" value={history.clearanceCount} />
            <MetricTile label="Active cooldowns" value={history.activeCooldownCount} />
          </div>
          {history.recentResults.length === 0 ? (
            <EmptyState title="No results yet" description="Completed attempts for this exam will appear here." />
          ) : (
            <Card padding="none" className="overflow-hidden">
              <table className="w-full text-left text-body-desktop">
                <thead className="border-b border-slate-200 bg-slate-50 text-caption font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Employee</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3 text-right">Score</th>
                    <th className="px-4 py-3">Rating</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.recentResults.map((r: any) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3 font-medium text-slate-900">{r.employee_name}</td>
                      <td className="px-4 py-3 tabular-nums text-slate-500">{formatDateIST(r.computed_at)}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-navy">{r.score_percentage}%</td>
                      <td className="px-4 py-3"><Pill status={getScoreRating(r.score_percentage).status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}

      <Dialog
        open={qModalOpen}
        onClose={() => setQModalOpen(false)}
        title={editingQ ? 'Edit question' : 'Add question'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setQModalOpen(false)}>Cancel</Button>
            <Button onClick={saveQuestion} loading={saving}>Save question</Button>
          </>
        }
      >
        <form onSubmit={saveQuestion} className="space-y-3">
          <Input label="Question" value={qForm.question_text} onChange={(e) => setQForm({ ...qForm, question_text: e.target.value })} required />
          <Input label="Option A" value={qForm.option_a} onChange={(e) => setQForm({ ...qForm, option_a: e.target.value })} required />
          <Input label="Option B" value={qForm.option_b} onChange={(e) => setQForm({ ...qForm, option_b: e.target.value })} required />
          <Input label="Option C" value={qForm.option_c} onChange={(e) => setQForm({ ...qForm, option_c: e.target.value })} required />
          <Input label="Option D" value={qForm.option_d} onChange={(e) => setQForm({ ...qForm, option_d: e.target.value })} required />
          <Select
            label="Correct answer"
            value={qForm.correct_option}
            onChange={(e) => setQForm({ ...qForm, correct_option: e.target.value as any })}
          >
            <option value="A">Option A</option>
            <option value="B">Option B</option>
            <option value="C">Option C</option>
            <option value="D">Option D</option>
          </Select>
        </form>
      </Dialog>

      <Dialog open={Boolean(previewQ)} onClose={() => setPreviewQ(null)} title="Employee preview">
        {previewQ && (
          <div className="space-y-4">
            <p className="text-card text-slate-900">{previewQ.question_text}</p>
            <div className="space-y-2">
              {(['A', 'B', 'C', 'D'] as const).map((letter) => {
                const text = previewQ[`option_${letter.toLowerCase()}` as keyof Question] as string;
                const isCorrect = previewQ.correct_option === letter;
                return (
                  <div
                    key={letter}
                    className={`flex items-center justify-between rounded-xl px-4 py-3 text-body-desktop ring-1 ${
                      isCorrect ? 'bg-emerald-50 text-emerald-900 ring-emerald-200' : 'bg-white text-slate-800 ring-slate-200'
                    }`}
                  >
                    <span><strong className="mr-2">{letter}.</strong>{text}</span>
                    {isCorrect && (
                      <span className="inline-flex items-center gap-1 text-caption font-semibold text-emerald-700">
                        <Check className="h-3.5 w-3.5" /> Correct (admin only)
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Dialog>

      <Dialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import questions from Excel"
        footer={
          importPreview ? (
            <>
              <Button variant="secondary" onClick={() => setImportPreview(null)}>Choose another file</Button>
              <Button onClick={commitImport} disabled={importPreview.summary.new === 0} loading={saving}>
                Import {importPreview.summary.new} questions
              </Button>
            </>
          ) : undefined
        }
      >
        {!importPreview ? (
          <div className="space-y-4">
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center hover:border-navy">
              <UploadCloud className="h-8 w-8 text-navy" />
              <span className="mt-2 text-card text-slate-900">{saving ? 'Reading...' : 'Select .xlsx or .csv file'}</span>
              <input
                type="file"
                accept=".xlsx,.csv"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleImportFile(f);
                }}
              />
            </label>
            <a href={`/api/admin/exams/${id}/questions/template`} className="block text-center text-caption font-medium text-navy underline">
              Download question template
            </a>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Pill status="approved" label={`New: ${importPreview.summary.new}`} />
              <Pill status="waiting" label={`Duplicate in bank: ${importPreview.summary.duplicateInBank ?? 0}`} />
              <Pill status="waiting" label={`Duplicate in file: ${importPreview.summary.duplicateInFile ?? 0}`} />
              <Pill status="rejected" label={`Invalid: ${importPreview.summary.invalid}`} />
            </div>
            <p className="text-caption text-slate-500">
              Only new, valid questions will be imported. Duplicates and invalid rows are skipped.
            </p>
          </div>
        )}
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={deleteQuestion}
        title="Delete question"
        description="This permanently removes the unused question from the bank."
        confirmLabel="Delete"
        danger
        loading={saving}
      />
    </div>
  );
}
