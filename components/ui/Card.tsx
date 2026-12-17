import type { ReactNode } from 'react';

const PAD_CLS = {
  none: '',
  sm: 'p-4',
  md: 'p-6',
};

export function Card({
  children,
  padding,
  className = '',
}: {
  children: ReactNode;
  padding?: 'none' | 'sm' | 'md';
  className?: string;
}) {
  const hasExplicitPad = /\bp[xytrbl]?-/.test(className);
  const padCls = padding ? PAD_CLS[padding] : hasExplicitPad ? '' : 'p-6';
  return (
    <div className={`rounded-2xl bg-white ring-1 ring-slate-200 ${padCls} ${className}`}>
      {children}
    </div>
  );
}

export function MetricTile({
  label,
  value,
  caption,
}: {
  label: string;
  value: string | number;
  caption?: string;
}) {
  return (
    <Card padding="sm" className="p-5">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">{value}</div>
      {caption && <div className="mt-1 text-xs text-slate-500">{caption}</div>}
    </Card>
  );
}
