'use client';

import { useCallback, useEffect, useState } from 'react';

type Tab = 'attempts' | 'departments' | 'exams' | 'employees' | 'overrides';

export default function AdminReportsPage() {
  const [tab, setTab] = useState<Tab>('attempts');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [departmentId, setDepartmentId] = useState('all');
  const [examId, setExamId] = useState('all');

  const [departments, setDepartments] = useState<any[]>([]);
  const [exams, setExams] = useState<any[]>([]);
  const [report, setReport] = useState<any>({ perAttempt: [], departmentWise: [], examWise: [], employeeWise: [] });
  const [overrides, setOverrides] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Correction modal
  const [corrTarget, setCorrTarget] = useState<any>(null);
  const [corrScore, setCorrScore] = useState('');
  const [corrPassed, setCorrPassed] = useState(true);
  const [corrReason, setCorrReason] = useState('');

  // Override grant modal
  const [ovOpen, setOvOpen] = useState(false);
  const [ovEmpQuery, setOvEmpQuery] = useState('');
  const [ovEmpResults, setOvEmpResults] = useState<any[]>([]);
  const [ovEmpId, setOvEmpId] = useState('');
  const [ovExamId, setOvExamId] = useState('');
  const [ovType, setOvType] = useState<'cooldown' | 'clearance'>('cooldown');
  const [ovDays, setOvDays] = useState('7');
  const [ovReason, setOvReason] = useState('');

  const loadReports = useCallback(async () => {
    setError(null);
    const qs = new URLSearchParams({
      ...(dateFrom ? { dateFrom } : {}),
      ...(dateTo ? { dateTo } : {}),
      departmentId,
      examId,
    });
    const [rRes, ovRes] = await Promise.all([fetch(`/api/admin/reports?${qs}`), fetch('/api/admin/overrides')]);
    const rData = await rRes.json();
    const ovData = await ovRes.json();
    if (!rRes.ok) { setError(rData.error || 'Failed to load reports'); return; }
    setReport(rData);
    setOverrides(ovData.overrides || []);
  }, [dateFrom, dateTo, departmentId, examId]);

  useEffect(() => {
    Promise.all([fetch('/api/admin/departments'), fetch('/api/admin/exams')]).then(async ([dR, eR]) => {
      const d = await dR.json();
      const e = await eR.json();
      setDepartments(d.departments || []);
      setExams(e.exams || []);
      if (e.exams?.[0]) setOvExamId(e.exams[0].id);
    });
  }, []);

  useEffect(() => { loadReports(); }, [loadReports]);

  async function submitCorrection(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/admin/results/correct', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attemptId: corrTarget.attempt_id,
        newScorePercentage: Number(corrScore),
        newIsPassed: corrPassed,
        reason: corrReason,
      }),
    });
    const data = await res.json();
    if (!res.ok) { alert(data.error || 'Correction failed'); return; }
    setCorrTarget(null);
    loadReports();
  }

  async function grantOverride(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/admin/overrides', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        employeeId: ovEmpId,
        examId: ovExamId,
        overrideType: ovType,
        expiresDays: Number(ovDays),
        reason: ovReason,
      }),
    });
    const data = await res.json();
    if (!res.ok) { alert(data.error || 'Grant failed'); return; }
    setOvOpen(false); setOvReason(''); setOvEmpId(''); setOvEmpQuery('');
    loadReports();
  }

  async function revokeOverride(id: string) {
    const reason = prompt('Optional reason for revoking override:') || '';
    const res = await fetch('/api/admin/overrides', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ overrideId: id, reason }),
    });
    if (res.ok) loadReports();
  }

  const exportUrl = `/api/admin/reports/export?${new URLSearchParams({
    ...(dateFrom ? { dateFrom } : {}),
    ...(dateTo ? { dateTo } : {}),
    departmentId,
    examId,
  })}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-navy">Results, Reports &amp; Overrides</h1>
        <div className="flex gap-2">
          <button onClick={() => setOvOpen(true)} className="rounded border border-navy px-3 py-2 text-sm font-medium text-navy">+ Grant Override</button>
          <a href={exportUrl} className="rounded bg-navy px-4 py-2 text-sm font-medium text-white">Export Excel</a>
        </div>
      </div>

      <div className="flex flex-wrap gap-3 rounded-lg border bg-white p-3 text-sm">
        <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="rounded border px-2 py-1.5" />
        <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="rounded border px-2 py-1.5" />
        <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="rounded border px-2 py-1.5">
          <option value="all">All Departments</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select value={examId} onChange={(e) => setExamId(e.target.value)} className="rounded border px-2 py-1.5">
          <option value="all">All Exams</option>
          {exams.map((ex) => <option key={ex.id} value={ex.id}>{ex.name}</option>)}
        </select>
      </div>

      <div className="flex gap-2 border-b text-sm">
        {([
          ['attempts', 'Per Attempt'],
          ['departments', 'Department-Wise'],
          ['exams', 'Exam-Wise'],
          ['employees', 'Employee-Wise'],
          ['overrides', `Overrides (${overrides.length})`],
        ] as [Tab, string][]).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`border-b-2 px-3 py-2 font-medium ${tab === k ? 'border-navy text-navy' : 'border-transparent text-slate-500'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <div className="rounded bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      <div className="overflow-x-auto rounded-lg border bg-white text-sm">
        {tab === 'attempts' && (
          <table className="w-full text-left">
            <thead className="border-b bg-slate-50 text-xs uppercase text-slate-600">
              <tr><th className="p-3">Date</th><th className="p-3">Exam</th><th className="p-3">Employee</th><th className="p-3">Dept</th><th className="p-3">Score</th><th className="p-3">Result</th><th className="p-3 text-right">Action</th></tr>
            </thead>
            <tbody className="divide-y">
              {report.perAttempt.map((r: any) => (
                <tr key={r.id}>
                  <td className="p-3 text-xs text-slate-500">{new Date(r.computed_at).toLocaleDateString('en-IN')}</td>
                  <td className="p-3 font-medium">{r.exam_name}</td>
                  <td className="p-3">{r.employee_name} <span className="font-mono text-xs text-slate-400">{r.mobile_number}</span></td>
                  <td className="p-3 text-slate-600">{r.department_name}</td>
                  <td className="p-3 font-mono font-semibold">{r.score_percentage}%{r.is_corrected ? ' *' : ''}</td>
                  <td className="p-3"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${r.is_passed ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>{r.is_passed ? 'PASS' : 'FAIL'}</span></td>
                  <td className="p-3 text-right">
                    <button onClick={() => { setCorrTarget(r); setCorrScore(String(r.score_percentage)); setCorrPassed(r.is_passed); setCorrReason(''); }} className="text-xs font-medium text-navy hover:underline">Correct</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'departments' && (
          <table className="w-full text-left">
            <thead className="border-b bg-slate-50 text-xs uppercase text-slate-600">
              <tr><th className="p-3">Department</th><th className="p-3">Appeared</th><th className="p-3">Passed</th><th className="p-3">Failed</th><th className="p-3">Pending</th><th className="p-3">Pass %</th></tr>
            </thead>
            <tbody className="divide-y">
              {report.departmentWise.map((d: any) => (
                <tr key={d.department_name}><td className="p-3 font-medium">{d.department_name}</td><td className="p-3">{d.appeared}</td><td className="p-3 text-emerald-700">{d.passed}</td><td className="p-3 text-red-700">{d.failed}</td><td className="p-3">{d.pending}</td><td className="p-3 font-mono font-semibold">{d.pass_pct}%</td></tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'exams' && (
          <table className="w-full text-left">
            <thead className="border-b bg-slate-50 text-xs uppercase text-slate-600">
              <tr><th className="p-3">Exam</th><th className="p-3">Sessions</th><th className="p-3">Participants</th><th className="p-3">Average</th><th className="p-3">Best</th></tr>
            </thead>
            <tbody className="divide-y">
              {report.examWise.map((e: any) => (
                <tr key={e.exam_name}><td className="p-3 font-medium">{e.exam_name}</td><td className="p-3">{e.sessions}</td><td className="p-3">{e.participants}</td><td className="p-3 font-mono">{e.average_score}%</td><td className="p-3 font-mono font-semibold text-emerald-700">{e.best_score}%</td></tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'employees' && (
          <table className="w-full text-left">
            <thead className="border-b bg-slate-50 text-xs uppercase text-slate-600">
              <tr><th className="p-3">Employee</th><th className="p-3">Mobile</th><th className="p-3">Department</th><th className="p-3">Attempts</th><th className="p-3">Highest</th><th className="p-3">Latest</th></tr>
            </thead>
            <tbody className="divide-y">
              {report.employeeWise.map((e: any, i: number) => (
                <tr key={i}><td className="p-3 font-medium">{e.employee_name}</td><td className="p-3 font-mono text-xs">{e.mobile_number}</td><td className="p-3">{e.department_name}</td><td className="p-3">{e.attempts}</td><td className="p-3 font-mono font-semibold">{e.highest}%</td><td className="p-3 font-mono">{e.latest}%</td></tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'overrides' && (
          <table className="w-full text-left">
            <thead className="border-b bg-slate-50 text-xs uppercase text-slate-600">
              <tr><th className="p-3">Employee</th><th className="p-3">Exam</th><th className="p-3">Type</th><th className="p-3">Reason</th><th className="p-3">Status</th><th className="p-3 text-right">Action</th></tr>
            </thead>
            <tbody className="divide-y">
              {overrides.map((o) => {
                const status = o.consumed_at ? 'Consumed' : o.revoked_at ? 'Revoked' : new Date(o.expires_at).getTime() <= Date.now() ? 'Expired' : 'Active';
                return (
                  <tr key={o.id}>
                    <td className="p-3 font-medium">{o.employee_name} <span className="font-mono text-xs text-slate-400">{o.mobile_number}</span></td>
                    <td className="p-3">{o.exam_name}</td>
                    <td className="p-3 uppercase text-xs">{o.override_type}</td>
                    <td className="p-3 text-xs text-slate-600">{o.reason}</td>
                    <td className="p-3 text-xs font-medium">{status}</td>
                    <td className="p-3 text-right">
                      {status === 'Active' && <button onClick={() => revokeOverride(o.id)} className="text-xs text-red-600 hover:underline">Revoke</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {corrTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={submitCorrection} className="w-full max-w-md space-y-3 rounded-lg bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-navy">Manual Result Correction</h2>
            <p className="text-xs text-slate-500">{corrTarget.employee_name} — {corrTarget.exam_name} (Original: {corrTarget.original_score_percentage}%)</p>
            <input type="number" step="0.01" min={0} max={100} value={corrScore} onChange={(e) => setCorrScore(e.target.value)} required placeholder="New Score %" className="w-full rounded border px-3 py-2 text-sm" />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={corrPassed} onChange={(e) => setCorrPassed(e.target.checked)} /> Passed</label>
            <textarea value={corrReason} onChange={(e) => setCorrReason(e.target.value)} required rows={2} placeholder="Mandatory reason for correction..." className="w-full rounded border p-2 text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCorrTarget(null)} className="rounded border px-4 py-2 text-sm">Cancel</button>
              <button type="submit" className="rounded bg-navy px-4 py-2 text-sm font-medium text-white">Save Correction</button>
            </div>
          </form>
        </div>
      )}

      {ovOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={grantOverride} className="w-full max-w-md space-y-3 rounded-lg bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-navy">Grant One-Time Override</h2>
            <input
              value={ovEmpQuery}
              onChange={async (e) => {
                setOvEmpQuery(e.target.value);
                if (e.target.value.length >= 2) {
                  const r = await fetch(`/api/admin/employees?search=${encodeURIComponent(e.target.value)}&status=active&pageSize=10`);
                  const d = await r.json();
                  setOvEmpResults(d.employees || []);
                }
              }}
              placeholder="Search employee name or mobile..."
              className="w-full rounded border px-3 py-2 text-sm"
            />
            {ovEmpResults.length > 0 && (
              <select value={ovEmpId} onChange={(e) => setOvEmpId(e.target.value)} required className="w-full rounded border px-3 py-2 text-sm">
                <option value="">Select employee...</option>
                {ovEmpResults.map((e) => <option key={e.id} value={e.id}>{e.full_name} ({e.masked_mobile})</option>)}
              </select>
            )}
            <select value={ovExamId} onChange={(e) => setOvExamId(e.target.value)} required className="w-full rounded border px-3 py-2 text-sm">
              {exams.map((ex) => <option key={ex.id} value={ex.id}>{ex.name}</option>)}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <select value={ovType} onChange={(e) => setOvType(e.target.value as any)} className="rounded border px-3 py-2 text-sm">
                <option value="cooldown">Cooldown Override</option>
                <option value="clearance">Clearance Override</option>
              </select>
              <input type="number" min={1} max={30} value={ovDays} onChange={(e) => setOvDays(e.target.value)} className="rounded border px-3 py-2 text-sm" placeholder="Expiry days" />
            </div>
            <textarea value={ovReason} onChange={(e) => setOvReason(e.target.value)} required rows={2} placeholder="Mandatory reason..." className="w-full rounded border p-2 text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOvOpen(false)} className="rounded border px-4 py-2 text-sm">Cancel</button>
              <button type="submit" disabled={!ovEmpId} className="rounded bg-navy px-4 py-2 text-sm font-medium text-white disabled:opacity-40">Grant</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
