'use client';

import { Suspense, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { EmployeeShell } from '@/components/shell/EmployeeShell';
import { GaugeIcon } from '@/components/ui/Logo';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { PasscodeInput } from '@/components/ui/PasscodeInput';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';

function ChangePasscodeForm() {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();

  const [mobile, setMobile] = useState(params.get('mobile') || '');
  const [tempCode, setTempCode] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [newPinErr, setNewPinErr] = useState<string | null>(null);
  const [confirmErr, setConfirmErr] = useState<string | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setNewPinErr(null);
    setConfirmErr(null);
    setFormErr(null);

    if (!/^[6-9][0-9]{9}$/.test(mobile.replace(/\D/g, ''))) {
      setFormErr('Enter your 10-digit mobile number.');
      return;
    }
    if (tempCode.length !== 4) {
      setFormErr('Enter the 4-digit temporary code from your admin.');
      return;
    }
    if (newPin.length !== 4) {
      setNewPinErr('Choose a 4-digit passcode.');
      setFormErr('Choose a 4-digit passcode.');
      return;
    }
    if (newPin === tempCode) {
      const msg = 'New passcode must differ from the temporary code.';
      setNewPinErr(msg);
      setFormErr(msg);
      return;
    }
    if (confirmPin !== newPin) {
      const msg = "Passcodes don't match.";
      setConfirmErr(msg);
      setFormErr(msg);
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/employee/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mobile,
          passcode: tempCode,
          newPasscode: newPin,
          confirmNewPasscode: confirmPin,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormErr(data.error || "Couldn't save your new passcode. Try again.");
        return;
      }
      toast.push('success', 'Passcode updated');
      router.replace('/employee/dashboard');
    } catch {
      setFormErr("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {formErr && (
        <div role="alert" className="rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-800 ring-1 ring-red-200">
          {formErr}
        </div>
      )}
      <Input
        id="change-mobile"
        label="Mobile number"
        inputMode="numeric"
        maxLength={10}
        value={mobile}
        onChange={(e) => setMobile(e.target.value)}
        placeholder="10-digit mobile number"
      />
      <PasscodeInput
        id="temp-code"
        label="Temporary code"
        value={tempCode}
        onChange={setTempCode}
        helperText="4-digit code given by your admin"
      />
      <PasscodeInput
        id="new-pin"
        label="New passcode"
        value={newPin}
        onChange={(v) => {
          setNewPin(v);
          if (v.length === 4 && v === tempCode) setNewPinErr('New passcode must differ from the temporary code.');
          else setNewPinErr(null);
        }}
        error={newPinErr}
      />
      <PasscodeInput
        id="confirm-pin"
        label="Confirm new passcode"
        value={confirmPin}
        onChange={(v) => {
          setConfirmPin(v);
          if (v.length === 4 && v !== newPin) setConfirmErr("Passcodes don't match.");
          else setConfirmErr(null);
        }}
        error={confirmErr}
      />
      <Button type="submit" fullWidth size="lg" disabled={busy}>
        {busy ? 'Saving...' : 'Save passcode'}
      </Button>
    </form>
  );
}

export default function ChangePasscodePage() {
  return (
    <EmployeeShell>
      <div className="my-auto space-y-6">
        <div className="flex flex-col items-center text-center">
          <GaugeIcon size={48} variant="navy" />
          <h1 className="mt-3 text-2xl font-semibold text-slate-900">Set a new passcode</h1>
          <p className="mt-1 text-sm text-slate-500">
            Your admin gave you a temporary code. Choose a new 4-digit passcode.
          </p>
        </div>
        <Card className="p-6">
          <Suspense fallback={<div className="space-y-4"><Skeleton className="h-11" /><Skeleton className="h-14" /><Skeleton className="h-14" /></div>}>
            <ChangePasscodeForm />
          </Suspense>
        </Card>
      </div>
    </EmployeeShell>
  );
}
