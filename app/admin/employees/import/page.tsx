'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

interface PreviewRow {
  rowNumber: number;
  fullName: string;
  rawMobile: string;
  normalisedMobile: string | null;
  departmentName: string;
  status: 'new' | 'update' | 'duplicate_in_file' | 'invalid';
  errors: string[];
}

interface ImportSummary {
  total: number;
  new: number;
  update: number;
  duplicateInFile: number;
  invalid: number;
}

export default function EmployeeImportPage() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<PreviewRow[] | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [updateExisting, setUpdateExisting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [finalReport, setFinalReport] = useState<{
    total: number;
    inserted: number;
    updated: number;
    skipped: number;
    rejected: number;
  } | null>(null);

  async function handleFilePreview(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;

    setUploading(true);
    setError(null);
    setPreview(null);
    setSummary(null);
    setFinalReport(null);

    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await fetch('/api/admin/employees/import', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to parse Excel file');

      setPreview(data.preview || []);
      setSummary(data.summary || null);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  }

  async function handleConfirmImport() {
    if (!preview || preview.length === 0) return;
    if (!confirm(`Confirm importing ${preview.length} rows? Valid records will be committed to the database.`)) {
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const res = await fetch('/api/admin/employees/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rows: preview,
          updateExisting,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save import');

      setFinalReport(data.summary);
      setPreview(null);
      setSummary(null);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-navy">Import Employees (Excel / CSV)</h1>
          <p className="text-sm text-slate-500">
            Upload an Excel (.xlsx) file with columns: <span className="font-mono font-medium">Employee Name | Mobile Number | Department</span>
          </p>
        </div>
        <div className="flex gap-3">
          <a
            href="/api/admin/employees/template"
            download
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          >
            Download Sample Template
          </a>
          <Link
            href="/admin/employees"
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          >
            Back to Employee List
          </Link>
        </div>
      </div>

      {error && <div className="rounded-lg bg-red-50 p-4 text-sm text-red-600">{error}</div>}

      {/* Upload Box */}
      {!finalReport && (
        <div className="rounded-lg bg-white p-6 shadow">
          <form onSubmit={handleFilePreview} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700">Choose .xlsx or .csv File (Max 5 MB, up to 5,000 rows)</label>
              <input
                type="file"
                accept=".xlsx, .xls, .csv"
                required
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="mt-2 block w-full text-sm text-slate-500 file:mr-4 file:rounded-md file:border-0 file:bg-navy/10 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-navy hover:file:bg-navy/20"
              />
            </div>
            <button
              type="submit"
              disabled={uploading || !file}
              className="rounded-lg bg-navy px-5 py-2.5 text-sm font-medium text-white shadow hover:bg-navy-dark disabled:opacity-50"
            >
              {uploading ? 'Analyzing and Validating...' : 'Upload & Preview'}
            </button>
          </form>
        </div>
      )}

      {/* Final Save Summary */}
      {finalReport && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-emerald-900">Import Completed Successfully</h2>
          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-5 text-center">
            <div className="rounded-lg bg-white p-3 shadow-sm">
              <div className="text-xs text-slate-500">Total Rows</div>
              <div className="text-xl font-bold text-slate-900">{finalReport.total}</div>
            </div>
            <div className="rounded-lg bg-white p-3 shadow-sm">
              <div className="text-xs text-emerald-600">Inserted (New)</div>
              <div className="text-xl font-bold text-emerald-700">{finalReport.inserted}</div>
            </div>
            <div className="rounded-lg bg-white p-3 shadow-sm">
              <div className="text-xs text-blue-600">Updated</div>
              <div className="text-xl font-bold text-blue-700">{finalReport.updated}</div>
            </div>
            <div className="rounded-lg bg-white p-3 shadow-sm">
              <div className="text-xs text-amber-600">Skipped</div>
              <div className="text-xl font-bold text-amber-700">{finalReport.skipped}</div>
            </div>
            <div className="rounded-lg bg-white p-3 shadow-sm">
              <div className="text-xs text-rose-600">Rejected (Errors)</div>
              <div className="text-xl font-bold text-rose-700">{finalReport.rejected}</div>
            </div>
          </div>
          <div className="mt-6 flex justify-end gap-3">
            <button
              onClick={() => {
                setFinalReport(null);
                setFile(null);
              }}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm"
            >
              Import Another File
            </button>
            <Link
              href="/admin/employees"
              className="rounded-md bg-navy px-4 py-2 text-sm font-medium text-white shadow hover:bg-navy-dark"
            >
              Go to Employee Directory
            </Link>
          </div>
        </div>
      )}

      {/* Preview Table & Confirmation */}
      {preview && summary && (
        <div className="space-y-4">
          {/* Summary Badges */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-white p-4 shadow">
            <div className="flex flex-wrap gap-2 text-sm">
              <span className="rounded-md bg-slate-100 px-3 py-1 font-medium text-slate-700">
                Total: {summary.total}
              </span>
              <span className="rounded-md bg-emerald-100 px-3 py-1 font-medium text-emerald-800">
                New: {summary.new}
              </span>
              <span className="rounded-md bg-blue-100 px-3 py-1 font-medium text-blue-800">
                Existing Updates: {summary.update}
              </span>
              <span className="rounded-md bg-amber-100 px-3 py-1 font-medium text-amber-800">
                File Duplicates: {summary.duplicateInFile}
              </span>
              <span className="rounded-md bg-rose-100 px-3 py-1 font-medium text-rose-800">
                Invalid: {summary.invalid}
              </span>
            </div>

            <div className="flex items-center gap-4">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={updateExisting}
                  onChange={(e) => setUpdateExisting(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-navy focus:ring-navy"
                />
                Update existing records (by mobile number)
              </label>

              <button
                onClick={handleConfirmImport}
                disabled={saving}
                className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-medium text-white shadow hover:bg-emerald-700 disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Confirm & Save to Database'}
              </button>
            </div>
          </div>

          <div className="overflow-hidden rounded-lg bg-white shadow">
            <div className="max-h-[500px] overflow-y-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-slate-600 sticky top-0">
                  <tr>
                    <th className="px-4 py-3 font-medium">Row #</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Employee Name</th>
                    <th className="px-4 py-3 font-medium">Mobile Number</th>
                    <th className="px-4 py-3 font-medium">Department</th>
                    <th className="px-4 py-3 font-medium">Validation / Errors</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {preview.map((r) => {
                    const statusColors = {
                      new: 'bg-emerald-100 text-emerald-800',
                      update: 'bg-blue-100 text-blue-800',
                      duplicate_in_file: 'bg-amber-100 text-amber-800',
                      invalid: 'bg-rose-100 text-rose-800',
                    };
                    const statusLabels = {
                      new: 'New',
                      update: 'Update',
                      duplicate_in_file: 'Duplicate in File',
                      invalid: 'Invalid',
                    };

                    return (
                      <tr key={r.rowNumber} className={r.status === 'invalid' || r.status === 'duplicate_in_file' ? 'bg-rose-50/40' : ''}>
                        <td className="px-4 py-3 text-slate-500 font-mono text-xs">{r.rowNumber}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusColors[r.status]}`}>
                            {statusLabels[r.status]}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900">{r.fullName || '—'}</td>
                        <td className="px-4 py-3 font-mono text-slate-700">
                          {r.normalisedMobile ? r.normalisedMobile : r.rawMobile || '—'}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{r.departmentName || '—'}</td>
                        <td className="px-4 py-3 text-xs">
                          {r.errors.length > 0 ? (
                            <span className="text-rose-600 font-medium">{r.errors.join(', ')}</span>
                          ) : (
                            <span className="text-emerald-600">Valid</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
