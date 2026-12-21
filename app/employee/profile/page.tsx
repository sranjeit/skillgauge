'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Building2,
  Calendar,
  ChevronRight,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { EmployeeShell } from '@/components/shell/EmployeeShell';
import { Card } from '@/components/ui/Card';
import { Pill } from '@/components/ui/Pill';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { PasscodeInput } from '@/components/ui/PasscodeInput';
import { Dialog } from '@/components/ui/Dialog';
import { ErrorState, Skeleton } from '@/components/ui/States';
import { InstallPwaBanner } from '@/components/ui/InstallPwaBanner';
import { useToast } from '@/components/ui/Toast';
import { formatDateIST } from '@/lib/format';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'SG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function EmployeeProfilePage() {
  const router = useRouter();
  const { toast } = useToast();

  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  // Change PIN modal (logged-in user uses Current PIN — NO temporary code required)
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');
  const [pinErr, setPinErr] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);

  // Change Mobile modal
  const [mobileModalOpen, setMobileModalOpen] = useState(false);
  const [newMobile, setNewMobile] = useState('');
  const [mobileErr, setMobileErr] = useState<string | null>(null);
  const [mobileBusy, setMobileBusy] = useState(false);

  // Forgot PIN request
  const [resetBusy, setResetBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch('/api/employee/profile');
      if (res.status === 401) {
        router.replace('/employee/login');
        return;
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Couldn't load your profile.");
      setData(json);
    } catch (e: any) {
      setError(e.message || "Couldn't load your profile.");
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleChangePin(e: React.FormEvent) {
    e.preventDefault();
    setPinErr(null);
    if (currentPin.length !== 4) return setPinErr('Enter your current 4-digit PIN.');
    if (newPin.length !== 4) return setPinErr('Choose a new 4-digit PIN.');
    if (newPin === currentPin) return setPinErr('New PIN must differ from your current PIN.');
    if (newPin !== confirmNewPin) return setPinErr("New PINs don't match.");

    setPinBusy(true);
    try {
      const res = await fetch('/api/employee/change-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPin, newPin, confirmNewPin }),
      });
      const json = await res.json();
      if (!res.ok) {
        setPinErr(json.error || 'Could not update your PIN.');
        return;
      }
      setPinModalOpen(false);
      setCurrentPin('');
      setNewPin('');
      setConfirmNewPin('');
      toast('Your 4-digit PIN has been updated.', 'success');
    } catch {
      setPinErr('Connection issue. Please try again.');
    } finally {
      setPinBusy(false);
    }
  }

  async function handleMobileChange(e: React.FormEvent) {
    e.preventDefault();
    setMobileErr(null);
    const clean = newMobile.replace(/\D/g, '');
    if (!/^[6-9][0-9]{9}$/.test(clean)) {
      return setMobileErr('Enter a valid 10-digit mobile number.');
    }
    setMobileBusy(true);
    try {
      const res = await fetch('/api/employee/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'mobile_change', newMobile: clean }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMobileErr(json.error || 'Could not submit request.');
        return;
      }
      setMobileModalOpen(false);
      setNewMobile('');
      toast('Mobile change request sent for Coordinator verification.', 'success');
      await load();
    } catch {
      setMobileErr('Connection issue. Please try again.');
    } finally {
      setMobileBusy(false);
    }
  }

  async function handlePinResetRequest() {
    setResetBusy(true);
    try {
      const res = await fetch('/api/employee/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'pin_reset' }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast(json.error || 'Could not submit PIN reset request.', 'error');
        return;
      }
      toast('PIN reset request sent to your Coordinator.', 'success');
      await load();
    } catch {
      toast('Connection issue. Please try again.', 'error');
    } finally {
      setResetBusy(false);
    }
  }

  async function logout() {
    await fetch('/api/employee/logout', { method: 'POST' });
    router.replace('/employee/login');
  }

  const emp = data?.employee;
  const requests: any[] = data?.requests || [];

  return (
    <EmployeeShell showBottomNav>
      {error ? (
        <ErrorState title="Couldn't load profile" description={error} onRetry={load} />
      ) : !emp ? (
        <div className="space-y-4">
          <Skeleton className="h-36 w-full rounded-2xl" />
          <Skeleton className="h-44 w-full rounded-2xl" />
          <Skeleton className="h-12 w-full rounded-xl" />
        </div>
      ) : (
        <div className="space-y-5">
          {/* Profile Hero Card */}
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-navy via-[#133560] to-[#1e4976] p-5 text-white shadow-lg">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-lg font-bold tracking-wide text-white ring-1 ring-white/25 backdrop-blur-sm">
                {getInitials(emp.full_name)}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <h1 className="truncate text-lg font-semibold text-white">{emp.full_name}</h1>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-white/15 px-2 py-0.5 font-mono text-xs font-semibold text-sky-100 ring-1 ring-white/20">
                    {emp.employee_code}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/20 px-2 py-0.5 text-[11px] font-medium text-emerald-100 ring-1 ring-emerald-300/30">
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    Active
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-white/15 pt-3.5 text-xs text-sky-100/90">
              <div className="flex items-center gap-2 truncate">
                <Building2 className="h-3.5 w-3.5 shrink-0 text-sky-200" aria-hidden="true" />
                <span className="truncate">{emp.department_name}</span>
              </div>
              <div className="flex items-center gap-2">
                <Smartphone className="h-3.5 w-3.5 shrink-0 text-sky-200" aria-hidden="true" />
                <span className="font-mono">{emp.mobile_masked}</span>
              </div>
              {emp.registered_at && (
                <div className="col-span-2 flex items-center gap-2 text-[11px] text-sky-200/80">
                  <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Registered {formatDateIST(emp.registered_at)}</span>
                </div>
              )}
            </div>
          </div>

          {/* Account & Security Section */}
          <section className="space-y-2.5">
            <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Account &amp; security
            </h2>
            <Card padding="none" className="divide-y divide-slate-100 overflow-hidden rounded-2xl">
              <button
                type="button"
                onClick={() => {
                  setCurrentPin('');
                  setNewPin('');
                  setConfirmNewPin('');
                  setPinErr(null);
                  setPinModalOpen(true);
                }}
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-50 active:bg-slate-100"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy/10 text-navy">
                    <Lock className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">Change 4-digit PIN</div>
                    <div className="text-xs text-slate-500">Update your PIN using your current PIN</div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setNewMobile('');
                  setMobileErr(null);
                  setMobileModalOpen(true);
                }}
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-50 active:bg-slate-100"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-800">
                    <Smartphone className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">Change mobile number</div>
                    <div className="text-xs text-slate-500">Keep your Employee ID &amp; exam history</div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              </button>

              <button
                type="button"
                disabled={resetBusy}
                onClick={handlePinResetRequest}
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-50 active:bg-slate-100 disabled:opacity-60"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                    <KeyRound className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">Forgot current PIN?</div>
                    <div className="text-xs text-slate-500">Request a one-time reset code from Coordinator</div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              </button>

              <InstallPwaBanner variant="row" />
            </Card>
          </section>

          {/* Recent Account Requests */}
          {requests.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Recent requests
              </h2>
              <Card padding="none" className="divide-y divide-slate-100 overflow-hidden rounded-2xl">
                {requests.slice(0, 5).map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                    <div>
                      <div className="font-semibold text-slate-800">
                        {r.request_type === 'mobile_change'
                          ? `Mobile change → ${r.requested_mobile_masked || ''}`
                          : r.request_type === 'cooldown_reset'
                            ? 'Cooldown reset request'
                            : 'PIN reset request'}
                      </div>
                      <div className="text-slate-500">{formatDateIST(r.created_at)}</div>
                    </div>
                    <Pill
                      status={
                        r.status === 'approved'
                          ? 'approved'
                          : r.status === 'rejected'
                            ? 'rejected'
                            : 'pending_approval'
                      }
                      label={r.status === 'pending' ? 'Pending' : r.status === 'approved' ? 'Approved' : 'Rejected'}
                    />
                  </div>
                ))}
              </Card>
            </section>
          )}

          {/* Clear Sign Out Button */}
          <Button
            type="button"
            variant="secondary"
            fullWidth
            size="lg"
            onClick={logout}
            className="border border-red-200 bg-white text-red-700 hover:bg-red-50"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </Button>
        </div>
      )}

      {/* Change PIN Dialog (Current PIN -> New PIN) */}
      <Dialog
        open={pinModalOpen}
        onClose={() => setPinModalOpen(false)}
        title="Change 4-digit PIN"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPinModalOpen(false)} disabled={pinBusy}>
              Cancel
            </Button>
            <Button onClick={handleChangePin} loading={pinBusy}>
              Save new PIN
            </Button>
          </>
        }
      >
        <form onSubmit={handleChangePin} className="space-y-4">
          {pinErr && (
            <div role="alert" className="rounded-xl bg-red-50 px-3 py-2.5 text-xs text-red-700 ring-1 ring-red-200">
              {pinErr}
            </div>
          )}
          <PasscodeInput id="cur-pin" label="Current 4-digit PIN" value={currentPin} onChange={setCurrentPin} />
          <PasscodeInput id="new-pin" label="New 4-digit PIN" value={newPin} onChange={setNewPin} />
          <PasscodeInput id="confirm-new-pin" label="Confirm new PIN" value={confirmNewPin} onChange={setConfirmNewPin} />
        </form>
      </Dialog>

      {/* Change Mobile Number Dialog */}
      <Dialog
        open={mobileModalOpen}
        onClose={() => setMobileModalOpen(false)}
        title="Change mobile number"
        footer={
          <>
            <Button variant="secondary" onClick={() => setMobileModalOpen(false)} disabled={mobileBusy}>
              Cancel
            </Button>
            <Button onClick={handleMobileChange} loading={mobileBusy}>
              Submit request
            </Button>
          </>
        }
      >
        <form onSubmit={handleMobileChange} className="space-y-3">
          <p className="text-xs text-slate-600">
            Your Employee ID ({emp?.employee_code || '—'}) and exam history stay unchanged. Your Coordinator will verify and approve the new number.
          </p>
          {mobileErr && (
            <div role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700 ring-1 ring-red-200">
              {mobileErr}
            </div>
          )}
          <Input
            label="New 10-digit mobile number"
            inputMode="numeric"
            maxLength={10}
            value={newMobile}
            onChange={(e) => setNewMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
            placeholder="10-digit mobile number"
          />
        </form>
      </Dialog>
    </EmployeeShell>
  );
}
