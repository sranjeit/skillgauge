import { Check } from 'lucide-react';

export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol aria-label="Progress" className="flex items-center gap-2 overflow-x-auto pb-1">
      {steps.map((label, idx) => {
        const done = idx < current;
        const active = idx === current;
        return (
          <li key={label} className="flex items-center gap-2">
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${
                done
                  ? 'bg-emerald-700 text-white'
                  : active
                  ? 'bg-navy text-white'
                  : 'bg-slate-200 text-slate-600'
              }`}
            >
              {done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : idx + 1}
            </span>
            <span className={`text-sm font-medium ${active ? 'text-slate-900' : 'text-slate-500'}`}>
              {label}
            </span>
            {idx < steps.length - 1 && <span className="h-px w-6 bg-slate-300" aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
}
