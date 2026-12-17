'use client';

import { useState, type FormEvent, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createSupabaseBrowserClient } from '@/lib/supabase/browser';
import { Logo } from '@/components/ui/Logo';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/States';

function AdminLoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailErr, setEmailErr] = useState<string | null>(null);
  const [passErr, setPassErr] = useState<string | null>(null);
  const [formErr, setFormErr] = useState<string | null>(
    params.get('error') === 'not_authorised'
      ? "This account doesn't have admin access. Ask a Super Admin to add you."
      : null,
  );
  const [busy, setBusy] = useState(false);

  function validateEmail(v: string) {
    if (!v.trim()) return 'Enter your work email.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())) return 'Enter a valid email address.';
    return null;
  }

  function validatePassword(v: string) {
    if (!v) return 'Enter your password.';
    return null;
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const eErr = validateEmail(email);
    const pErr = validatePassword(password);
    setEmailErr(eErr);
    setPassErr(pErr);
    if (eErr || pErr) {
      setFormErr(eErr || pErr);
      return;
    }

    setBusy(true);
    setFormErr(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        setFormErr("That email and password don't match.");
        return;
      }
      router.replace('/admin');
      router.refresh();
    } catch {
      setFormErr("Couldn't reach the sign-in service. Check your connection and try again.");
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
        id="admin-email"
        label="Email"
        type="email"
        autoComplete="username"
        value={email}
        onChange={(e) => { setEmail(e.target.value); if (emailErr) setEmailErr(validateEmail(e.target.value)); }}
        onBlur={() => setEmailErr(validateEmail(email))}
        error={emailErr}
        placeholder="name@company.com"
      />
      <Input
        id="admin-password"
        label="Password"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => { setPassword(e.target.value); if (passErr) setPassErr(validatePassword(e.target.value)); }}
        onBlur={() => setPassErr(validatePassword(password))}
        error={passErr}
      />
      <Button type="submit" fullWidth size="lg" disabled={busy}>
        {busy ? 'Signing in...' : 'Sign in'}
      </Button>
    </form>
  );
}

export default function AdminLoginPage() {
  return (
    <main className="grid min-h-screen bg-slate-50 md:grid-cols-2">
      <section className="hidden flex-col justify-between bg-navy p-12 text-white md:flex">
        <Logo variant="white" size={36} />
        <div className="max-w-md space-y-3">
          <h1 className="text-3xl font-semibold leading-tight">
            Live training assessments, run in the room.
          </h1>
          <p className="text-sm text-slate-300">
            Manage question banks, approve participants in person, and project live standings without exposing lower scores.
          </p>
        </div>
        <p className="text-xs text-slate-400">SkillGauge Admin Portal</p>
      </section>

      <section className="flex flex-col items-center justify-center p-6 md:p-12">
        <div className="mb-8 md:hidden">
          <Logo variant="navy" size={32} />
        </div>
        <Card className="w-full max-w-md p-8">
          <h2 className="text-2xl font-semibold text-slate-900">Sign in</h2>
          <p className="mt-1 mb-6 text-sm text-slate-500">Use your admin account to continue.</p>
          <Suspense fallback={<div className="space-y-4"><Skeleton className="h-11" /><Skeleton className="h-11" /><Skeleton className="h-12" /></div>}>
            <AdminLoginForm />
          </Suspense>
        </Card>
      </section>
    </main>
  );
}
