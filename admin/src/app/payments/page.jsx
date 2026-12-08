import { backendFetch, getCurrentAdmin } from '@/lib/serverApi';
import { AppShell } from '@/components/AppShell';
import { PaymentsClient } from './PaymentsClient';

export const dynamic = 'force-dynamic';

export default async function PaymentsPage({ searchParams }) {
  const params = await searchParams;
  const initialStatus = params?.status || '';
  const query = new URLSearchParams({ page: '1', limit: '15' });
  if (initialStatus) query.set('status', initialStatus);

  const [admin, initialData] = await Promise.all([
    getCurrentAdmin(),
    backendFetch(`/admin/payments?${query.toString()}`).catch(() => ({
      items: [],
      pagination: { page: 1, totalPages: 1, total: 0 },
    })),
  ]);

  return (
    <AppShell admin={admin}>
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="border-b border-slate-800 pb-5">
          <h1 className="text-2xl font-semibold text-slate-50">Payment Management</h1>
          <p className="mt-1 text-sm text-slate-400">
            Verify manual bank transfers, inspect duplicate proof hashes, and approve/reject payments.
          </p>
        </header>
        <PaymentsClient initialData={initialData} initialStatus={initialStatus} />
      </div>
    </AppShell>
  );
}
