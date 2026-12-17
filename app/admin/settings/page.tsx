'use client';

import { useEffect, useState } from 'react';

export default function AdminSettingsPage() {
  const [days, setDays] = useState('7');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/admin/settings').then(async (res) => {
      const data = await res.json();
      if (!res.ok) setErr(data.error || 'Settings are Super Admin only.');
      else setDays(String(data.defaultCooldownDays ?? 7));
    });
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null); setErr(null);
    const res = await fetch('/api/admin/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ defaultCooldownDays: Number(days) }),
    });
    const data = await res.json();
    if (!res.ok) setErr(data.error || 'Failed to save');
    else setMsg('Global default cooldown updated.');
  }

  return (
    <div className="max-w-md space-y-4">
      <h1 className="text-2xl font-semibold text-navy">Admin Settings</h1>
      {err && <div className="rounded bg-red-50 p-3 text-sm text-red-700">{err}</div>}
      {msg && <div className="rounded bg-emerald-50 p-3 text-sm text-emerald-800">{msg}</div>}
      {!err && (
        <form onSubmit={save} className="space-y-4 rounded-lg border bg-white p-5">
          <div>
            <label className="block text-sm font-medium text-slate-700">Global Default Cooldown (days after fail)</label>
            <input type="number" min={0} max={365} value={days} onChange={(e) => setDays(e.target.value)} required className="mt-1 w-full rounded border px-3 py-2 text-sm" />
          </div>
          <button type="submit" className="rounded bg-navy px-4 py-2 text-sm font-medium text-white">Save Settings</button>
        </form>
      )}
    </div>
  );
}
