import { redirect } from 'next/navigation';
import { getEmployeeFromCookie } from '@/lib/security';

export default async function EmployeeDashboardPage() {
  const emp = await getEmployeeFromCookie();
  if (!emp) redirect('/employee/login');

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-6">
      <div className="flex items-center justify-between border-b pb-4">
        <div>
          <h1 className="text-xl font-bold text-navy">{emp.full_name}</h1>
          <p className="text-sm text-slate-500">{emp.department_name}</p>
        </div>
        <form action="/api/employee/logout" method="POST">
          <button type="submit" className="rounded border px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50">Sign out</button>
        </form>
      </div>
      <p className="text-sm text-slate-600">Signed in successfully. Full exam history and pending exams dashboard arrives in Phase 6.</p>
    </main>
  );
}
