'use client';

import { useEffect, useState, type FormEvent, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { createSupabaseBrowserClient } from '@/lib/supabase/browser';
import { CompanyLogo, GaugeIcon } from '@/components/ui/Logo';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/States';
import { DEFAULT_INITIATIVE_SUBTITLE, DEFAULT_INITIATIVE_TITLE } from '@/lib/branding';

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
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {formErr && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200/80"
        >
          {formErr}
        </div>
      )}

      <div className="space-y-2">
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
          className={`h-12 w-full rounded-xl bg-slate-50/70 px-4 text-sm text-slate-900 placeholder:text-slate-400 transition-all duration-150 focus:bg-white focus:outline-none ${
            emailErr
              ? 'border border-red-500 focus:ring-4 focus:ring-red-100'
              : 'border border-slate-200 hover:border-slate-300 focus:border-navy focus:ring-4 focus:ring-navy/10'
          }`}
        />
        {emailErr && (
          <p id="admin-email-error" role="alert" className="text-xs text-red-700">
            {emailErr}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label htmlFor="admin-password" className="block text-sm font-medium text-slate-700">
            Password
          </label>
          <button
            type="button"
            onClick={() => setShowForgotHelp((prev) => !prev)}
            className="rounded text-xs font-medium text-slate-500 transition-colors hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy"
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
            className={`h-12 w-full rounded-xl bg-slate-50/70 pl-4 pr-12 text-sm text-slate-900 placeholder:text-slate-400 transition-all duration-150 focus:bg-white focus:outline-none ${
              passErr
                ? 'border border-red-500 focus:ring-4 focus:ring-red-100'
                : 'border border-slate-200 hover:border-slate-300 focus:border-navy focus:ring-4 focus:ring-navy/10'
            }`}
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy"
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
          <p className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 ring-1 ring-slate-200/80">
            Contact a Super Admin to reset your password.
          </p>
        )}
      </div>

      <Button
        type="submit"
        fullWidth
        size="lg"
        disabled={busy}
        className="mt-2 h-12 rounded-xl text-sm font-semibold shadow-sm transition-all hover:shadow-md"
      >
        {busy ? 'Signing in...' : 'Sign in'}
      </Button>
    </form>
  );
}

export default function AdminLoginPage() {
  const [initiativeTitle, setInitiativeTitle] = useState(DEFAULT_INITIATIVE_TITLE);
  const [initiativeSubtitle, setInitiativeSubtitle] = useState(DEFAULT_INITIATIVE_SUBTITLE);

  useEffect(() => {
    let active = true;
    fetch('/api/branding', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (typeof data.initiativeTitle === 'string') setInitiativeTitle(data.initiativeTitle);
        if (typeof data.initiativeSubtitle === 'string') setInitiativeSubtitle(data.initiativeSubtitle);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const hasAttribution = Boolean(initiativeTitle.trim() || initiativeSubtitle.trim());
  const mobileAttribution = [initiativeTitle.trim(), initiativeSubtitle.trim()].filter(Boolean).join(' — ');

  return (
    <main className="grid min-h-screen w-full bg-white lg:grid-cols-12">
      {/* Left Brand & Visual Canvas — full-height, minimalist, architectural */}
      <section className="relative hidden flex-col justify-between overflow-hidden bg-[#0a192f] p-12 text-white lg:col-span-7 lg:flex xl:p-16">
        {/* Subtle precision engineering grid */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.6) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />

        {/* Ambient lighting glows */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-32 -top-32 h-[480px] w-[480px] rounded-full bg-sky-400/20 blur-[120px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-40 -left-24 h-[420px] w-[420px] rounded-full bg-blue-600/20 blur-[110px]"
        />

        {/* Minimalist Decorative Precision Gauge Arc */}
        <svg
          aria-hidden="true"
          viewBox="0 0 600 600"
          fill="none"
          className="pointer-events-none absolute -bottom-28 -right-24 h-[520px] w-[520px] opacity-[0.14] xl:h-[600px] xl:w-[600px]"
        >
          <circle cx="300" cy="300" r="240" stroke="url(#gaugeRing)" strokeWidth="1.5" strokeDasharray="6 10" />
          <path
            d="M110 380 A210 210 0 1 1 490 380"
            stroke="url(#gaugeArc)"
            strokeWidth="10"
            strokeLinecap="round"
          />
          <path
            d="M160 360 A160 160 0 1 1 440 360"
            stroke="rgba(186, 230, 253, 0.35)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <line
            x1="300"
            y1="300"
            x2="415"
            y2="175"
            stroke="url(#gaugeNeedle)"
            strokeWidth="6"
            strokeLinecap="round"
          />
          <circle cx="300" cy="300" r="14" fill="#38bdf8" />
          <circle cx="300" cy="300" r="26" stroke="#38bdf8" strokeWidth="1.5" strokeOpacity="0.4" />
          <defs>
            <linearGradient id="gaugeArc" x1="110" y1="380" x2="490" y2="120" gradientUnits="userSpaceOnUse">
              <stop stopColor="#38bdf8" stopOpacity="0.2" />
              <stop offset="0.5" stopColor="#7dd3fc" stopOpacity="0.9" />
              <stop offset="1" stopColor="#e0f2fe" />
            </linearGradient>
            <linearGradient id="gaugeRing" x1="60" y1="60" x2="540" y2="540" gradientUnits="userSpaceOnUse">
              <stop stopColor="#ffffff" stopOpacity="0.6" />
              <stop offset="1" stopColor="#38bdf8" stopOpacity="0.1" />
            </linearGradient>
            <linearGradient id="gaugeNeedle" x1="300" y1="300" x2="415" y2="175" gradientUnits="userSpaceOnUse">
              <stop stopColor="#38bdf8" />
              <stop offset="1" stopColor="#ffffff" />
            </linearGradient>
          </defs>
        </svg>

        {/* Top Row: Brand Mark + Executive Initiative Attribution */}
        <div className="relative z-10 flex items-start justify-between gap-6">
          <div className="flex shrink-0 items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20 backdrop-blur-md">
              <GaugeIcon size={24} variant="white" />
            </div>
            <span className="text-xl font-semibold tracking-tight">
              <span className="text-white">Skill</span>
              <span className="text-sky-300">Gauge</span>
            </span>
          </div>

          {hasAttribution && (
            <div className="max-w-[320px] border-r-2 border-sky-400/60 pr-3.5 text-right">
              {initiativeTitle.trim() && (
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-sky-300/90">
                  {initiativeTitle.trim()}
                </p>
              )}
              {initiativeSubtitle.trim() && (
                <p className="mt-0.5 text-xs font-medium leading-snug text-slate-200">
                  {initiativeSubtitle.trim()}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Center Minimalist Statement */}
        <div className="relative z-10 max-w-lg space-y-5">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sky-300/90">
            Admin &amp; Coordinator Portal
          </p>
          <h1 className="text-4xl font-semibold leading-[1.12] tracking-tight text-white xl:text-5xl">
            Measure skills with clarity and precision.
          </h1>
          <p className="max-w-md text-base leading-relaxed text-slate-300/90">
            Workforce competency assessment and live evaluation platform.
          </p>
        </div>

        {/* Bottom Credit */}
        <div className="relative z-10 flex items-center justify-between gap-4 border-t border-white/10 pt-6">
          <CompanyLogo size="sm" framed />
          <p className="text-xs font-medium text-slate-400">
            Developed by Power Plant - C&amp;I Team
          </p>
        </div>
      </section>

      {/* Right Sign-In Surface — full-height, airy, focused */}
      <section className="flex min-h-screen flex-col justify-between bg-white px-6 py-8 sm:px-12 lg:col-span-5 lg:px-14 xl:px-20">
        {/* Top Row: Mobile brand + Desktop Employee Portal shortcut */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 lg:invisible">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy shadow-sm">
              <GaugeIcon size={20} variant="white" />
            </div>
            <span className="text-base font-semibold tracking-tight text-slate-900">
              Skill<span className="text-navy">Gauge</span>
            </span>
          </div>

          <Link
            href="/employee/login"
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50/70 px-3.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-navy/30 hover:bg-slate-100 hover:text-navy"
          >
            <span>Employee Portal</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {/* Centered Sign-In Form */}
        <div className="mx-auto my-auto w-full max-w-[380px] py-12">
          <div className="mb-8 space-y-2">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
              Sign in
            </h2>
            <p className="text-sm text-slate-500">
              Enter your administrator credentials to continue.
            </p>
          </div>

          <Suspense
            fallback={
              <div className="space-y-5">
                <Skeleton className="h-12" />
                <Skeleton className="h-12" />
                <Skeleton className="h-12" />
              </div>
            }
          >
            <AdminLoginForm />
          </Suspense>

          <div className="mt-8 border-t border-slate-100 pt-6 text-center text-sm text-slate-500">
            Taking an exam?{' '}
            <Link
              href="/employee/login"
              className="inline-flex items-center gap-1 font-medium text-navy transition-colors hover:text-navy-light"
            >
              Go to Employee Portal
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* Bottom Row: Mobile credit / desktop spacer */}
        <div className="flex flex-col items-center space-y-2 text-center lg:hidden">
          <CompanyLogo size="sm" />
          {mobileAttribution && (
            <p className="text-xs font-medium leading-relaxed text-slate-600">
              {mobileAttribution}
            </p>
          )}
          <p className="text-[11px] text-slate-400">
            Developed by Power Plant - C&amp;I Team
          </p>
        </div>
        <div className="hidden lg:block" aria-hidden="true" />
      </section>
    </main>
  );
}
