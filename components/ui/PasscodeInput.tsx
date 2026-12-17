'use client';

import { useRef, type ClipboardEvent, type KeyboardEvent } from 'react';

export function PasscodeInput({
  id = 'passcode',
  label,
  value,
  onChange,
  helperText,
  error,
  disabled = false,
}: {
  id?: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  helperText?: string;
  error?: string | null;
  disabled?: boolean;
}) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = [0, 1, 2, 3].map((i) => value[i] || '');

  function setDigit(idx: number, raw: string) {
    const clean = raw.replace(/\D/g, '');
    if (!clean) {
      const next = digits.map((d, i) => (i === idx ? '' : d)).join('');
      onChange(next);
      return;
    }
    const ch = clean.slice(-1);
    const nextArr = [...digits];
    nextArr[idx] = ch;
    onChange(nextArr.join('').slice(0, 4));
    if (idx < 3) refs.current[idx + 1]?.focus();
  }

  function handleKeyDown(idx: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace' && !digits[idx] && idx > 0) {
      e.preventDefault();
      const nextArr = [...digits];
      nextArr[idx - 1] = '';
      onChange(nextArr.join(''));
      refs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      refs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowRight' && idx < 3) {
      refs.current[idx + 1]?.focus();
    }
  }

  function handlePaste(e: ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 4);
    if (!pasted) return;
    e.preventDefault();
    onChange(pasted);
    refs.current[Math.min(pasted.length, 3)]?.focus();
  }

  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-medium text-slate-800">{label}</legend>
      <div className="grid grid-cols-4 gap-3">
        {digits.map((digit, idx) => (
          <input
            key={idx}
            ref={(el) => { refs.current[idx] = el; }}
            id={`${id}-${idx}`}
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={1}
            disabled={disabled}
            aria-label={`${label} digit ${idx + 1}`}
            aria-invalid={Boolean(error)}
            value={digit}
            onChange={(e) => setDigit(idx, e.target.value)}
            onKeyDown={(e) => handleKeyDown(idx, e)}
            onPaste={handlePaste}
            className={`h-14 w-full rounded-xl bg-white text-center text-2xl font-semibold tabular-nums text-slate-900 ring-1 transition-colors duration-150 ${
              error ? 'ring-red-500 focus:ring-red-600' : 'ring-slate-300 focus:ring-navy'
            }`}
          />
        ))}
      </div>
      {error ? (
        <p role="alert" className="text-xs text-red-700">{error}</p>
      ) : helperText ? (
        <p className="text-xs text-slate-500">{helperText}</p>
      ) : null}
    </fieldset>
  );
}
