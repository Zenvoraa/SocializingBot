'use client';

import { useState } from 'react';
import { apiRequest } from '@/lib/clientApi';
import { StatCard } from '@/components/StatCard';
import { SimpleBarChart } from '@/components/SimpleBarChart';
import { useToast } from '@/components/ToastProvider';

export function AnalyticsClient({ initialReport }) {
  const { notify } = useToast();
  const [report, setReport] = useState(initialReport);
  const [days, setDays] = useState(initialReport.windowDays || 30);
  const [loading, setLoading] = useState(false);

  async function changeWindow(nextDays) {
    setDays(nextDays);
    setLoading(true);
    try {
      const data = await apiRequest(`/admin/analytics?days=${nextDays}`);
      setReport(data);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  const revenueSeries = (report.revenueByDay || []).map((d) => ({
    label: d._id,
    value: d.revenue,
  }));
  const regSeries = (report.registrationsByDay || []).map((d) => ({
    label: d._id,
    value: d.count,
  }));

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-400">
          Showing analytics over the last <strong>{days}</strong> days {loading ? '(updating...)' : ''}
        </p>
        <div className="flex gap-2">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => changeWindow(d)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                days === d
                  ? 'bg-indigo-600 text-white'
                  : 'border border-slate-700 bg-surface-900 text-slate-300'
              }`}
            >
              {d} Days
            </button>
          ))}
        </div>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Daily Active Users (DAU)" value={report.activeUsers?.dau ?? 0} />
        <StatCard label="Monthly Active Users (MAU)" value={report.activeUsers?.mau ?? 0} />
        <StatCard
          label="Payment Conversion Rate"
          value={`${report.payments?.conversionRatePercent ?? 0}%`}
          hint={`${report.payments?.total ?? 0} submitted`}
        />
        <StatCard
          label="Matches Created"
          value={report.matchmaking?.totalMatched ?? 0}
          hint={`${report.matchmaking?.randomChatConvertedToMatch ?? 0} from random chat`}
        />
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <SimpleBarChart
          title={`Revenue (${days} Days)`}
          subtitle="Approved manual bank transfers (USD)"
          data={revenueSeries}
          colorClass="fill-emerald-500"
        />
        <SimpleBarChart
          title={`User Registrations (${days} Days)`}
          subtitle="Daily new Telegram accounts"
          data={regSeries}
          colorClass="fill-indigo-500"
        />
      </section>

      <section className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-surface-900 p-5">
          <h3 className="text-sm font-semibold text-slate-100">Coin Consumption Breakdown</h3>
          <div className="mt-3 space-y-2 text-xs">
            {(report.coinConsumptionByType || []).length === 0 ? (
              <p className="text-slate-500">No coin consumption recorded in this period.</p>
            ) : (
              report.coinConsumptionByType.map((row) => (
                <div
                  key={row._id || 'other'}
                  className="flex items-center justify-between rounded bg-surface-950/60 px-3 py-2"
                >
                  <span className="capitalize text-slate-300">
                    {String(row._id || 'general').replace(/_/g, ' ')}
                  </span>
                  <span className="font-semibold text-amber-300">
                    {row.coinsSpent} coins ({row.count}x)
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-surface-900 p-5">
          <h3 className="text-sm font-semibold text-slate-100">VIP Subscription Distribution</h3>
          <div className="mt-3 space-y-2 text-xs">
            <div className="flex justify-between rounded bg-surface-950/60 px-3 py-2">
              <span className="text-slate-300">Active</span>
              <span className="font-semibold text-emerald-300">
                {report.subscriptions?.active ?? 0}
              </span>
            </div>
            <div className="flex justify-between rounded bg-surface-950/60 px-3 py-2">
              <span className="text-slate-300">Expired</span>
              <span className="font-semibold text-slate-400">
                {report.subscriptions?.expired ?? 0}
              </span>
            </div>
            <div className="flex justify-between rounded bg-surface-950/60 px-3 py-2">
              <span className="text-slate-300">Cancelled</span>
              <span className="font-semibold text-rose-300">
                {report.subscriptions?.cancelled ?? 0}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-surface-900 p-5">
          <h3 className="text-sm font-semibold text-slate-100">Matchmaking & Random Chat</h3>
          <div className="mt-3 space-y-2 text-xs">
            <div className="flex justify-between rounded bg-surface-950/60 px-3 py-2">
              <span className="text-slate-300">Total Matched Pairs</span>
              <span className="font-semibold text-pink-300">
                {report.matchmaking?.totalMatched ?? 0}
              </span>
            </div>
            <div className="flex justify-between rounded bg-surface-950/60 px-3 py-2">
              <span className="text-slate-300">Random Chat Sessions</span>
              <span className="font-semibold text-sky-300">
                {report.matchmaking?.randomChatTotalSessions ?? 0}
              </span>
            </div>
            <div className="flex justify-between rounded bg-surface-950/60 px-3 py-2">
              <span className="text-slate-300">Random → Permanent Match</span>
              <span className="font-semibold text-emerald-300">
                {report.matchmaking?.randomChatConvertedToMatch ?? 0}
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
