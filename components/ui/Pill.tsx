import {
  Award,
  CheckCircle2,
  XCircle,
  Clock,
  Hourglass,
  Check,
  Ban,
  PlayCircle,
  Flag,
  TimerOff,
  WifiOff,
  Slash,
  ShieldCheck,
  CalendarClock,
  Shield,
  Sparkles,
  ThumbsUp,
  TrendingUp,
  UserCheck,
} from 'lucide-react';

export type PillStatus =
  | 'outstanding'
  | 'excellent'
  | 'good'
  | 'average'
  | 'pass'
  | 'fail'
  | 'pending'
  | 'pending_approval'
  | 'ready'
  | 'waiting'
  | 'approved'
  | 'rejected'
  | 'in_progress'
  | 'completed'
  | 'auto_submitted'
  | 'disconnected'
  | 'cancelled'
  | 'cleared'
  | 'cooldown'
  | 'active'
  | 'inactive'
  | 'super_admin'
  | 'coordinator';

const CONFIG: Record<PillStatus, { label: string; cls: string; Icon: any }> = {
  outstanding: { label: 'Outstanding', cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200', Icon: Award },
  excellent: { label: 'Excellent', cls: 'bg-sky-50 text-sky-900 ring-sky-200', Icon: Sparkles },
  good: { label: 'Good', cls: 'bg-amber-50 text-amber-900 ring-amber-200', Icon: ThumbsUp },
  average: { label: 'Average', cls: 'bg-slate-100 text-slate-700 ring-slate-200', Icon: TrendingUp },
  pass: { label: 'Outstanding', cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200', Icon: Award },
  fail: { label: 'Average', cls: 'bg-slate-100 text-slate-700 ring-slate-200', Icon: TrendingUp },
  pending: { label: 'Pending', cls: 'bg-slate-100 text-slate-700 ring-slate-200', Icon: Clock },
  pending_approval: { label: 'Pending approval', cls: 'bg-amber-50 text-amber-900 ring-amber-200', Icon: Hourglass },
  ready: { label: 'Ready', cls: 'bg-sky-50 text-sky-900 ring-sky-200', Icon: Clock },
  waiting: { label: 'Waiting', cls: 'bg-amber-50 text-amber-900 ring-amber-200', Icon: Hourglass },
  approved: { label: 'Approved', cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200', Icon: Check },
  rejected: { label: 'Rejected', cls: 'bg-red-50 text-red-800 ring-red-200', Icon: Ban },
  in_progress: { label: 'In progress', cls: 'bg-sky-50 text-sky-900 ring-sky-200', Icon: PlayCircle },
  completed: { label: 'Completed', cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200', Icon: Flag },
  auto_submitted: { label: 'Auto-submitted', cls: 'bg-amber-50 text-amber-900 ring-amber-200', Icon: TimerOff },
  disconnected: { label: 'Disconnected', cls: 'bg-amber-50 text-amber-900 ring-amber-200', Icon: WifiOff },
  cancelled: { label: 'Cancelled', cls: 'bg-slate-100 text-slate-700 ring-slate-200', Icon: Slash },
  cleared: { label: 'Cleared', cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200', Icon: ShieldCheck },
  cooldown: { label: 'Cooldown', cls: 'bg-amber-50 text-amber-900 ring-amber-200', Icon: CalendarClock },
  active: { label: 'Active', cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200', Icon: CheckCircle2 },
  inactive: { label: 'Inactive', cls: 'bg-slate-100 text-slate-600 ring-slate-200', Icon: Slash },
  super_admin: { label: 'Super admin', cls: 'bg-sky-50 text-sky-900 ring-sky-200', Icon: Shield },
  coordinator: { label: 'Coordinator', cls: 'bg-slate-100 text-slate-700 ring-slate-200', Icon: UserCheck },
};

export function Pill({ status, label }: { status: PillStatus; label?: string }) {
  const item = CONFIG[status] || CONFIG.pending;
  const Icon = item.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${item.cls}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label || item.label}</span>
    </span>
  );
}
