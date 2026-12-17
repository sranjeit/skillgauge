import { requireAdmin } from '@/lib/auth/admin';
import { AdminShell } from '@/components/shell/AdminShell';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin =
    process.env.USE_MOCK_DATA === 'true' && process.env.NODE_ENV !== 'production'
      ? { id: 'mock-admin', full_name: 'Ranjit Sharma', role: 'super_admin' as const }
      : await requireAdmin();

  return (
    <AdminShell adminName={admin.full_name} adminRole={admin.role}>
      {children}
    </AdminShell>
  );
}
