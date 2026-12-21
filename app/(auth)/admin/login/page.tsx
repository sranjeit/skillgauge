'use client';

import { useState, type FormEvent, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { createSupabaseBrowserClient } from '@/lib/supabase/browser';
import { GaugeIcon } from '@/components/ui/Logo';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/States';

function AdminLoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotHelp, setShowForgotHelp] = useState(false);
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
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        setFormErr("That email and password don't match.");
        return;
      }
      router.replace('/admin');
    } catch {
      setFormErr("Couldn't reach the sign-in service. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formErr && (
        <div
          role="alert"
          className="rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-800 ring-1 ring-red-200/80"
        >
          {formErr}
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor="admin-email" className="block text-sm font-medium text-slate-700">
          Work email
        </label>
        <input
          id="admin-email"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (emailErr) setEmailErr(validateEmail(e.target.value));
          }}
          onBlur={() => setEmailErr(validateEmail(email))}
          placeholder="name@company.com"
          aria-invalid={Boolean(emailErr)}
          aria-describedby={emailErr ? 'admin-email-error' : undefined}
          className={`h-11 w-full rounded-lg bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors duration-150 focus:outline-none ${
            emailErr
              ? 'border border-red-500 focus:ring-2 focus:ring-red-100'
              : 'border border-slate-200 hover:border-slate-300 focus:border-navy focus:ring-2 focus:ring-navy/10'
          }`}
        />
        {emailErr && (
          <p id="admin-email-error" role="alert" className="text-xs text-red-700">
            {emailErr}
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="admin-password" className="block text-sm font-medium text-slate-700">
            Password
          </label>
          <button
            type="button"
            onClick={() => setShowForgotHelp((prev) => !prev)}
            className="text-xs font-medium text-slate-500 transition-colors hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy rounded"
          >
            Forgot password?
          </button>
        </div>
        <div className="relative">
          <input
            id="admin-password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (passErr) setPassErr(validatePassword(e.target.value));
            }}
            onBlur={() => setPassErr(validatePassword(password))}
            placeholder="••••••••••••"
            aria-invalid={Boolean(passErr)}
            aria-describedby={passErr ? 'admin-password-error' : undefined}
            className={`h-11 w-full rounded-lg bg-white pl-3.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 transition-colors duration-150 focus:outline-none ${
              passErr
                ? 'border border-red-500 focus:ring-2 focus:ring-red-100'
                : 'border border-slate-200 hover:border-slate-300 focus:border-navy focus:ring-2 focus:ring-navy/10'
            }`}
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 transition-colors hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
        {passErr && (
          <p id="admin-password-error" role="alert" className="text-xs text-red-700">
            {passErr}
          </p>
        )}

        {showForgotHelp && (
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 ring-1 ring-slate-200/80">
            Contact a Super Admin to reset your password.
          </p>
        )}
      </div>

      <Button
        type="submit"
        fullWidth
        disabled={busy}
        className="mt-2 h-11 rounded-lg text-sm font-medium"
      >
        {busy ? 'Signing in...' : 'Sign in'}
      </Button>
    </form>
  );
}

export default function AdminLoginPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-[384px]">
        {/* Brand */}
        <div className="mb-8 flex items-center justify-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy shadow-sm">
            <GaugeIcon size={20} variant="white" />
          </div>
          <span className="text-lg font-semibold tracking-tight text-slate-900">
            Skill<span className="text-navy">Gauge</span>
          </span>
        </div>

        {/* Sign-in Card */}
        <div className="rounded-2xl bg-white p-7 shadow-sm ring-1 ring-slate-200/80 sm:p-8">
          <div className="mb-6">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              Admin sign in
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Sign in with your administrator credentials.
            </p>
          </div>

          <Suspense
            fallback={
              <div className="space-y-4">
                <Skeleton className="h-11" />
                <Skeleton className="h-11" />
                <Skeleton className="h-11" />
              </div>
            }
          >
            <AdminLoginForm />
          </Suspense>
        </div>

        {/* Employee Exam Link */}
        <div className="mt-6 flex items-center justify-center gap-1.5 text-sm text-slate-500">
          <span>Taking an exam?</span>
          <Link
            href="/employee/login"
            className="inline-flex items-center gap-1 font-medium text-navy transition-colors hover:text-navy-light"
          >
            Employee portal
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {/* Subtle credit */}
        <p className="mt-8 text-center text-xs text-slate-400">
          Power Plant · C&amp;I Team
        </p>
      </div>
    </main>
  );
}
