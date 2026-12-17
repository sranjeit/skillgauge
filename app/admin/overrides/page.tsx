'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Pill } from '@/components/ui/Pill';
import { Input, Select } from '@/components/ui/Input';
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { formatDateIST } from '@/lib/format';

interface OverrideRow {
  id: string;
  employee_name: string;
  mobile_number: string;
  exam_name: string;
  override_type: 'cooldown' | 'clearance';
  reason: string;
  granted_at: string;
  expires_at: string;
  consumed_at: string | null;
  revoked_at: string | null;
}

export default function OverridesPage() {
  const { toast } = useToast();
  const [overrides, setOverrides] = useState<OverrideRow[]>([]);
  const [exams, setExams] = useState<{ id: string; name: string }[]>([]);
  const [employees, setEmployees] = useState<{ id: string; full_name: string; mobile_number: string }[]>([]);
  const [empSearch, setEmpSearch] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [grantOpen, setGrantOpen] = useState(false);
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [selectedExamId, setSelectedExamId] = useState('');
  const [overrideType, setOverrideType] = useState<'cooldown' | 'clearance'>('cooldown');
  const [expiresDays, setExpiresDays] = useState(7);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const [revokeTarget, setRevokeTarget] = useState<OverrideRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ovRes, exRes] = await Promise.all([fetch('/api/admin/overrides'), fetch('/api/admin/exams')]);
      const [ovData, exData] = await Promise.all([ovRes.json(), exRes.json()]);
      if (!ovRes.ok) throw new Error(ovData.error || 'Could not load overrides.');
      setOverrides(ovData.overrides || []);
      setExams(exData.exams || []);
    } catch (e: any) {
      setError(e.message || 'Could not load overrides.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!grantOpen) return;
    const t = setTimeout(async () => {
      const qs = new URLSearchParams({ status: 'active', pageSize: '20' });
      if (empSearch.trim()) qs.set('search', empSearch.trim());
      const res = await fetch(`/api/admin/employees?${qs.toString()}`);
      const d = await res.json();
      if (res.ok) setEmployees(d.employees || []);
    }, 250);
    return () => clearTimeout(t);
  }, [grantOpen, empSearch]);

  function getStatus(o: OverrideRow): { pill: 'active' | 'completed' | 'cancelled' | 'cooldown'; label: string } {
    if (o.revoked_at) return { pill: 'cancelled', label: 'Revoked' };
    if (o.consumed_at) return { pill: 'completed', label: 'Used' };
    if (new Date(o.expires_at).getTime() <= Date.now()) return { pill: 'cooldown', label: 'Expired' };
    return { pill: 'active', label: 'Active' };
  }

  async function grantOverride(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedEmpId) return toast('Select an employee.', 'error');
    if (!selectedExamId) return toast('Select an exam.', 'error');
    if (reason.trim().length < 10) return toast('Enter a reason of at least 10 characters.', 'error');
    setSaving(true);
    try {
      const res = await fetch('/api/admin/overrides', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeId: selectedEmpId,
          examId: selectedExamId,
          overrideType,
          expiresDays: Number(expiresDays),
          reason: reason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not grant override.');
      setGrantOpen(false);
      setReason('');
      toast('Override granted.', 'success');
      await load();
    } catch (e: any) {
      toast(e.message || 'Could not grant override.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function revokeOverride() {
    if (!revokeTarget) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/overrides', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ overrideId: revokeTarget.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not revoke override.');
      setRevokeTarget(null);
      toast('Override revoked.', 'info');
      await load();
    } catch (e: any) {
      toast(e.message || 'Could not revoke override.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-page text-slate-900">Eligibility overrides</h1>
          <p className="mt-1 text-body-desktop text-slate-500">
            Grant one-time retake exceptions for cooldown or clearance blocks. Every grant and revocation is audited.
          </p>
        </div>
        <Button onClick={() => setGrantOpen(true)}>Grant override</Button>
      </div>

      {loading ? (
        <Card className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
        </Card>
      ) : error ? (
        <ErrorState title="Could not load overrides" description={error} onRetry={load} />
      ) : overrides.length === 0 ? (
        <EmptyState
          title="No overrides granted"
          description="Grant a one-time override when an employee needs to retake an exam early."
          action={<Button onClick={() => setGrantOpen(true)}>Grant override</Button>}
        />
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-body-desktop">
              <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-caption font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Exam</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Granted</th>
                  <th className="px-4 py-3">Expires</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overrides.map((o, idx) => {
                  const st = getStatus(o);
                  return (
                    <tr key={o.id} className={idx % 2 === 1 ? 'bg-slate-50/50 hover:bg-slate-50' : 'hover:bg-slate-50'}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{o.employee_name}</div>
                        <div className="font-mono text-caption text-slate-500">{o.mobile_number}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{o.exam_name}</td>
                      <td className="px-4 py-3 capitalize text-slate-700">{o.override_type}</td>
                      <td className="max-w-xs truncate px-4 py-3 text-slate-600">{o.reason}</td>
                      <td className="px-4 py-3 text-caption tabular-nums text-slate-500">{formatDateIST(o.granted_at)}</td>
                      <td className="px-4 py-3 text-caption tabular-nums text-slate-500">{formatDateIST(o.expires_at)}</td>
                      <td className="px-4 py-3"><Pill status={st.pill} label={st.label} /></td>
                      <td className="px-4 py-3 text-right">
                        {st.label === 'Active' && (
                          <Button variant="ghost" size="sm" onClick={() => setRevokeTarget(o)}>Revoke</Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Dialog
        open={grantOpen}
        onClose={() => setGrantOpen(false)}
        title="Grant override"
        footer={
          <>
            <Button variant="secondary" onClick={() => setGrantOpen(false)}>Cancel</Button>
            <Button onClick={grantOverride} loading={saving}>Grant override</Button>
          </>
        }
      >
        <form onSubmit={grantOverride} className="space-y-4">
          <Input
            label="Search employee"
            placeholder="Type name or mobile"
            value={empSearch}
            onChange={(e) => setEmpSearch(e.target.value)}
          />
          <Select label="Employee" value={selectedEmpId} onChange={(e) => setSelectedEmpId(e.target.value)} required>
            <option value="">Select employee</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.full_name} ({e.mobile_number})
              </option>
            ))}
          </Select>
          <Select label="Exam" value={selectedExamId} onChange={(e) => setSelectedExamId(e.target.value)} required>
            <option value="">Select exam</option>
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>{ex.name}</option>
            ))}
          </Select>
          <div className="space-y-1.5">
            <span className="block text-body-desktop font-medium text-slate-700">Override type</span>
            <div className="flex gap-4">
              {(['cooldown', 'clearance'] as const).map((t) => (
                <label key={t} className="flex items-center gap-2 text-body-desktop text-slate-700">
                  <input
                    type="radio"
                    name="overrideType"
                    checked={overrideType === t}
                    onChange={() => setOverrideType(t)}
                  />
                  <span className="capitalize">{t}</span>
                </label>
              ))}
            </div>
          </div>
          <Input
            label="Expires in (days)"
            type="number"
            min={1}
            max={30}
            value={expiresDays}
            onChange={(e) => setExpiresDays(Number(e.target.value))}
          />
          <Input
            label="Reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Minimum 10 characters"
            required
          />
          <p className="rounded-xl bg-amber-50 px-3 py-2.5 text-caption text-amber-900 ring-1 ring-amber-200">
            This lets the employee retake the exam once. It doesn&apos;t bypass deactivation or lockout.
          </p>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        onConfirm={revokeOverride}
        title="Revoke override"
        description={`Revoke the ${revokeTarget?.override_type} override for ${revokeTarget?.employee_name}?`}
        confirmLabel="Revoke"
        danger
        loading={saving}
      />
    </div>
  );
}
