import { backendFetch, getCurrentAdmin } from '@/lib/serverApi';
import { AppShell } from '@/components/AppShell';
import { SettingsClient } from './SettingsClient';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const admin = await getCurrentAdmin();
  const [settings, admins] = await Promise.all([
    backendFetch('/admin/settings').catch(() => []),
    admin?.role === 'super_admin' ? backendFetch('/admin/admins').catch(() => []) : Promise.resolve([]),
  ]);

  return (
    <AppShell admin={admin}>
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="border-b border-slate-800 pb-5">
          <h1 className="text-2xl font-semibold text-slate-50">Platform Settings & RBAC</h1>
          <p className="mt-1 text-sm text-slate-400">
            Configure bank account instructions, bot alerts, matchmaking weights, 2FA, and admin roles.
          </p>
        </header>
        <SettingsClient
          currentAdmin={admin}
          initialSettings={settings}
          initialAdmins={admins}
        />
      </div>
    </AppShell>
  );
}
