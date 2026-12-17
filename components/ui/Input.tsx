'use client';

import type { InputHTMLAttributes } from 'react';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  helperText?: string;
  error?: string | null;
}

export function Input({
  id,
  label,
  helperText,
  error,
  className = '',
  ...props
}: InputProps) {
  const inputId = id || label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const errorId = error ? `${inputId}-error` : undefined;
  const helperId = helperText && !error ? `${inputId}-help` : undefined;

  return (
    <div className="space-y-1.5">
      <label htmlFor={inputId} className="block text-sm font-medium text-slate-800">
        {label}
      </label>
      <input
        id={inputId}
        aria-invalid={Boolean(error)}
        aria-describedby={errorId || helperId}
        className={`min-h-[44px] w-full rounded-lg bg-white px-3.5 py-2.5 text-base text-slate-900 ring-1 transition-colors duration-150 md:text-sm ${
          error ? 'ring-red-500 focus:ring-red-600' : 'ring-slate-300 focus:ring-navy'
        } ${className}`}
        {...props}
      />
      {error ? (
        <p id={errorId} role="alert" className="text-xs text-red-700">
          {error}
        </p>
      ) : helperText ? (
        <p id={helperId} className="text-xs text-slate-500">
          {helperText}
        </p>
      ) : null}
    </div>
  );
}
