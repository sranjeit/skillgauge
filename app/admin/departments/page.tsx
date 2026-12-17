'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Pill } from '@/components/ui/Pill';
import { Input } from '@/components/ui/Input';
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';

interface Department {
  id: string;
  name: string;
  description: string | null;
  is_active: boolean;
  employee_count: number;
}

export default function DepartmentsPage() {
  const { toast } = useToast();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Department | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deactivateTarget, setDeactivateTarget] = useState<Department | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/departments');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load departments.');
      setDepartments(data.departments || []);
    } catch (e: any) {
      setError(e.message || 'Could not load departments.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function openAdd() {
    setEditing(null);
    setName('');
    setDescription('');
    setIsActive(true);
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(d: Department) {
    setEditing(d);
    setName(d.name);
    setDescription(d.description || '');
    setIsActive(d.is_active);
    setFormError(null);
    setModalOpen(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Enter a department name.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const method = editing ? 'PATCH' : 'POST';
      const body = editing
        ? { id: editing.id, name: name.trim(), description: description.trim() || null, is_active: isActive }
        : { name: name.trim(), description: description.trim() || null, is_active: isActive };
      const res = await fetch('/api/admin/departments', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save department.');
      setModalOpen(false);
      toast(editing ? 'Department updated.' : 'Department added.', 'success');
      await load();
    } catch (e: any) {
      const msg = e.message || 'Could not save department.';
      setFormError(msg.toLowerCase().includes('already exists') ? 'This department already exists.' : msg);
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(dept: Department, nextActive: boolean) {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/departments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: dept.id, is_active: nextActive }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update status.');
      setDeactivateTarget(null);
      toast(nextActive ? `${dept.name} activated.` : `${dept.name} deactivated.`, 'success');
      await load();
    } catch (e: any) {
      toast(e.message || 'Could not update department.', 'error');
    } finally {
      setSaving(false);
    }
  }

  const filtered = departments.filter(
    (d) =>
      d.name.toLowerCase().includes(search.trim().toLowerCase()) ||
      (d.description || '').toLowerCase().includes(search.trim().toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-page text-slate-900">Departments</h1>
          <p className="mt-1 text-body-desktop text-slate-500">
            Organise employees by department. Deactivating a department keeps existing employees intact.
          </p>
        </div>
        <Button onClick={openAdd}>Add department</Button>
      </div>

      <Card padding="sm">
        <div className="max-w-sm">
          <Input
            label="Search departments"
            placeholder="Filter by name or description"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </Card>

      {loading ? (
        <Card className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </Card>
      ) : error ? (
        <ErrorState title="Could not load departments" description={error} onRetry={load} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={departments.length === 0 ? 'No departments yet' : 'No matching departments'}
          description={
            departments.length === 0
              ? 'Add your first department so employees can pick it during registration.'
              : 'Try a different search term.'
          }
          action={departments.length === 0 ? <Button onClick={openAdd}>Add department</Button> : undefined}
        />
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-body-desktop">
              <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-caption font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Employees</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((dept, idx) => (
                  <tr key={dept.id} className={idx % 2 === 1 ? 'bg-slate-50/50 hover:bg-slate-50' : 'hover:bg-slate-50'}>
                    <td className="px-4 py-3 font-medium text-slate-900">{dept.name}</td>
                    <td className="px-4 py-3 text-slate-600">{dept.description || '—'}</td>
                    <td className="px-4 py-3">
                      <Pill status={dept.is_active ? 'active' : 'inactive'} />
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700">{dept.employee_count}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <Button variant="ghost" size="sm" onClick={() => openEdit(dept)}>
                          Edit
                        </Button>
                        {dept.is_active ? (
                          <Button variant="ghost" size="sm" onClick={() => setDeactivateTarget(dept)}>
                            Deactivate
                          </Button>
                        ) : (
                          <Button variant="secondary" size="sm" onClick={() => toggleStatus(dept, true)}>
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
        </Card>
      )}

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit department' : 'Add department'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={save} loading={saving}>
              {editing ? 'Save changes' : 'Add department'}
            </Button>
          </>
        }
      >
        <form onSubmit={save} className="space-y-4">
          {formError && (
            <div role="alert" className="rounded-xl bg-red-50 px-3 py-2.5 text-body-desktop text-red-700 ring-1 ring-red-200">
              {formError}
            </div>
          )}
          <Input
            label="Department name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Electrical Maintenance"
            required
          />
          <Input
            label="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional short description"
          />
          <label className="flex items-center gap-2.5 text-body-desktop text-slate-700">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-navy focus:ring-sky"
            />
            Active department
          </label>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        onConfirm={() => deactivateTarget && toggleStatus(deactivateTarget, false)}
        title={`Deactivate ${deactivateTarget?.name || 'department'}`}
        description="Existing employees stay in place, but new employees will not see this department during registration."
        confirmLabel="Deactivate"
        danger
        loading={saving}
      />
    </div>
  );
}
