'use client';

import { useState } from 'react';
import Link from 'next/link';
import { UploadCloud } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Pill } from '@/components/ui/Pill';
import { Stepper } from '@/components/ui/Stepper';
import { useToast } from '@/components/ui/Toast';

interface PreviewRow {
  rowNumber: number;
  fullName: string;
  mobileNumber: string;
  departmentName: string;
  classification: 'new' | 'update' | 'duplicate_in_file' | 'invalid';
  errors: string[];
}

interface PreviewData {
  summary: { total: number; new: number; update: number; duplicate_in_file: number; invalid: number };
  rows: PreviewRow[];
}

interface CommitSummary {
  total: number;
  inserted: number;
  updated: number;
  skipped: number;
  rejected: number;
}

const STEPS = ['Upload', 'Review', 'Confirm', 'Done'];

export default function EmployeeImportPage() {
  const { toast } = useToast();
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [updateExisting, setUpdateExisting] = useState(true);
  const [result, setResult] = useState<CommitSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePreview(selectedFile: File) {
    setFile(selectedFile);
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      const res = await fetch('/api/admin/employees/import', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not parse file.');
      setPreview(data);
      setStep(1);
    } catch (e: any) {
      setError(e.message || 'Could not read that file. Check the columns and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirm() {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/employees/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: preview.rows, updateExisting }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Import failed.');
      setResult(data.summary);
      setStep(3);
      toast(
        `Employees imported: ${data.summary.inserted} added, ${data.summary.updated} updated.`,
        'success'
      );
    } catch (e: any) {
      setError(e.message || 'Import failed. Try again.');
    } finally {
      setBusy(false);
    }
  }

  const actionableCount = preview
    ? preview.summary.new + (updateExisting ? preview.summary.update : 0)
    : 0;

  const visibleRows = (preview?.rows || []).filter((r) =>
    onlyProblems ? r.classification === 'invalid' || r.classification === 'duplicate_in_file' : true
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-page text-slate-900">Import employees</h1>
          <p className="mt-1 text-body-desktop text-slate-500">
            Upload an Excel or CSV file with Employee Name, Mobile Number, and Department.
          </p>
        </div>
        <Link href="/admin/employees">
          <Button variant="secondary">Back to employees</Button>
        </Link>
      </div>

      <Stepper steps={STEPS} current={step} />

      {error && (
        <div role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-body-desktop text-red-700 ring-1 ring-red-200">
          {error}
        </div>
      )}

      {step === 0 && (
        <Card className="space-y-4">
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center transition-colors hover:border-navy hover:bg-slate-100/70">
            <UploadCloud className="h-10 w-10 text-navy" />
            <span className="mt-3 text-card text-slate-900">
              {busy ? 'Reading file...' : 'Choose an Excel or CSV file'}
            </span>
            <span className="mt-1 text-caption text-slate-500">
              Accepted: .xlsx, .csv — up to 5 MB and 5,000 rows
            </span>
            <input
              type="file"
              accept=".xlsx,.csv"
              className="sr-only"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handlePreview(f);
              }}
            />
          </label>
          <div className="flex items-center justify-between text-caption text-slate-500">
            <span>Required columns: Employee Name, Mobile Number, Department</span>
            <a href="/api/admin/employees/template" className="font-medium text-navy underline">
              Download template
            </a>
          </div>
        </Card>
      )}

      {(step === 1 || step === 2) && preview && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <Pill status="approved" label={`New: ${preview.summary.new}`} />
              <Pill status="in_progress" label={`Update: ${preview.summary.update}`} />
              <Pill status="waiting" label={`Duplicate in file: ${preview.summary.duplicate_in_file}`} />
              <Pill status="rejected" label={`Invalid: ${preview.summary.invalid}`} />
            </div>
            <label className="flex items-center gap-2 text-body-desktop text-slate-700">
              <input
                type="checkbox"
                checked={onlyProblems}
                onChange={(e) => setOnlyProblems(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-navy"
              />
              Show only problem rows
            </label>
          </div>

          <Card padding="none" className="overflow-hidden">
            <div className="max-h-96 overflow-auto">
              <table className="w-full text-left text-body-desktop">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-caption font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5">Row</th>
                    <th className="px-4 py-2.5">Name</th>
                    <th className="px-4 py-2.5">Mobile</th>
                    <th className="px-4 py-2.5">Department</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleRows.slice(0, 200).map((r) => (
                    <tr key={r.rowNumber}>
                      <td className="px-4 py-2 tabular-nums text-slate-500">{r.rowNumber}</td>
                      <td className="px-4 py-2 font-medium text-slate-900">{r.fullName || '—'}</td>
                      <td className="px-4 py-2 font-mono tabular-nums text-slate-700">{r.mobileNumber || '—'}</td>
                      <td className="px-4 py-2 text-slate-600">{r.departmentName || '—'}</td>
                      <td className="px-4 py-2">
                        <Pill
                          status={
                            r.classification === 'new'
                              ? 'approved'
                              : r.classification === 'update'
                              ? 'in_progress'
                              : r.classification === 'duplicate_in_file'
                              ? 'waiting'
                              : 'rejected'
                          }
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

          <Card className="flex flex-wrap items-center justify-between gap-4">
            <label className="flex items-center gap-2.5 text-body-desktop text-slate-700">
              <input
                type="checkbox"
                checked={updateExisting}
                onChange={(e) => setUpdateExisting(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-navy"
              />
              Update existing records with matching mobile numbers
            </label>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => { setStep(0); setPreview(null); setFile(null); }}>
                Start over
              </Button>
              <Button onClick={handleConfirm} disabled={actionableCount === 0} loading={busy}>
                Import {actionableCount} {actionableCount === 1 ? 'employee' : 'employees'}
              </Button>
            </div>
          </Card>
          {file && <p className="text-caption text-slate-500">File: {file.name}</p>}
        </div>
      )}

      {step === 3 && result && (
        <Card className="space-y-5">
          <h2 className="text-section text-slate-900">Import complete</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-xl bg-slate-50 p-3 text-center">
              <div className="text-xl font-semibold tabular-nums text-slate-900">{result.total}</div>
              <div className="text-caption text-slate-500">Total rows</div>
            </div>
            <div className="rounded-xl bg-emerald-50 p-3 text-center">
              <div className="text-xl font-semibold tabular-nums text-emerald-700">{result.inserted}</div>
              <div className="text-caption text-emerald-800">Added</div>
            </div>
            <div className="rounded-xl bg-sky-50 p-3 text-center">
              <div className="text-xl font-semibold tabular-nums text-sky-dark">{result.updated}</div>
              <div className="text-caption text-sky-dark">Updated</div>
            </div>
            <div className="rounded-xl bg-amber-50 p-3 text-center">
              <div className="text-xl font-semibold tabular-nums text-amber-800">{result.skipped}</div>
              <div className="text-caption text-amber-800">Skipped</div>
            </div>
            <div className="rounded-xl bg-red-50 p-3 text-center">
              <div className="text-xl font-semibold tabular-nums text-red-700">{result.rejected}</div>
              <div className="text-caption text-red-700">Rejected</div>
            </div>
          </div>
          <Link href="/admin/employees">
            <Button>Back to employees</Button>
          </Link>
        </Card>
      )}
    </div>
  );
}
