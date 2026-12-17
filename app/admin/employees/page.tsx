'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';

interface Employee {
  id: string;
  full_name: string;
  mobile_number: string;
  masked_mobile: string;
  department_id: string;
  department_name: string;
  is_active: boolean;
  registered_at: string;
}

interface DepartmentOption {
  id: string;
  name: string;
  is_active: boolean;
}

export default function EmployeesPage() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & Pagination
  const [search, setSearch] = useState('');
  const [selectedDept, setSelectedDept] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  // Modal states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [fullName, setFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [tempCodeModal, setTempCodeModal] = useState<{ name: string; code: string; expiresAt: string } | null>(null);

  // Search debounce ref
  const debounceRef = useRef<NodeJS.Timeout | null>(null);

  async function loadDepartments() {
    try {
      const res = await fetch('/api/admin/departments');
      if (res.ok) {
        const data = await res.json();
        setDepartments(data.departments || []);
      }
    } catch {}
  }

  async function loadEmployees() {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        search,
        department_id: selectedDept,
        status: selectedStatus,
        page: String(page),
        pageSize: '20',
      });
      const res = await fetch(`/api/admin/employees?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to load employees');
      const data = await res.json();
      setEmployees(data.employees || []);
      setTotalPages(data.totalPages || 1);
      setTotalCount(data.total || 0);
      setIsSuperAdmin(data.isSuperAdmin || false);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDepartments();
  }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      loadEmployees();
    }, 250);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [search, selectedDept, selectedStatus, page]);

  function openCreateModal() {
    setEditingEmp(null);
    setFullName('');
    setMobileNumber('');
    const firstActive = departments.find((d) => d.is_active);
    setDepartmentId(firstActive ? firstActive.id : '');
    setIsActive(true);
    setFormError(null);
    setIsModalOpen(true);
  }

  function openEditModal(emp: Employee) {
    setEditingEmp(emp);
    setFullName(emp.full_name);
    setMobileNumber(emp.mobile_number);
    setDepartmentId(emp.department_id);
    setIsActive(emp.is_active);
    setFormError(null);
    setIsModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFormSubmitting(true);
    setFormError(null);

    try {
      if (editingEmp) {
        const res = await fetch('/api/admin/employees', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: editingEmp.id,
            full_name: fullName,
            ...(mobileNumber !== editingEmp.mobile_number ? { mobile_number: mobileNumber } : {}),
            department_id: departmentId,
            is_active: isActive,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to update employee');
      } else {
        const res = await fetch('/api/admin/employees', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            full_name: fullName,
            mobile_number: mobileNumber,
            department_id: departmentId,
            is_active: isActive,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to add employee');
      }

      setIsModalOpen(false);
      loadEmployees();
    } catch (err: any) {
      setFormError(err.message);
    } finally {
      setFormSubmitting(false);
    }
  }

  async function handleResetPasscode(emp: Employee) {
    if (!confirm(`Reset passcode for ${emp.full_name}? A one-time 4-digit code (valid 24h) will be shown once.`)) return;
    const res = await fetch(`/api/admin/employees/${emp.id}/reset-passcode`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) { alert(data.error || 'Reset failed'); return; }
    setTempCodeModal({ name: emp.full_name, code: data.tempPasscode, expiresAt: data.expiresAt });
  }

  async function toggleStatus(emp: Employee) {
    const updatedStatus = !emp.is_active;
    const action = updatedStatus ? 'activate' : 'deactivate';
    if (!confirm(`Are you sure you want to ${action} ${emp.full_name}?`)) return;

    try {
      const res = await fetch('/api/admin/employees', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: emp.id, is_active: updatedStatus }),
      });
      if (!res.ok) {
        const data = await res.json();
        alert(data.error || 'Failed to update status');
        return;
      }
      loadEmployees();
    } catch (err: any) {
      alert(err.message);
    }
  }

  function handleExport() {
    const params = new URLSearchParams({
      search,
      department_id: selectedDept,
      status: selectedStatus,
    });
    window.location.href = `/api/admin/employees/export?${params.toString()}`;
  }

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-navy">Employees</h1>
          <p className="text-sm text-slate-500">
            Total {totalCount} registered employee records.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={handleExport}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          >
            Export to Excel
          </button>
          <Link
            href="/admin/employees/import"
            className="rounded-lg border border-navy px-4 py-2 text-sm font-medium text-navy hover:bg-navy/5"
          >
            Import Excel
          </Link>
          <button
            onClick={openCreateModal}
            className="rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white shadow hover:bg-navy-dark"
          >
            + Add Employee
          </button>
        </div>
      </div>

      {error && <div className="rounded-lg bg-red-50 p-4 text-sm text-red-600">{error}</div>}

      {/* Filters Bar */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <input
          type="text"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search by name or 10-digit mobile..."
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-navy focus:outline-none focus:ring-1 focus:ring-navy"
        />

        <select
          value={selectedDept}
          onChange={(e) => {
            setSelectedDept(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-navy focus:outline-none focus:ring-1 focus:ring-navy"
        >
          <option value="all">All Departments</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} {!d.is_active ? '(Inactive)' : ''}
            </option>
          ))}
        </select>

        <select
          value={selectedStatus}
          onChange={(e) => {
            setSelectedStatus(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-navy focus:outline-none focus:ring-1 focus:ring-navy"
        >
          <option value="all">All Status</option>
          <option value="active">Active Only</option>
          <option value="inactive">Inactive Only</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-lg bg-white shadow">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-6 py-3 font-medium">Full Name</th>
              <th className="px-6 py-3 font-medium">Mobile Number</th>
              <th className="px-6 py-3 font-medium">Department</th>
              <th className="px-6 py-3 font-medium">Status</th>
              <th className="px-6 py-3 font-medium">Registered Date</th>
              <th className="px-6 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                  Loading employees...
                </td>
              </tr>
            ) : employees.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                  No employees found matching the selected filters.
                </td>
              </tr>
            ) : (
              employees.map((emp) => (
                <tr key={emp.id} className="hover:bg-slate-50 transition">
                  <td className="px-6 py-4 font-medium text-slate-900">{emp.full_name}</td>
                  <td className="px-6 py-4 text-slate-600 font-mono">
                    {isSuperAdmin ? emp.mobile_number : emp.masked_mobile}
                  </td>
                  <td className="px-6 py-4 text-slate-600">{emp.department_name}</td>
                  <td className="px-6 py-4">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        emp.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {emp.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-slate-500">
                    {new Date(emp.registered_at).toLocaleString('en-IN', {
                      timeZone: 'Asia/Kolkata',
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </td>
                  <td className="px-6 py-4 text-right space-x-3">
                    <button
                      onClick={() => openEditModal(emp)}
                      className="font-medium text-navy hover:underline"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => handleResetPasscode(emp)}
                      className="font-medium text-slate-600 hover:underline"
                    >
                      Reset PIN
                    </button>
                    <button
                      onClick={() => toggleStatus(emp)}
                      className={`font-medium hover:underline ${
                        emp.is_active ? 'text-amber-600' : 'text-emerald-600'
                      }`}
                    >
                      {emp.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-200 px-6 py-3 bg-slate-50 text-sm text-slate-600">
          <div>
            Page {page} of {totalPages}
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="rounded border border-slate-300 bg-white px-3 py-1 text-sm font-medium disabled:opacity-50"
            >
              Previous
            </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="rounded border border-slate-300 bg-white px-3 py-1 text-sm font-medium disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <h2 className="text-xl font-semibold text-navy">
              {editingEmp ? 'Edit Employee' : 'Add Employee'}
            </h2>
            <form onSubmit={handleSave} className="mt-4 space-y-4">
              {formError && <p className="text-sm text-red-600">{formError}</p>}
              <div>
                <label className="block text-sm font-medium text-slate-700">Full Name *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Ramesh Patel"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-navy focus:outline-none focus:ring-1 focus:ring-navy"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Mobile Number (10 digits starting 6–9) *</label>
                <input
                  type="tel"
                  required
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  placeholder="e.g. 9876543210"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-navy focus:outline-none focus:ring-1 focus:ring-navy"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Department *</label>
                <select
                  required
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-navy focus:outline-none focus:ring-1 focus:ring-navy"
                >
                  <option value="" disabled>Select Department</option>
                  {departments
                    .filter((d) => d.is_active || d.id === editingEmp?.department_id)
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} {!d.is_active ? '(Inactive)' : ''}
                      </option>
                    ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="empActive"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-navy focus:ring-navy"
                />
                <label htmlFor="empActive" className="text-sm font-medium text-slate-700">
                  Active Employee
                </label>
              </div>
              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  className="rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-dark disabled:opacity-60"
                >
                  {formSubmitting ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {tempCodeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm space-y-4 rounded-xl bg-white p-6 text-center shadow-xl">
            <h2 className="text-lg font-semibold text-navy">Temporary Passcode</h2>
            <p className="text-sm text-slate-600">Share this code privately with <strong>{tempCodeModal.name}</strong>. It is shown <strong>once</strong>, expires in 24 hours, and must be changed on next login.</p>
            <div className="rounded-lg bg-slate-100 py-4 font-mono text-4xl font-bold tracking-[0.3em] text-navy">{tempCodeModal.code}</div>
            <button onClick={() => setTempCodeModal(null)} className="w-full rounded-lg bg-navy py-2.5 text-sm font-medium text-white">Done</button>
          </div>
        </div>
      )}
    </div>
  );
}
