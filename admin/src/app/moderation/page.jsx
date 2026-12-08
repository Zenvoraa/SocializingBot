import { backendFetch, getCurrentAdmin } from '@/lib/serverApi';
import { AppShell } from '@/components/AppShell';
import { ModerationClient } from './ModerationClient';

export const dynamic = 'force-dynamic';

export default async function ModerationPage() {
  const [admin, reports, blocks, auditLogs] = await Promise.all([
    getCurrentAdmin(),
    backendFetch('/admin/moderation/reports?limit=25').catch(() => ({ items: [] })),
    backendFetch('/admin/moderation/blocks?limit=25').catch(() => ({ items: [] })),
    backendFetch('/admin/moderation/audit-logs?limit=30').catch(() => ({ items: [] })),
  ]);

  return (
    <AppShell admin={admin}>
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="border-b border-slate-800 pb-5">
          <h1 className="text-2xl font-semibold text-slate-50">Moderation & Safety</h1>
          <p className="mt-1 text-sm text-slate-400">
            Review member reports, enforce suspensions or bans, and inspect administrative audit logs.
          </p>
        </header>
        <ModerationClient
          initialReports={reports}
          initialBlocks={blocks}
          initialAuditLogs={auditLogs}
        />
      </div>
    </AppShell>
  );
}
