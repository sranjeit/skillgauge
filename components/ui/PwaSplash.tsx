'use client';

import { useEffect, useState } from 'react';
import { CompanyLogo, GaugeIcon } from '@/components/ui/Logo';

const SPLASH_SESSION_KEY = 'sg_pwa_splash_shown';

export function PwaSplash() {
  const [visible, setVisible] = useState(false);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(SPLASH_SESSION_KEY)) return;
      sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
    } catch {
      // Ignore storage errors and show splash anyway
    }

    setVisible(true);
    const fadeTimer = setTimeout(() => setFading(true), 1500);
    const hideTimer = setTimeout(() => setVisible(false), 1950);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(hideTimer);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-label="Loading SkillGauge"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-between bg-gradient-to-b from-[#0d2240] via-navy to-[#1b4673] px-6 py-10 text-white transition-opacity duration-500 safe-pt safe-pb ${
        fading ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      {/* Top spacer */}
      <div className="h-6" aria-hidden="true" />

      {/* Center brand emblem */}
      <div className="flex flex-col items-center text-center">
        <div className="flex h-24 w-24 items-center justify-center rounded-3xl bg-white/10 shadow-2xl ring-1 ring-white/20 backdrop-blur-md">
          <GaugeIcon size={58} variant="white" />
        </div>
        <h1 className="mt-6 text-3xl font-bold tracking-tight text-white">SkillGauge</h1>
        <p className="mt-1.5 text-sm font-medium text-sky-200/90">
          Training Assessment Platform
        </p>
        <div className="mt-8 h-1 w-28 overflow-hidden rounded-full bg-white/15">
          <div className="h-full w-1/2 animate-pulse rounded-full bg-sky-300" />
        </div>
      </div>

      {/* Bottom attribution */}
      <div className="flex flex-col items-center gap-3 text-center">
        <CompanyLogo size="md" framed />
        <p className="text-xs font-medium tracking-wide text-sky-100/85">
          Designed &amp; Developed by Power Plant - C&amp;I Team
        </p>
      </div>
    </div>
  );
}
