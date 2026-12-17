'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

interface Department { id: string; name: string; is_active: boolean }
interface Exam {
  id: string;
  name: string;
  description: string | null;
  passing_percentage: number;
  cooldown_days: number | null;
  questions_per_attempt: number;
  duration_minutes: number;
  allow_skip: boolean;
  all_departments: boolean;
  department_ids: string[];
  is_active: boolean;
  active_question_count: number;
  total_question_count: number;
}

export default function ExamsPage() {
  const [exams, setExams] = useState<Exam[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [defaultCooldown, setDefaultCooldown] = useState(7);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Exam | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [passingPct, setPassingPct] = useState('80');
  const [cooldownDays, setCooldownDays] = useState('');
  const [questionsPerAttempt, setQuestionsPerAttempt] = useState('20');
  const [durationMinutes, setDurationMinutes] = useState('20');
  const [allowSkip, setAllowSkip] = useState(false);
  const [allDepartments, setAllDepartments] = useState(true);
  const [selectedDeptIds, setSelectedDeptIds] = useState<string[]>([]);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [exRes, depRes] = await Promise.all([fetch('/api/admin/exams'), fetch('/api/admin/departments')]);
      const exData = await exRes.json();
      const depData = await depRes.json();
      if (!exRes.ok) throw new Error(exData.error || 'Failed to load exams');
      setExams(exData.exams || []);
      setDefaultCooldown(exData.defaultCooldownDays ?? 7);
      setDepartments(depData.departments || []);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadAll(); }, []);

  function openNew() {
    setEditing(null);
    setName(''); setDescription(''); setPassingPct('80'); setCooldownDays('');
    setQuestionsPerAttempt('20'); setDurationMinutes('20'); setAllowSkip(false);
    setAllDepartments(true); setSelectedDeptIds([]); setIsActive(true); setFormErr(null);
    setModalOpen(true);
  }

  function openEdit(ex: Exam) {
    setEditing(ex);
    setName(ex.name);
    setDescription(ex.description || '');
    setPassingPct(String(ex.passing_percentage));
    setCooldownDays(ex.cooldown_days === null ? '' : String(ex.cooldown_days));
    setQuestionsPerAttempt(String(ex.questions_per_attempt));
    setDurationMinutes(String(ex.duration_minutes));
    setAllowSkip(ex.allow_skip);
    setAllDepartments(ex.all_departments);
    setSelectedDeptIds(ex.department_ids || []);
    setIsActive(ex.is_active);
    setFormErr(null);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormErr(null);
    try {
      const body = {
        ...(editing ? { id: editing.id } : {}),
        name,
        description: description || null,
        passing_percentage: Number(passingPct),
        cooldown_days: cooldownDays.trim() === '' ? null : Number(cooldownDays),
        questions_per_attempt: Number(questionsPerAttempt),
        duration_minutes: Number(durationMinutes),
        allow_skip: allowSkip,
        all_departments: allDepartments,
        department_ids: allDepartments ? [] : selectedDeptIds,
        is_active: isActive,
      };
      const res = await fetch('/api/admin/exams', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Save failed');
      setModalOpen(false);
      loadAll();
    } catch (e: any) {
      setFormErr(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(ex: Exam) {
    const res = await fetch('/api/admin/exams', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: ex.id, is_active: !ex.is_active }),
    });
    if (res.ok) loadAll();
  }

  function toggleDept(id: string) {
    setSelectedDeptIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  const deptNameMap = new Map(departments.map((d) => [d.id, d.name]));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-navy">Exams &amp; Question Banks</h1>
          <p className="text-sm text-slate-500">Each exam owns one question bank and its pass/cooldown rules.</p>
        </div>
        <button onClick={openNew} className="rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-dark">
          + New Exam
        </button>
      </div>

      {error && <div className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      <div className="overflow-x-auto rounded-lg border bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-slate-50 text-xs uppercase text-slate-600">
            <tr>
              <th className="px-4 py-3">Exam</th>
              <th className="px-4 py-3">Bank (Active / Total)</th>
              <th className="px-4 py-3">Attempt Rules</th>
              <th className="px-4 py-3">Departments</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {loading ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">Loading exams...</td></tr>
            ) : exams.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">No exams yet. Create one to import questions.</td></tr>
            ) : exams.map((ex) => (
              <tr key={ex.id} className="hover:bg-slate-50">
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-900">{ex.name}</div>
                  {ex.description && <div className="text-xs text-slate-500">{ex.description}</div>}
                </td>
                <td className="px-4 py-3">
                  <span className={ex.active_question_count < ex.questions_per_attempt ? 'font-medium text-amber-700' : 'text-slate-700'}>
                    {ex.active_question_count} / {ex.total_question_count}
                  </span>
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  {ex.questions_per_attempt} Q · {ex.duration_minutes} min · Pass {ex.passing_percentage}% · Cooldown {ex.cooldown_days ?? `${defaultCooldown} (default)`}d{ex.allow_skip ? ' · Skip OK' : ''}
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  {ex.all_departments ? 'All departments' : ex.department_ids.map((id) => deptNameMap.get(id) || 'Unknown').join(', ')}
                </td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ex.is_active ? 'bg-green-100 text-green-800' : 'bg-slate-100 text-slate-600'}`}>
                    {ex.is_active ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td className="space-x-2 px-4 py-3 text-right">
                  <Link href={`/admin/exams/${ex.id}/questions`} className="font-medium text-navy hover:underline">Questions</Link>
                  <button onClick={() => openEdit(ex)} className="text-slate-600 hover:underline">Edit</button>
                  <button onClick={() => toggleActive(ex)} className="text-slate-600 hover:underline">
                    {ex.is_active ? 'Deactivate' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={handleSave} className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-lg bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-navy">{editing ? 'Edit Exam' : 'Create Exam'}</h2>
            {formErr && <div className="rounded bg-red-50 p-2 text-sm text-red-700">{formErr}</div>}

            <div>
              <label className="block text-xs font-medium text-slate-700">Exam Name *</label>
              <input value={name} onChange={(e) => setName(e.target.value)} required className="mt-1 w-full rounded border px-3 py-2 text-sm" placeholder="e.g. Electrical Safety" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Description</label>
              <input value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1 w-full rounded border px-3 py-2 text-sm" />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Passing % *</label>
                <input type="number" min={1} max={100} value={passingPct} onChange={(e) => setPassingPct(e.target.value)} required className="mt-1 w-full rounded border px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Cooldown Days (blank = {defaultCooldown}d default)</label>
                <input type="number" min={0} max={365} value={cooldownDays} onChange={(e) => setCooldownDays(e.target.value)} className="mt-1 w-full rounded border px-3 py-2 text-sm" placeholder={`Default (${defaultCooldown})`} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Questions / Attempt *</label>
                <input type="number" min={1} max={500} value={questionsPerAttempt} onChange={(e) => setQuestionsPerAttempt(e.target.value)} required className="mt-1 w-full rounded border px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Duration (minutes) *</label>
                <input type="number" min={1} max={300} value={durationMinutes} onChange={(e) => setDurationMinutes(e.target.value)} required className="mt-1 w-full rounded border px-3 py-2 text-sm" />
              </div>
            </div>

            <div className="flex items-center gap-6 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={allowSkip} onChange={(e) => setAllowSkip(e.target.checked)} /> Allow skipping</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> Active</label>
            </div>

            <div className="space-y-2 rounded border p-3">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={allDepartments} onChange={(e) => setAllDepartments(e.target.checked)} />
                Applicable to all departments
              </label>
              {!allDepartments && (
                <div className="grid grid-cols-2 gap-1 pt-2 text-sm">
                  {departments.filter((d) => d.is_active).map((d) => (
                    <label key={d.id} className="flex items-center gap-2">
                      <input type="checkbox" checked={selectedDeptIds.includes(d.id)} onChange={() => toggleDept(d.id)} />
                      {d.name}
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="rounded border px-4 py-2 text-sm">Cancel</button>
              <button type="submit" disabled={saving} className="rounded bg-navy px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
