import { backendFetch, getCurrentAdmin } from '@/lib/serverApi';
import { AppShell } from '@/components/AppShell';
import { GiftsClient } from './GiftsClient';

export const dynamic = 'force-dynamic';

export default async function GiftsPage() {
  const [admin, gifts] = await Promise.all([
    getCurrentAdmin(),
    backendFetch('/admin/gifts').catch(() => []),
  ]);

  return (
    <AppShell admin={admin}>
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="border-b border-slate-800 pb-5">
          <h1 className="text-2xl font-semibold text-slate-50">Virtual Gift Store</h1>
          <p className="mt-1 text-sm text-slate-400">
            Manage gift items, upload gift artwork, configure coin prices, and toggle availability.
          </p>
        </header>
        <GiftsClient initialGifts={gifts} />
      </div>
    </AppShell>
  );
}
