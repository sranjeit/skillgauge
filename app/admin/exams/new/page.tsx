'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { UploadCloud } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Pill } from '@/components/ui/Pill';
import { Stepper } from '@/components/ui/Stepper';
import { useToast } from '@/components/ui/Toast';

interface Department {
  id: string;
  name: string;
  is_active: boolean;
}

interface PreviewRow {
  rowNumber: number;
  questionText: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctOption: string;
  classification: 'new' | 'duplicate_in_bank' | 'duplicate_in_file' | 'invalid';
  errors: string[];
}

const REQUIRED_COLS = ['Question', 'Option A', 'Option B', 'Option C', 'Option D', 'Correct Answer'];

export default function NewExamPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [step, setStep] = useState(0);
  const [departments, setDepartments] = useState<Department[]>([]);

  // Exam details
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [passingPct, setPassingPct] = useState(80);
  const [cooldownDays, setCooldownDays] = useState('');
  const [qPerAttempt, setQPerAttempt] = useState(20);
  const [durationMin, setDurationMin] = useState(20);
  const [allowSkip, setAllowSkip] = useState(false);
  const [allDepts, setAllDepts] = useState(true);
  const [deptIds, setDeptIds] = useState<string[]>([]);

  const [createdExamId, setCreatedExamId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ summary: any; rows: PreviewRow[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/admin/departments')
      .then((r) => r.json())
      .then((d) => setDepartments((d.departments || []).filter((x: Department) => x.is_active)));
  }, []);

  async function createExam(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError('Enter an exam name.');
    if (!allDepts && deptIds.length === 0) return setError('Select at least one department.');
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/exams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || null,
          passing_percentage: passingPct,
          cooldown_days: cooldownDays ? Number(cooldownDays) : null,
          questions_per_attempt: qPerAttempt,
          duration_minutes: durationMin,
          allow_skip: allowSkip,
          all_departments: allDepts,
          department_ids: allDepts ? [] : deptIds,
          is_active: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create exam.');
      setCreatedExamId(data.exam.id);
      setStep(1);
      toast('Exam created. Now upload its question bank.', 'success');
    } catch (err: any) {
      setError(err.message || 'Could not create exam.');
    } finally {
      setBusy(false);
    }
  }

  async function uploadQuestions(file: File) {
    if (!createdExamId) return;
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`/api/admin/exams/${createdExamId}/questions/import`, {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not parse file.');
      setPreview(data);
      setStep(2);
    } catch (err: any) {
      setError(err.message || 'Could not read that file.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmImport() {
    if (!createdExamId || !preview) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/exams/${createdExamId}/questions/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: preview.rows }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Import failed.');
      toast(`Imported ${data.summary?.inserted ?? preview.summary.new} questions.`, 'success');
      router.push(`/admin/exams/${createdExamId}`);
    } catch (err: any) {
      setError(err.message || 'Import failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-page text-slate-900">Create exam</h1>
          <p className="mt-1 text-body-desktop text-slate-500">
            Configure the exam settings, then import its question bank from Excel.
          </p>
        </div>
        <Link href="/admin/exams">
          <Button variant="secondary">Back to exams</Button>
        </Link>
      </div>

      <Stepper steps={['Exam settings', 'Upload questions', 'Review', 'Confirm']} current={step} />

      {error && (
        <div role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-body-desktop text-red-700 ring-1 ring-red-200">
          {error}
        </div>
      )}

      {step === 0 && (
        <Card>
          <form onSubmit={createExam} className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <Input label="Exam name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Electrical Safety" required />
              <Input label="Description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional topic summary" />
              <Input label="Passing percentage" type="number" min={1} max={100} value={passingPct} onChange={(e) => setPassingPct(Number(e.target.value))} />
              <Input
                label="Cooldown days (optional)"
                type="number"
                min={1}
                max={365}
                value={cooldownDays}
                onChange={(e) => setCooldownDays(e.target.value)}
                helper="Leave blank to use the global default."
              />
              <Input label="Questions per attempt" type="number" min={1} max={200} value={qPerAttempt} onChange={(e) => setQPerAttempt(Number(e.target.value))} />
              <Input label="Default duration (minutes)" type="number" min={1} max={180} value={durationMin} onChange={(e) => setDurationMin(Number(e.target.value))} />
            </div>

            <div className="flex flex-wrap gap-6 pt-1">
              <label className="flex items-center gap-2 text-body-desktop text-slate-700">
                <input type="checkbox" checked={allowSkip} onChange={(e) => setAllowSkip(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-navy" />
                Allow skipping questions
              </label>
              <label className="flex items-center gap-2 text-body-desktop text-slate-700">
                <input type="checkbox" checked={allDepts} onChange={(e) => setAllDepts(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-navy" />
                Applicable to all departments
              </label>
            </div>

            {!allDepts && (
              <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
                <p className="mb-2 text-caption font-semibold text-slate-600">Select applicable departments</p>
                <div className="flex flex-wrap gap-2">
                  {departments.map((d) => {
                    const checked = deptIds.includes(d.id);
                    return (
                      <label key={d.id} className="inline-flex items-center gap-2 rounded-lg bg-white px-3 py-1.5 text-body-desktop ring-1 ring-slate-200">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setDeptIds((prev) => (e.target.checked ? [...prev, d.id] : prev.filter((x) => x !== d.id)))
                          }
                        />
                        {d.name}
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="submit" loading={busy}>Create exam and continue</Button>
            </div>
          </form>
        </Card>
      )}

      {step === 1 && createdExamId && (
        <Card className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {REQUIRED_COLS.map((c) => (
              <span key={c} className="rounded-full bg-slate-100 px-3 py-1 text-caption font-medium text-slate-700">
                {c}
              </span>
            ))}
          </div>
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center hover:border-navy">
            <UploadCloud className="h-10 w-10 text-navy" />
            <span className="mt-3 text-card text-slate-900">
              {busy ? 'Reading question bank...' : 'Upload Excel or CSV question bank'}
            </span>
            <span className="mt-1 text-caption text-slate-500">Accepted: .xlsx, .csv — up to 5 MB and 2,000 rows</span>
            <input
              type="file"
              accept=".xlsx,.csv"
              className="sr-only"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) uploadQuestions(f);
              }}
            />
          </label>
          <div className="flex items-center justify-between text-caption text-slate-500">
            <a href={`/api/admin/exams/${createdExamId}/questions/template`} className="font-medium text-navy underline">
              Download question template
            </a>
            <Link href={`/admin/exams/${createdExamId}`} className="font-medium text-slate-600 underline">
              Skip for now
            </Link>
          </div>
        </Card>
      )}

      {step === 2 && preview && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Pill status="approved" label={`New: ${preview.summary.new}`} />
            <Pill status="waiting" label={`Duplicate in bank: ${preview.summary.duplicate_in_bank}`} />
            <Pill status="waiting" label={`Duplicate in file: ${preview.summary.duplicate_in_file}`} />
            <Pill status="rejected" label={`Invalid: ${preview.summary.invalid}`} />
          </div>
          <Card padding="none" className="overflow-hidden">
            <div className="max-h-96 overflow-auto">
              <table className="w-full text-left text-body-desktop">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-caption font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5">Row</th>
                    <th className="px-4 py-2.5">Question</th>
                    <th className="px-4 py-2.5">Answer</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {preview.rows.slice(0, 200).map((r) => (
                    <tr key={r.rowNumber}>
                      <td className="px-4 py-2 tabular-nums text-slate-500">{r.rowNumber}</td>
                      <td className="max-w-md truncate px-4 py-2 text-slate-900">{r.questionText || '—'}</td>
                      <td className="px-4 py-2 font-mono font-semibold text-navy">{r.correctOption || '—'}</td>
                      <td className="px-4 py-2">
                        <Pill
                          status={r.classification === 'new' ? 'approved' : r.classification === 'invalid' ? 'rejected' : 'waiting'}
                          label={r.classification.replace(/_/g, ' ')}
                        />
                      </td>
                      <td className="px-4 py-2 text-caption text-red-700">{r.errors.join('; ') || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setStep(1)}>Upload another file</Button>
            <Button onClick={confirmImport} disabled={preview.summary.new === 0} loading={busy}>
              Import {preview.summary.new} questions
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
