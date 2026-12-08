import { backendFetch, getCurrentAdmin } from '@/lib/serverApi';
import { AppShell } from '@/components/AppShell';
import { ReferralsClient } from './ReferralsClient';

export const dynamic = 'force-dynamic';

export default async function ReferralsPage() {
  const [admin, summary, referrals] = await Promise.all([
    getCurrentAdmin(),
    backendFetch('/admin/referrals/summary').catch(() => ({
      config: {},
      statusCounts: [],
      topReferrers: [],
      flaggedHighVelocity: [],
    })),
    backendFetch('/admin/referrals?limit=25').catch(() => ({ items: [] })),
  ]);

  return (
    <AppShell admin={admin}>
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="border-b border-slate-800 pb-5">
          <h1 className="text-2xl font-semibold text-slate-50">Referrals & Rewards</h1>
          <p className="mt-1 text-sm text-slate-400">
            Monitor referral performance, detect high-velocity farming, and configure reward payouts.
          </p>
        </header>
        <ReferralsClient initialSummary={summary} initialReferrals={referrals} />
      </div>
    </AppShell>
  );
}
