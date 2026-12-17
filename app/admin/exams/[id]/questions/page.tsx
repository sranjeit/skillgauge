'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { ParsedQuestionRow } from '@/lib/validation';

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

export default function ExamQuestionsPage() {
  const params = useParams<{ id: string }>();
  const examId = params.id;

  const [examName, setExamName] = useState('');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add/Edit modal
  const [editOpen, setEditOpen] = useState(false);
  const [editing, setEditing] = useState<Question | null>(null);
  const [qText, setQText] = useState('');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [correct, setCorrect] = useState<'A' | 'B' | 'C' | 'D'>('A');
  const [formErr, setFormErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Preview modal (employee view)
  const [previewQ, setPreviewQ] = useState<Question | null>(null);

  // Excel import modal
  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState<ParsedQuestionRow[]>([]);
  const [importSummary, setImportSummary] = useState<any>(null);
  const [importErr, setImportErr] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const loadQuestions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ status: statusFilter, ...(search ? { search } : {}) });
      const res = await fetch(`/api/admin/exams/${examId}/questions?${qs}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load questions');
      setExamName(data.exam?.name || '');
      setQuestions(data.questions || []);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [examId, search, statusFilter]);

  useEffect(() => { loadQuestions(); }, [loadQuestions]);

  function openNew() {
    setEditing(null); setQText(''); setOptA(''); setOptB(''); setOptC(''); setOptD(''); setCorrect('A'); setFormErr(null);
    setEditOpen(true);
  }

  function openEdit(q: Question) {
    setEditing(q); setQText(q.question_text); setOptA(q.option_a); setOptB(q.option_b);
    setOptC(q.option_c); setOptD(q.option_d); setCorrect(q.correct_option); setFormErr(null);
    setEditOpen(true);
  }

  async function saveQuestion(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setFormErr(null);
    try {
      const res = await fetch(`/api/admin/exams/${examId}/questions`, {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(editing ? { id: editing.id } : {}),
          question_text: qText, option_a: optA, option_b: optB, option_c: optC, option_d: optD, correct_option: correct,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Save failed');
      setEditOpen(false);
      loadQuestions();
    } catch (e: any) {
      setFormErr(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(q: Question) {
    const res = await fetch(`/api/admin/exams/${examId}/questions`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: q.id, is_active: !q.is_active }),
    });
    if (res.ok) loadQuestions();
  }

  async function deleteQuestion(q: Question) {
    if (!confirm('Delete this unused question permanently?')) return;
    const res = await fetch(`/api/admin/exams/${examId}/questions?questionId=${q.id}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) { alert(data.error || 'Delete failed'); return; }
    loadQuestions();
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportErr(null); setImporting(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`/api/admin/exams/${examId}/questions/import`, { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Preview failed');
      setImportRows(data.preview || []);
      setImportSummary(data.summary);
    } catch (err: any) {
      setImportErr(err.message);
    } finally {
      setImporting(false);
    }
  }

  async function confirmImport() {
    setImporting(true); setImportErr(null);
    try {
      const res = await fetch(`/api/admin/exams/${examId}/questions/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: importRows }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Import failed');
      setImportOpen(false);
      setImportRows([]); setImportSummary(null);
      loadQuestions();
    } catch (err: any) {
      setImportErr(err.message);
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/admin/exams" className="text-xs text-slate-500 hover:underline">&larr; Back to Exams</Link>
          <h1 className="text-2xl font-semibold text-navy">{examName || 'Question Bank'}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`/api/admin/exams/${examId}/questions/template`} className="rounded border bg-white px-3 py-2 text-sm hover:bg-slate-50">Template</a>
          <a href={`/api/admin/exams/${examId}/questions/export`} className="rounded border bg-white px-3 py-2 text-sm hover:bg-slate-50">Export</a>
          <button onClick={() => { setImportRows([]); setImportSummary(null); setImportErr(null); setImportOpen(true); }} className="rounded border border-navy px-3 py-2 text-sm font-medium text-navy hover:bg-slate-50">Import Excel</button>
          <button onClick={openNew} className="rounded bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-dark">+ Add Question</button>
        </div>
      </div>

      <div className="flex gap-3">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search questions..." className="w-72 rounded border px-3 py-2 text-sm" />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded border px-3 py-2 text-sm">
          <option value="all">All</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      {error && <div className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      <div className="overflow-x-auto rounded-lg border bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-slate-50 text-xs uppercase text-slate-600">
            <tr>
              <th className="px-4 py-3">Question</th>
              <th className="px-4 py-3">Correct</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {loading ? (
              <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-400">Loading...</td></tr>
            ) : questions.length === 0 ? (
              <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-400">No questions found.</td></tr>
            ) : questions.map((q) => (
              <tr key={q.id} className="hover:bg-slate-50">
                <td className="max-w-xl px-4 py-3">
                  <div className="font-medium text-slate-900">{q.question_text}</div>
                  <div className="mt-1 text-xs text-slate-500">A: {q.option_a} · B: {q.option_b} · C: {q.option_c} · D: {q.option_d}</div>
                </td>
                <td className="px-4 py-3 font-semibold text-navy">{q.correct_option}</td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2 py-0.5 text-xs ${q.is_active ? 'bg-green-100 text-green-800' : 'bg-slate-100 text-slate-600'}`}>
                    {q.is_active ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td className="space-x-2 whitespace-nowrap px-4 py-3 text-right">
                  <button onClick={() => setPreviewQ(q)} className="text-navy hover:underline">Preview</button>
                  <button onClick={() => openEdit(q)} className="text-slate-600 hover:underline">Edit</button>
                  <button onClick={() => toggleActive(q)} className="text-slate-600 hover:underline">{q.is_active ? 'Deactivate' : 'Activate'}</button>
                  {!q.used_in_attempts && (
                    <button onClick={() => deleteQuestion(q)} className="text-red-600 hover:underline">Delete</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={saveQuestion} className="w-full max-w-lg space-y-3 rounded-lg bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-navy">{editing ? 'Edit Question' : 'Add Question'}</h2>
            {formErr && <div className="rounded bg-red-50 p-2 text-sm text-red-700">{formErr}</div>}
            <textarea value={qText} onChange={(e) => setQText(e.target.value)} required rows={3} placeholder="Question text" className="w-full rounded border p-2 text-sm" />
            <input value={optA} onChange={(e) => setOptA(e.target.value)} required placeholder="Option A" className="w-full rounded border px-3 py-2 text-sm" />
            <input value={optB} onChange={(e) => setOptB(e.target.value)} required placeholder="Option B" className="w-full rounded border px-3 py-2 text-sm" />
            <input value={optC} onChange={(e) => setOptC(e.target.value)} required placeholder="Option C" className="w-full rounded border px-3 py-2 text-sm" />
            <input value={optD} onChange={(e) => setOptD(e.target.value)} required placeholder="Option D" className="w-full rounded border px-3 py-2 text-sm" />
            <div className="flex items-center gap-2 text-sm">
              <label className="font-medium">Correct Answer:</label>
              <select value={correct} onChange={(e) => setCorrect(e.target.value as any)} className="rounded border px-3 py-1">
                {(['A', 'B', 'C', 'D'] as const).map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditOpen(false)} className="rounded border px-4 py-2 text-sm">Cancel</button>
              <button type="submit" disabled={saving} className="rounded bg-navy px-4 py-2 text-sm text-white">{saving ? 'Saving...' : 'Save'}</button>
            </div>
          </form>
        </div>
      )}

      {previewQ && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md space-y-4 rounded-xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Employee Mobile Preview</span>
              <span className="rounded bg-amber-100 px-2 py-0.5 font-medium text-amber-800">Admin only: Answer {previewQ.correct_option}</span>
            </div>
            <p className="text-base font-semibold text-slate-900">{previewQ.question_text}</p>
            <div className="space-y-2">
              {([['A', previewQ.option_a], ['B', previewQ.option_b], ['C', previewQ.option_c], ['D', previewQ.option_d]] as const).map(([k, txt]) => (
                <div key={k} className="rounded-lg border px-4 py-3 text-sm"><span className="mr-2 font-semibold">{k}.</span>{txt}</div>
              ))}
            </div>
            <button onClick={() => setPreviewQ(null)} className="w-full rounded-lg bg-navy py-2 text-sm font-medium text-white">Close Preview</button>
          </div>
        </div>
      )}

      {importOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl space-y-4 overflow-y-auto rounded-lg bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-navy">Import Questions from Excel (.xlsx)</h2>
            <p className="text-xs text-slate-500">Columns: Question | Option A | Option B | Option C | Option D | Correct Answer (A–D). Max 5 MB, 2,000 rows.</p>
            <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFileUpload} disabled={importing} className="text-sm" />
            {importErr && <div className="rounded bg-red-50 p-2 text-sm text-red-700">{importErr}</div>}

            {importSummary && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-3 text-xs font-medium">
                  <span className="rounded bg-green-100 px-2 py-1 text-green-800">New: {importSummary.new}</span>
                  <span className="rounded bg-amber-100 px-2 py-1 text-amber-800">Dup in bank: {importSummary.duplicateInBank}</span>
                  <span className="rounded bg-orange-100 px-2 py-1 text-orange-800">Dup in file: {importSummary.duplicateInFile}</span>
                  <span className="rounded bg-red-100 px-2 py-1 text-red-800">Invalid: {importSummary.invalid}</span>
                </div>
                <div className="max-h-64 overflow-y-auto rounded border">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50"><tr><th className="p-2">Row</th><th className="p-2">Question</th><th className="p-2">Ans</th><th className="p-2">Status</th></tr></thead>
                    <tbody className="divide-y">
                      {importRows.map((r) => (
                        <tr key={r.rowNumber}>
                          <td className="p-2">{r.rowNumber}</td>
                          <td className="p-2">{r.questionText || '—'}</td>
                          <td className="p-2">{r.correctOption || '—'}</td>
                          <td className="p-2">{r.status}{r.errors.length > 0 ? `: ${r.errors.join('; ')}` : ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button onClick={() => setImportOpen(false)} className="rounded border px-4 py-2 text-sm">Cancel</button>
              {importSummary && importSummary.new > 0 && (
                <button onClick={confirmImport} disabled={importing} className="rounded bg-navy px-4 py-2 text-sm font-medium text-white">
                  {importing ? 'Importing...' : `Confirm & Save ${importSummary.new} New`}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
