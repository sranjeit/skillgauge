'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Copy, Check } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Pill } from '@/components/ui/Pill';
import { Input, Select } from '@/components/ui/Input';
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { formatDateIST } from '@/lib/format';

interface Department {
  id: string;
  name: string;
  is_active: boolean;
}

interface Employee {
  id: string;
  full_name: string;
  mobile_number: string;
  masked_mobile: string;
  department_id: string;
  department_name: string;
  is_active: boolean;
  has_passcode?: boolean;
  registered_at: string;
}

export default function EmployeesPage() {
  const { toast } = useToast();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState('all');
  const [status, setStatus] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [deptId, setDeptId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Reset passcode flow
  const [resetConfirm, setResetConfirm] = useState<Employee | null>(null);
  const [tempCodeResult, setTempCodeResult] = useState<{ name: string; code: string } | null>(null);
  const [copied, setCopied] = useState(false);

  // Deactivate confirm
  const [deactivateTarget, setDeactivateTarget] = useState<Employee | null>(null);

  const loadDepartments = useCallback(async () => {
    const res = await fetch('/api/admin/departments');
    const data = await res.json();
    if (res.ok) setDepartments(data.departments || []);
  }, []);

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: '20',
        department_id: departmentId,
        status,
      });
      if (search.trim()) qs.set('search', search.trim());
      const res = await fetch(`/api/admin/employees?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load employees.');
      setEmployees(data.employees || []);
      setTotal(data.total || 0);
      setTotalPages(Math.max(1, data.totalPages || 1));
      setIsSuperAdmin(Boolean(data.isSuperAdmin));
    } catch (e: any) {
      setError(e.message || 'Could not load employees.');
    } finally {
      setLoading(false);
    }
  }, [page, departmentId, status, search]);

  useEffect(() => {
    loadDepartments();
  }, [loadDepartments]);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  function openAdd() {
    setEditing(null);
    setFullName('');
    setMobile('');
    setDeptId(departments.find((d) => d.is_active)?.id || '');
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(emp: Employee) {
    setEditing(emp);
    setFullName(emp.full_name);
    setMobile(isSuperAdmin ? emp.mobile_number : '');
    setDeptId(emp.department_id);
    setFormError(null);
    setModalOpen(true);
  }

  async function saveEmployee(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!fullName.trim()) return setFormError('Enter the employee name.');
    if (!deptId) return setFormError('Select a department.');
    if (!editing && !/^[6-9][0-9]{9}$/.test(mobile.trim())) {
      return setFormError('Enter a valid 10-digit Indian mobile number.');
    }
    setSaving(true);
    try {
      const method = editing ? 'PATCH' : 'POST';
      const body: any = editing
        ? { id: editing.id, full_name: fullName.trim(), department_id: deptId }
        : { full_name: fullName.trim(), mobile_number: mobile.trim(), department_id: deptId };
      if (editing && isSuperAdmin && mobile.trim()) body.mobile_number = mobile.trim();

      const res = await fetch('/api/admin/employees', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save employee.');
      setModalOpen(false);
      toast(editing ? 'Employee updated.' : 'Employee added.', 'success');
      await loadEmployees();
    } catch (e: any) {
      setFormError(e.message || 'Could not save employee.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(emp: Employee, nextActive: boolean) {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/employees', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: emp.id, is_active: nextActive }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update status.');
      setDeactivateTarget(null);
      toast(nextActive ? `${emp.full_name} activated.` : `${emp.full_name} deactivated.`, 'success');
      await loadEmployees();
    } catch (e: any) {
      toast(e.message || 'Could not update employee.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function issueTempCode() {
    if (!resetConfirm) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/employees/${resetConfirm.id}/reset-passcode`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not issue temporary code.');
      const targetName = resetConfirm.full_name;
      const code = data.tempPasscode || data.tempCode;
      if (!code) throw new Error('Temporary code was not returned.');
      setResetConfirm(null);
      setTempCodeResult({ name: targetName, code });
      setCopied(false);
      toast('Temporary code issued.', 'success');
    } catch (e: any) {
      toast(e.message || 'Could not reset passcode.', 'error');
    } finally {
      setSaving(false);
    }
  }

  function handleExport() {
    const qs = new URLSearchParams({ department_id: departmentId, status });
    if (search.trim()) qs.set('search', search.trim());
    window.location.href = `/api/admin/employees/export?${qs.toString()}`;
  }

  async function copyCode() {
    if (!tempCodeResult) return;
    await navigator.clipboard.writeText(tempCodeResult.code);
    setCopied(true);
    toast('Temporary code copied.', 'info');
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-page text-slate-900">Employees</h1>
          <p className="mt-1 text-body-desktop text-slate-500">
            Register and manage everyone who can join an exam.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={handleExport}>Export</Button>
          <Link href="/admin/employees/import">
            <Button variant="secondary">Import from Excel</Button>
          </Link>
          <Button onClick={openAdd}>Add employee</Button>
        </div>
      </div>

      <Card padding="sm">
        <div className="grid gap-3 md:grid-cols-3">
          <Input
            label="Search"
            placeholder="Name or mobile number"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <Select
            label="Department"
            value={departmentId}
            onChange={(e) => {
              setDepartmentId(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
          <Select
            label="Status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </Select>
        </div>
      </Card>

      {loading ? (
        <Card className="space-y-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </Card>
      ) : error ? (
        <ErrorState title="Could not load employees" description={error} onRetry={loadEmployees} />
      ) : employees.length === 0 ? (
        <EmptyState
          title="No employees yet"
          description="Import a list or add someone to get started."
          action={<Button onClick={openAdd}>Add employee</Button>}
        />
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-body-desktop">
              <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-caption font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Mobile</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Passcode</th>
                  <th className="px-4 py-3">Registered</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employees.map((emp, idx) => (
                  <tr key={emp.id} className={idx % 2 === 1 ? 'bg-slate-50/50 hover:bg-slate-50' : 'hover:bg-slate-50'}>
                    <td className="px-4 py-3 font-medium text-slate-900">{emp.full_name}</td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-700">{emp.mobile_number}</td>
                    <td className="px-4 py-3 text-slate-600">{emp.department_name}</td>
                    <td className="px-4 py-3">
                      <Pill status={emp.is_active ? 'active' : 'inactive'} />
                    </td>
                    <td className="px-4 py-3 text-caption text-slate-600">
                      {emp.has_passcode ? 'Set' : 'Not set'}
                    </td>
                    <td className="px-4 py-3 text-caption tabular-nums text-slate-500">
                      {formatDateIST(emp.registered_at)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <Button variant="ghost" size="sm" onClick={() => openEdit(emp)}>
                          Edit
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setResetConfirm(emp)}>
                          Reset passcode
                        </Button>
                        {emp.is_active ? (
                          <Button variant="ghost" size="sm" onClick={() => setDeactivateTarget(emp)}>
                            Deactivate
                          </Button>
                        ) : (
                          <Button variant="secondary" size="sm" onClick={() => toggleStatus(emp, true)}>
                            Activate
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-caption text-slate-500">
            <span className="tabular-nums">
              Showing page {page} of {totalPages} ({total} total)
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </Card>
      )}

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit employee' : 'Add employee'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={saveEmployee} loading={saving}>
              {editing ? 'Save changes' : 'Add employee'}
            </Button>
          </>
        }
      >
        <form onSubmit={saveEmployee} className="space-y-4">
          {formError && (
            <div role="alert" className="rounded-xl bg-red-50 px-3 py-2.5 text-body-desktop text-red-700 ring-1 ring-red-200">
              {formError}
            </div>
          )}
          <Input label="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
          {(!editing || isSuperAdmin) && (
            <Input
              label="Mobile number"
              inputMode="numeric"
              maxLength={10}
              value={mobile}
              onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
              helper={editing ? 'Leave as-is unless changing mobile number.' : '10-digit Indian mobile number. No passcode is set until first QR scan.'}
              required={!editing}
            />
          )}
          <Select label="Department" value={deptId} onChange={(e) => setDeptId(e.target.value)} required>
            <option value="">Select department</option>
            {departments
              .filter((d) => d.is_active || d.id === deptId)
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
          </Select>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(resetConfirm)}
        onClose={() => setResetConfirm(null)}
        onConfirm={issueTempCode}
        title={`Reset passcode for ${resetConfirm?.full_name || 'employee'}?`}
        description="This generates a one-time 4-digit temporary code valid for 24 hours. The employee will be asked to choose a new passcode at next sign-in."
        confirmLabel="Issue temporary code"
        loading={saving}
      />

      <Dialog
        open={Boolean(tempCodeResult)}
        onClose={() => setTempCodeResult(null)}
        title={`Temporary code for ${tempCodeResult?.name || ''}`}
        footer={<Button onClick={() => setTempCodeResult(null)}>Done</Button>}
      >
        <div className="space-y-4 text-center">
          <div className="flex items-center justify-center gap-3 rounded-2xl bg-slate-50 px-6 py-5 ring-1 ring-slate-200">
            <span className="font-mono text-4xl font-bold tracking-[0.25em] tabular-nums text-navy">
              {tempCodeResult?.code}
            </span>
            <Button variant="secondary" size="sm" onClick={copyCode} aria-label="Copy temporary code">
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <p className="rounded-xl bg-amber-50 px-3 py-2.5 text-caption text-amber-900 ring-1 ring-amber-200">
            Share this now. It won&apos;t be shown again. It expires in 24 hours.
          </p>
        </div>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        onConfirm={() => deactivateTarget && toggleStatus(deactivateTarget, false)}
        title={`Deactivate ${deactivateTarget?.full_name || 'employee'}`}
        description="Deactivated employees cannot join new sessions or sign in. Past exam records stay intact."
        confirmLabel="Deactivate"
        danger
        loading={saving}
      />
    </div>
  );
}
