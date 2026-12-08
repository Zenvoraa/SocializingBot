'use client';

import { useState } from 'react';
import { apiRequest } from '@/lib/clientApi';
import { StatusBadge } from '@/components/StatusBadge';
import { useToast } from '@/components/ToastProvider';

export function ReferralsClient({ initialSummary, initialReferrals }) {
  const { notify } = useToast();
  const [config, setConfig] = useState(
    initialSummary.config || {
      referrerBonusCoins: 20,
      referredBonusCoins: 10,
      dailyCheckinCoins: 3,
      profileCompletionCoins: 15,
      maxReferralsPerDay: 10,
    }
  );
  const [saving, setSaving] = useState(false);

  async function saveRewardConfig(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          key: 'referral_rewards',
          category: 'referrals',
          value: {
            referrerBonusCoins: Number(config.referrerBonusCoins),
            referredBonusCoins: Number(config.referredBonusCoins),
            dailyCheckinCoins: Number(config.dailyCheckinCoins),
            profileCompletionCoins: Number(config.profileCompletionCoins),
            maxReferralsPerDay: Number(config.maxReferralsPerDay),
          },
        }),
      });
      notify('Referral & daily reward configuration saved');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-4">
        {(initialSummary.statusCounts || []).map((row) => (
          <div key={row._id} className="rounded-xl border border-slate-800 bg-surface-900 p-4">
            <p className="text-xs uppercase text-slate-400">{row._id} Referrals</p>
            <p className="mt-1 text-2xl font-semibold text-slate-100">{row.count}</p>
            <p className="text-xs text-amber-300">{row.coins} coins awarded</p>
          </div>
        ))}
        <div className="rounded-xl border border-slate-800 bg-surface-900 p-4">
          <p className="text-xs uppercase text-slate-400">24h High-Velocity Flags</p>
          <p className="mt-1 text-2xl font-semibold text-rose-300">
            {(initialSummary.flaggedHighVelocity || []).length}
          </p>
          <p className="text-xs text-slate-500">Referrers with 5+ signups in 24h</p>
        </div>
      </div>

      <section className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={saveRewardConfig}
          className="space-y-4 rounded-xl border border-slate-800 bg-surface-900 p-5"
        >
          <h2 className="text-base font-semibold text-slate-100">Reward & Anti-Abuse Limits</h2>
          <div className="grid grid-cols-2 gap-3 text-xs text-slate-400">
            <label>
              Referrer Bonus (Coins)
              <input
                type="number"
                min={0}
                value={config.referrerBonusCoins}
                onChange={(e) => setConfig({ ...config, referrerBonusCoins: e.target.value })}
                className="mt-1 w-full rounded border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
            <label>
              Referred User Bonus
              <input
                type="number"
                min={0}
                value={config.referredBonusCoins}
                onChange={(e) => setConfig({ ...config, referredBonusCoins: e.target.value })}
                className="mt-1 w-full rounded border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
            <label>
              Daily Check-in Reward
              <input
                type="number"
                min={0}
                value={config.dailyCheckinCoins}
                onChange={(e) => setConfig({ ...config, dailyCheckinCoins: e.target.value })}
                className="mt-1 w-full rounded border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
            <label>
              Profile Completion Bonus
              <input
                type="number"
                min={0}
                value={config.profileCompletionCoins}
                onChange={(e) => setConfig({ ...config, profileCompletionCoins: e.target.value })}
                className="mt-1 w-full rounded border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
            <label className="col-span-2">
              Max Referrals Per User Per Day
              <input
                type="number"
                min={1}
                value={config.maxReferralsPerDay}
                onChange={(e) => setConfig({ ...config, maxReferralsPerDay: e.target.value })}
                className="mt-1 w-full rounded border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Reward Config'}
          </button>
        </form>

        <div className="rounded-xl border border-slate-800 bg-surface-900 p-5">
          <h2 className="mb-3 text-base font-semibold text-slate-100">
            Top Referrers (Abuse Monitoring)
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400 uppercase">
                <tr>
                  <th className="py-2">TG ID</th>
                  <th className="py-2">Code</th>
                  <th className="py-2">Invited / Rewarded</th>
                  <th className="py-2">Coins</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {(initialSummary.topReferrers || []).length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-slate-500">
                      No referral leaders yet.
                    </td>
                  </tr>
                ) : (
                  initialSummary.topReferrers.map((r) => (
                    <tr key={r.referrerId}>
                      <td className="py-2 text-slate-200">{r.telegramId || '—'}</td>
                      <td className="py-2 font-mono text-indigo-300">{r.referralCode}</td>
                      <td className="py-2 text-slate-300">
                        {r.totalReferred} / {r.rewarded}
                      </td>
                      <td className="py-2 text-amber-300">{r.totalCoins}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="overflow-x-auto rounded-xl border border-slate-800 bg-surface-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-800 bg-surface-950/60 text-xs uppercase text-slate-400">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Referrer</th>
              <th className="px-4 py-3">Referred User</th>
              <th className="px-4 py-3">Code Used</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Coins</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {(initialReferrals.items || []).length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                  No referrals recorded yet.
                </td>
              </tr>
            ) : (
              initialReferrals.items.map((ref) => (
                <tr key={ref._id}>
                  <td className="px-4 py-3 text-xs text-slate-400">
                    {new Date(ref.createdAt).toISOString().slice(0, 10)}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-200">
                    TG {ref.referrerId?.telegramId}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-300">
                    TG {ref.referredUserId?.telegramId}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-indigo-300">
                    {ref.referralCodeUsed}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={ref.status} />
                  </td>
                  <td className="px-4 py-3 text-amber-300">{ref.rewardCoins}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
