'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Pill } from '@/components/ui/Pill';
import { Input, Select } from '@/components/ui/Input';
import { Dialog } from '@/components/ui/Dialog';
import { ErrorState, Skeleton } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';

interface AdminProfile {
  id: string;
  email: string;
  full_name: string;
  role: 'super_admin' | 'coordinator';
  is_active: boolean;
}

export default function AdminSettingsPage() {
  const { toast } = useToast();
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [cooldownDays, setCooldownDays] = useState(7);
  const [passingPct, setPassingPct] = useState(80);
  const [questionsPerAttempt, setQuestionsPerAttempt] = useState(20);
  const [admins, setAdmins] = useState<AdminProfile[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Add admin dialog
  const [addOpen, setAddOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<'coordinator' | 'super_admin'>('coordinator');
  const [password, setPassword] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/settings');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load settings.');
      setIsSuperAdmin(Boolean(data.isSuperAdmin));
      setCooldownDays(data.defaultCooldownDays ?? 7);
      setPassingPct(data.defaultPassingPercentage ?? 80);
      setQuestionsPerAttempt(data.defaultQuestionsPerAttempt ?? 20);
      setAdmins(data.admins || []);
    } catch (e: any) {
      setError(e.message || 'Could not load settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function saveDefaults(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          defaultCooldownDays: Number(cooldownDays),
          defaultPassingPercentage: Number(passingPct),
          defaultQuestionsPerAttempt: Number(questionsPerAttempt),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save settings.');
      toast('Global defaults updated.', 'success');
    } catch (e: any) {
      toast(e.message || 'Could not save settings.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function addAdmin(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), fullName: fullName.trim(), role, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not add admin.');
      setAddOpen(false);
      setEmail('');
      setFullName('');
      setPassword('');
      toast('Admin account created.', 'success');
      await load();
    } catch (e: any) {
      toast(e.message || 'Could not add admin.', 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-52" />
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-56 w-full" />
      </div>
    );
  }

  if (error) {
    return <ErrorState title="Could not load settings" description={error} onRetry={load} />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-page text-slate-900">Admin settings</h1>
        <p className="mt-1 text-body-desktop text-slate-500">
          Configure global exam defaults and manage admin access.
        </p>
      </div>

      <Card className="space-y-5">
        <div>
          <h2 className="text-section text-slate-900">Global defaults</h2>
          <p className="text-caption text-slate-500">Changes apply to new exams only.</p>
        </div>

        <form onSubmit={saveDefaults} className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            <Input
              label="Default cooldown days"
              type="number"
              min={1}
              max={365}
              value={cooldownDays}
              onChange={(e) => setCooldownDays(Number(e.target.value))}
              disabled={!isSuperAdmin}
            />
            <Input
              label="Default passing %"
              type="number"
              min={1}
              max={100}
              value={passingPct}
              onChange={(e) => setPassingPct(Number(e.target.value))}
              disabled={!isSuperAdmin}
            />
            <Input
              label="Default questions per attempt"
              type="number"
              min={1}
              max={200}
              value={questionsPerAttempt}
              onChange={(e) => setQuestionsPerAttempt(Number(e.target.value))}
              disabled={!isSuperAdmin}
            />
          </div>
          {isSuperAdmin ? (
            <Button type="submit" loading={saving}>Save defaults</Button>
          ) : (
            <p className="text-caption text-slate-500">Only Super Admins can change global defaults.</p>
          )}
        </form>
      </Card>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-section text-slate-900">Admin accounts</h2>
            <p className="text-caption text-slate-500">
              Super Admins have full access including unmasked mobile numbers and settings.
            </p>
          </div>
          {isSuperAdmin && <Button onClick={() => setAddOpen(true)}>Add admin</Button>}
        </div>

        {!isSuperAdmin ? (
          <div className="rounded-xl bg-slate-50 px-4 py-6 text-center text-body-desktop text-slate-600">
            Only Super Admins can manage accounts.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-body-desktop">
              <thead className="border-b border-slate-200 bg-slate-50 text-caption font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {admins.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">{a.full_name}</td>
                    <td className="px-4 py-3 text-slate-600">{a.email}</td>
                    <td className="px-4 py-3">
                      <Pill
                        status={a.role === 'super_admin' ? 'approved' : 'in_progress'}
                        label={a.role === 'super_admin' ? 'Super Admin' : 'Coordinator'}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <Pill status={a.is_active ? 'active' : 'inactive'} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Dialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add admin account"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button onClick={addAdmin} loading={saving}>Create admin</Button>
          </>
        }
      >
        <form onSubmit={addAdmin} className="space-y-4">
          <Input label="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
          <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <Input
            label="Initial password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            helper="Minimum 8 characters."
            required
          />
          <Select label="Role" value={role} onChange={(e) => setRole(e.target.value as any)}>
            <option value="coordinator">Coordinator</option>
            <option value="super_admin">Super Admin</option>
          </Select>
        </form>
      </Dialog>
    </div>
  );
}
