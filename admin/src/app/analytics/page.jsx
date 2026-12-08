import { backendFetch, getCurrentAdmin } from '@/lib/serverApi';
import { AppShell } from '@/components/AppShell';
import { AnalyticsClient } from './AnalyticsClient';

export const dynamic = 'force-dynamic';

export default async function AnalyticsPage() {
  const [admin, report] = await Promise.all([
    getCurrentAdmin(),
    backendFetch('/admin/analytics?days=30').catch(() => ({
      windowDays: 30,
      activeUsers: { dau: 0, mau: 0 },
      revenueByDay: [],
      registrationsByDay: [],
      coinConsumptionByType: [],
      payments: { breakdown: {}, total: 0, conversionRatePercent: 0 },
      subscriptions: { active: 0, expired: 0, cancelled: 0 },
      matchmaking: { totalMatched: 0, randomChatTotalSessions: 0, randomChatConvertedToMatch: 0 },
    })),
  ]);

  return (
    <AppShell admin={admin}>
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="border-b border-slate-800 pb-5">
          <h1 className="text-2xl font-semibold text-slate-50">Analytics & Financial Reports</h1>
          <p className="mt-1 text-sm text-slate-400">
            Revenue trends, user engagement (DAU/MAU), coin sink breakdown, and matchmaking conversion.
          </p>
        </header>
        <AnalyticsClient initialReport={report} />
      </div>
    </AppShell>
  );
}
