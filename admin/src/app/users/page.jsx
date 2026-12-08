import { backendFetch, getCurrentAdmin } from '@/lib/serverApi';
import { AppShell } from '@/components/AppShell';
import { UsersClient } from './UsersClient';

export const dynamic = 'force-dynamic';

export default async function UsersPage() {
  const [admin, initialData] = await Promise.all([
    getCurrentAdmin(),
    backendFetch('/admin/users?page=1&limit=15').catch(() => ({
      items: [],
      pagination: { page: 1, totalPages: 1, total: 0 },
    })),
  ]);

  return (
    <AppShell admin={admin}>
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="border-b border-slate-800 pb-5">
          <h1 className="text-2xl font-semibold text-slate-50">User Management</h1>
          <p className="mt-1 text-sm text-slate-400">
            Search members, inspect profiles, audit transactions, and manage verification or suspensions.
          </p>
        </header>
        <UsersClient initialData={initialData} />
      </div>
    </AppShell>
  );
}
