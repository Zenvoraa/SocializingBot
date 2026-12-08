import { backendFetch, getCurrentAdmin } from '@/lib/serverApi';
import { AppShell } from '@/components/AppShell';
import { SubscriptionsClient } from './SubscriptionsClient';

export const dynamic = 'force-dynamic';

export default async function SubscriptionsPage() {
  const [admin, plans, subs] = await Promise.all([
    getCurrentAdmin(),
    backendFetch('/admin/subscriptions/plans').catch(() => []),
    backendFetch('/admin/subscriptions?limit=25').catch(() => ({ items: [] })),
  ]);

  return (
    <AppShell admin={admin}>
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="border-b border-slate-800 pb-5">
          <h1 className="text-2xl font-semibold text-slate-50">VIP Subscriptions</h1>
          <p className="mt-1 text-sm text-slate-400">
            Configure VIP plans, benefits, and inspect active or expired user memberships.
          </p>
        </header>
        <SubscriptionsClient initialPlans={plans} initialSubscriptions={subs} />
      </div>
    </AppShell>
  );
}
