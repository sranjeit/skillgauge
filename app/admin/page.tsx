import { requireAdmin } from '@/lib/auth/admin';

// Phase 1 placeholder. Dashboard statistics are added in Phase 6.
const CARDS = [
  'Registered employees',
  'Departments',
  'Training topics',
  'Questions in bank',
  'Examination sessions',
  'Employees appeared',
  'Employees passed',
  'Employees failed',
  'Overall pass %',
];

export default async function AdminDashboardPage() {
  await requireAdmin();

  return (
    <div>
      <h1 className="mb-6 text-2xl font-semibold text-navy">Dashboard</h1>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {CARDS.map((label) => (
          <div key={label} className="rounded-lg bg-white p-5 shadow-sm">
            <div className="text-sm text-slate-600">{label}</div>
            <div className="mt-2 text-3xl font-semibold text-slate-400">—</div>
          </div>
        ))}
      </div>
    </div>
  );
}
