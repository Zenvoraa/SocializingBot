import { backendFetch, getCurrentAdmin } from '@/lib/serverApi';
import { AppShell } from '@/components/AppShell';
import { CoinsClient } from './CoinsClient';

export const dynamic = 'force-dynamic';

export default async function CoinsPage() {
  const [admin, packages, pricing, txs] = await Promise.all([
    getCurrentAdmin(),
    backendFetch('/admin/coins/packages').catch(() => []),
    backendFetch('/admin/coins/pricing').catch(() => []),
    backendFetch('/admin/transactions?currencyType=coin&limit=20').catch(() => ({ items: [] })),
  ]);

  return (
    <AppShell admin={admin}>
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="border-b border-slate-800 pb-5">
          <h1 className="text-2xl font-semibold text-slate-50">Coin Store & Feature Pricing</h1>
          <p className="mt-1 text-sm text-slate-400">
            Configure coin bundles, feature costs, and review coin ledger activity.
          </p>
        </header>
        <CoinsClient
          initialPackages={packages}
          initialPricing={pricing}
          initialTransactions={txs.items || []}
        />
      </div>
    </AppShell>
  );
}
