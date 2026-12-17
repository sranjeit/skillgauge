'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Pill } from '@/components/ui/Pill';
import { Input } from '@/components/ui/Input';
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { formatDateTimeIST } from '@/lib/format';

type FilterTab = 'waiting' | 'approved' | 'rejected';

interface Participant {
  id: string;
  employee_id: string;
  full_name: string;
  department_name: string;
  mobile_number: string;
  status: string;
  joined_at: string;
  rejection_reason?: string | null;
}

export default function SessionApprovalsPage() {
  const { id } = useParams<{ id: string }>();
  const { toast } = useToast();

  const [session, setSession] = useState<any>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [counts, setCounts] = useState({ waiting: 0, approved: 0, rejected: 0 });
  const [tab, setTab] = useState<FilterTab>('waiting');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Reject dialog
  const [rejectTarget, setRejectTarget] = useState<Participant | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Approve all confirm
  const [approveAllOpen, setApproveAllOpen] = useState(false);

  // Add latecomer dialog
  const [lateOpen, setLateOpen] = useState(false);
  const [empSearch, setEmpSearch] = useState('');
  const [empResults, setEmpResults] = useState<any[]>([]);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/sessions/${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load participants.');
      setSession(data.session);
      setParticipants(data.participants || []);
      setCounts(data.counts || { waiting: 0, approved: 0, rejected: 0 });
      setError(null);
    } catch (e: any) {
      setError(e.message || 'Could not load participants.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (!lateOpen) return;
    const t = setTimeout(async () => {
      const qs = new URLSearchParams({ status: 'active', pageSize: '15' });
      if (empSearch.trim()) qs.set('search', empSearch.trim());
      const res = await fetch(`/api/admin/employees?${qs.toString()}`);
      const d = await res.json();
      if (res.ok) setEmpResults(d.employees || []);
    }, 250);
    return () => clearTimeout(t);
  }, [lateOpen, empSearch]);

  async function postAction(payload: Record<string, any>, successMsg: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/sessions/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Action failed.');
      toast(successMsg, 'success');
      await load();
    } catch (e: any) {
      toast(e.message || 'Action failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function confirmReject() {
    if (!rejectTarget || rejectReason.trim().length < 3) {
      toast('Enter a reason for rejecting this participant.', 'error');
      return;
    }
    await postAction(
      { action: 'reject', participantId: rejectTarget.id, reason: rejectReason.trim() },
      `${rejectTarget.full_name} rejected.`
    );
    setRejectTarget(null);
    setRejectReason('');
  }

  const filtered = participants.filter((p) => p.status === tab);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-caption text-slate-500">
            <Link href={`/admin/sessions/${id}`} className="hover:underline">Ready screen</Link> / Approvals
          </div>
          <h1 className="text-page text-slate-900">Participant approvals</h1>
          {session && <p className="text-body-desktop text-slate-500">{session.exam_name}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setLateOpen(true)}>Add latecomer</Button>
          {counts.waiting > 0 && (
            <Button onClick={() => setApproveAllOpen(true)}>Approve all ({counts.waiting})</Button>
          )}
        </div>
      </div>

      <div className="flex gap-1 border-b border-slate-200">
        {(['waiting', 'approved', 'rejected'] as FilterTab[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-4 py-2.5 text-body-desktop font-medium capitalize transition-colors ${
              tab === t ? 'border-b-2 border-navy text-navy' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {t} ({counts[t]})
          </button>
        ))}
      </div>

      {loading && !session ? (
        <Card className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
        </Card>
      ) : error && !session ? (
        <ErrorState title="Could not load approvals" description={error} onRetry={load} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={`No ${tab} participants`}
          description={
            tab === 'waiting'
              ? 'Employees who scan the QR code will appear here in real time.'
              : `No participants are in the ${tab} list yet.`
          }
        />
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-body-desktop">
              <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-caption font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Mobile</th>
                  <th className="px-4 py-3">Joined</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p, idx) => (
                  <tr key={p.id} className={idx % 2 === 1 ? 'bg-slate-50/50 hover:bg-slate-50' : 'hover:bg-slate-50'}>
                    <td className="px-4 py-3 font-medium text-slate-900">{p.full_name}</td>
                    <td className="px-4 py-3 text-slate-600">{p.department_name}</td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-700">{p.mobile_number}</td>
                    <td className="px-4 py-3 text-caption tabular-nums text-slate-500">{formatDateTimeIST(p.joined_at)}</td>
                    <td className="px-4 py-3">
                      <Pill status={p.status as any} />
                      {p.rejection_reason && (
                        <p className="mt-1 text-caption text-red-700">{p.rejection_reason}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {session?.status === 'ready' && (
                        <div className="inline-flex gap-2">
                          {p.status === 'waiting' && (
                            <Button
                              size="sm"
                              disabled={busy}
                              onClick={() => postAction({ action: 'approve', participantId: p.id }, `${p.full_name} approved.`)}
                            >
                              Approve
                            </Button>
                          )}
                          {(p.status === 'waiting' || p.status === 'approved') && (
                            <Button
                              variant="danger"
                              size="sm"
                              disabled={busy}
                              onClick={() => {
                                setRejectTarget(p);
                                setRejectReason('');
                              }}
                            >
                              Reject
                            </Button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={approveAllOpen}
        onClose={() => setApproveAllOpen(false)}
        onConfirm={async () => {
          await postAction({ action: 'approve_all' }, `Approved ${counts.waiting} waiting participants.`);
          setApproveAllOpen(false);
        }}
        title={`Approve all ${counts.waiting} waiting participants?`}
        description="Confirm everyone waiting is physically present in the conference room."
        confirmLabel="Approve all"
        loading={busy}
      />

      <Dialog
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title={`Reject ${rejectTarget?.full_name || 'participant'}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRejectTarget(null)}>Cancel</Button>
            <Button variant="danger" onClick={confirmReject} loading={busy}>Reject</Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-body-desktop text-slate-600">
            Rejected participants cannot rejoin this session. Enter a reason for the audit log.
          </p>
          <Input
            label="Reason"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="e.g. Not present in the room"
            required
          />
        </div>
      </Dialog>

      <Dialog open={lateOpen} onClose={() => setLateOpen(false)} title="Add latecomer">
        <div className="space-y-4">
          <Input
            label="Search registered employee"
            placeholder="Name or mobile number"
            value={empSearch}
            onChange={(e) => setEmpSearch(e.target.value)}
          />
          <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl ring-1 ring-slate-200">
            {empResults.length === 0 ? (
              <p className="p-4 text-center text-caption text-slate-500">No matching active employees</p>
            ) : (
              empResults.map((emp) => (
                <div key={emp.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
                  <div>
                    <div className="text-body-desktop font-medium text-slate-900">{emp.full_name}</div>
                    <div className="text-caption text-slate-500">
                      {emp.department_name} · {emp.mobile_number}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={async () => {
                      await postAction({ action: 'add_latecomer', employeeId: emp.id }, `${emp.full_name} added.`);
                      setLateOpen(false);
                    }}
                  >
                    Add
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>
      </Dialog>
    </div>
  );
}
