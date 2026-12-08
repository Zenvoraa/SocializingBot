import Link from 'next/link';
import {
  Users,
  Activity,
  Wifi,
  UserPlus,
  HeartHandshake,
  MessageSquare,
  DollarSign,
  Coins,
  Clock,
  Crown,
} from 'lucide-react';
import { backendFetch, getCurrentAdmin } from '@/lib/serverApi';
import { getBackendHealth } from '@/services/health.service';
import { AppShell } from '@/components/AppShell';
import { StatCard } from '@/components/StatCard';
import { StatusBadge } from '@/components/StatusBadge';
import { SimpleBarChart } from '@/components/SimpleBarChart';

export const dynamic = 'force-dynamic';

export default async function OverviewPage() {
  const [admin, health, overview, analytics] = await Promise.all([
    getCurrentAdmin(),
    getBackendHealth(),
    backendFetch('/admin/overview').catch(() => null),
    backendFetch('/admin/analytics?days=14').catch(() => null),
  ]);

  const metrics = overview || {
    totalUsers: 0,
    activeUsers: 0,
    onlineUsers: 0,
    newRegistrationsToday: 0,
    totalMatches: 0,
    activeConversations: 0,
    totalRevenue: 0,
    coinSales: 0,
    pendingPaymentsCount: 0,
    activeVipSubscriptions: 0,
  };

  const revenueSeries = (analytics?.revenueByDay || []).map((d) => ({
    label: d._id,
    value: d.revenue,
  }));
  const regSeries = (analytics?.registrationsByDay || []).map((d) => ({
    label: d._id,
    value: d.count,
  }));

  return (
    <AppShell admin={admin}>
      <div className="mx-auto max-w-7xl space-y-8">
        <header className="flex flex-col gap-3 border-b border-slate-800 pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
              Platform Operations
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-50">
              Executive Overview
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Real-time metrics aggregated directly from MongoDB and Redis.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>API:</span>
            <StatusBadge status={health.reachable ? health.status : 'unreachable'} />
            <span>DB:</span>
            <StatusBadge status={health.dependencies?.mongodb?.status || 'unknown'} />
            <span>Redis:</span>
            <StatusBadge status={health.dependencies?.redis?.status || 'unknown'} />
          </div>
        </header>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <StatCard label="Total Users" value={metrics.totalUsers} icon={Users} />
          <StatCard
            label="Active Users (24h)"
            value={metrics.activeUsers}
            icon={Activity}
            accent="text-emerald-400"
          />
          <StatCard
            label="Online Now"
            value={metrics.onlineUsers}
            icon={Wifi}
            accent="text-sky-400"
          />
          <StatCard
            label="New Today"
            value={metrics.newRegistrationsToday}
            icon={UserPlus}
            accent="text-indigo-400"
          />
          <StatCard
            label="Active VIP"
            value={metrics.activeVipSubscriptions ?? 0}
            icon={Crown}
            accent="text-amber-400"
          />
          <StatCard
            label="Total Matches"
            value={metrics.totalMatches}
            icon={HeartHandshake}
            accent="text-pink-400"
          />
          <StatCard
            label="Active Chats"
            value={metrics.activeConversations}
            icon={MessageSquare}
            accent="text-cyan-400"
          />
          <StatCard
            label="Total Revenue"
            value={`$${Number(metrics.totalRevenue || 0).toFixed(2)}`}
            icon={DollarSign}
            accent="text-emerald-400"
          />
          <StatCard
            label="Coins Sold"
            value={metrics.coinSales}
            icon={Coins}
            accent="text-amber-400"
          />
          <StatCard
            label="Pending Payments"
            value={metrics.pendingPaymentsCount}
            icon={Clock}
            accent="text-rose-400"
            hint={
              metrics.pendingPaymentsCount > 0
                ? 'Requires manual verification'
                : 'Queue is clear'
            }
          />
        </section>

        <section className="grid gap-6 lg:grid-cols-2">
          <SimpleBarChart
            title="Daily Revenue (14 Days)"
            subtitle="Approved manual bank transfers (USD)"
            data={revenueSeries}
            colorClass="fill-emerald-500"
          />
          <SimpleBarChart
            title="New Registrations (14 Days)"
            subtitle="Telegram user signups"
            data={regSeries}
            colorClass="fill-indigo-500"
          />
        </section>

        <section className="grid gap-4 sm:grid-cols-3">
          <Link
            href="/payments?status=pending"
            className="rounded-xl border border-slate-800 bg-surface-900 p-5 transition-colors hover:border-indigo-500/40"
          >
            <h2 className="text-sm font-semibold text-slate-100">Review Pending Payments</h2>
            <p className="mt-1 text-xs text-slate-400">
              {metrics.pendingPaymentsCount} request(s) awaiting manual bank verification.
            </p>
          </Link>
          <Link
            href="/moderation"
            className="rounded-xl border border-slate-800 bg-surface-900 p-5 transition-colors hover:border-indigo-500/40"
          >
            <h2 className="text-sm font-semibold text-slate-100">Moderation Queue</h2>
            <p className="mt-1 text-xs text-slate-400">
              Inspect user reports, blocks, and enforcement audit logs.
            </p>
          </Link>
          <Link
            href="/analytics"
            className="rounded-xl border border-slate-800 bg-surface-900 p-5 transition-colors hover:border-indigo-500/40"
          >
            <h2 className="text-sm font-semibold text-slate-100">Financial & Growth Reports</h2>
            <p className="mt-1 text-xs text-slate-400">
              DAU/MAU, coin consumption breakdown, and conversion rates.
            </p>
          </Link>
        </section>
      </div>
    </AppShell>
  );
}
