import { backendFetch, getCurrentAdmin } from '@/lib/serverApi';
import { AppShell } from '@/components/AppShell';
import { WalletsClient } from './WalletsClient';

export const dynamic = 'force-dynamic';

export default async function WalletsPage() {
  const [admin, initialWallets, initialTransactions] = await Promise.all([
    getCurrentAdmin(),
    backendFetch('/admin/wallets?limit=25').catch(() => ({ items: [] })),
    backendFetch('/admin/transactions?limit=30').catch(() => ({ items: [] })),
  ]);

  return (
    <AppShell admin={admin}>
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="border-b border-slate-800 pb-5">
          <h1 className="text-2xl font-semibold text-slate-50">Wallets & Financial Ledger</h1>
          <p className="mt-1 text-sm text-slate-400">
            Inspect segregated user balances, audit immutable transactions, and record authorized adjustments.
          </p>
        </header>
        <WalletsClient
          initialWallets={initialWallets}
          initialTransactions={initialTransactions}
        />
      </div>
    </AppShell>
  );
}
