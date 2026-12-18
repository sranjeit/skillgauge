'use client';

export type CountdownBand = 'normal' | 'warning' | 'danger';

export function getCountdownBand(remainingSec: number): CountdownBand {
  if (remainingSec <= 60) return 'danger';
  if (remainingSec <= 300) return 'warning';
  return 'normal';
}

export function playTimerAlert(kind: 'warning' | 'danger') {
  if (typeof window === 'undefined') return;
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const beeps = kind === 'danger' ? [0, 0.22, 0.44] : [0, 0.28];
    const freq = kind === 'danger' ? 1046 : 784;

    for (const offset of beeps) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = kind === 'danger' ? 'sawtooth' : 'sine';
      osc.frequency.setValueAtTime(freq, now + offset);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.18, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.17);
    }

    setTimeout(() => {
      ctx.close().catch(() => undefined);
    }, 1200);
  } catch {
    // Ignore autoplay restrictions if user has not interacted yet
  }
}
