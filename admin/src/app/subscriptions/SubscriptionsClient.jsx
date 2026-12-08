'use client';

import { useState } from 'react';
import { apiRequest } from '@/lib/clientApi';
import { StatusBadge } from '@/components/StatusBadge';
import { useToast } from '@/components/ToastProvider';

export function SubscriptionsClient({ initialPlans, initialSubscriptions }) {
  const { notify } = useToast();
  const [plans, setPlans] = useState(initialPlans || []);
  const [subscriptions, setSubscriptions] = useState(initialSubscriptions.items || []);
  const [statusFilter, setStatusFilter] = useState('');

  const [form, setForm] = useState({
    id: null,
    name: '',
    slug: '',
    durationDays: 30,
    priceCoins: 200,
    priceFiat: 9.99,
    extraDiscoveryLimit: 100,
    dailyMatchLimit: 50,
    advancedFilters: true,
    vipBadge: true,
    priorityVisibility: true,
    description: '',
    isActive: true,
  });

  async function reload(filterStatus = statusFilter) {
    const q = filterStatus ? `?status=${filterStatus}` : '';
    const [p, s] = await Promise.all([
      apiRequest('/admin/subscriptions/plans'),
      apiRequest(`/admin/subscriptions${q}`),
    ]);
    setPlans(p);
    setSubscriptions(s.items || []);
  }

  async function handlePlanSubmit(e) {
    e.preventDefault();
    try {
      const payload = {
        name: form.name,
        ...(form.id ? {} : { slug: form.slug }),
        durationDays: Number(form.durationDays),
        priceCoins: Number(form.priceCoins),
        priceFiat: Number(form.priceFiat),
        benefits: {
          extraDiscoveryLimit: Number(form.extraDiscoveryLimit),
          dailyMatchLimit: Number(form.dailyMatchLimit),
          advancedFilters: form.advancedFilters,
          vipBadge: form.vipBadge,
          priorityVisibility: form.priorityVisibility,
        },
        description: form.description,
        isActive: form.isActive,
      };

      if (form.id) {
        await apiRequest(`/admin/subscriptions/plans/${form.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        notify('VIP plan updated');
      } else {
        await apiRequest('/admin/subscriptions/plans', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        notify('VIP plan created');
      }

      setForm({
        id: null,
        name: '',
        slug: '',
        durationDays: 30,
        priceCoins: 200,
        priceFiat: 9.99,
        extraDiscoveryLimit: 100,
        dailyMatchLimit: 50,
        advancedFilters: true,
        vipBadge: true,
        priorityVisibility: true,
        description: '',
        isActive: true,
      });
      await reload();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function updateSubStatus(id, nextStatus) {
    try {
      await apiRequest(`/admin/subscriptions/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      notify(`Subscription marked ${nextStatus}`);
      await reload();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div className="space-y-8">
      <section className="grid gap-6 lg:grid-cols-3">
        <form
          onSubmit={handlePlanSubmit}
          className="space-y-3 rounded-xl border border-slate-800 bg-surface-900 p-5"
        >
          <h2 className="text-base font-semibold text-slate-100">
            {form.id ? 'Edit VIP Plan' : 'Create VIP Plan'}
          </h2>
          <input
            type="text"
            required
            placeholder="Plan name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
          />
          {!form.id && (
            <input
              type="text"
              required
              placeholder="Slug (e.g. vip-yearly)"
              value={form.slug}
              onChange={(e) => setForm({ ...form, slug: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
            />
          )}
          <div className="grid grid-cols-3 gap-2 text-xs text-slate-400">
            <label>
              Days
              <input
                type="number"
                min={1}
                value={form.durationDays}
                onChange={(e) => setForm({ ...form, durationDays: e.target.value })}
                className="mt-1 w-full rounded border border-slate-700 bg-surface-950 px-2 py-1.5 text-sm text-slate-100"
              />
            </label>
            <label>
              Coins
              <input
                type="number"
                min={0}
                value={form.priceCoins}
                onChange={(e) => setForm({ ...form, priceCoins: e.target.value })}
                className="mt-1 w-full rounded border border-slate-700 bg-surface-950 px-2 py-1.5 text-sm text-slate-100"
              />
            </label>
            <label>
              Fiat ($)
              <input
                type="number"
                step="0.01"
                min={0}
                value={form.priceFiat}
                onChange={(e) => setForm({ ...form, priceFiat: e.target.value })}
                className="mt-1 w-full rounded border border-slate-700 bg-surface-950 px-2 py-1.5 text-sm text-slate-100"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs text-slate-400">
            <label>
              Discovery Limit
              <input
                type="number"
                value={form.extraDiscoveryLimit}
                onChange={(e) => setForm({ ...form, extraDiscoveryLimit: e.target.value })}
                className="mt-1 w-full rounded border border-slate-700 bg-surface-950 px-2 py-1.5 text-sm text-slate-100"
              />
            </label>
            <label>
              Daily Matches
              <input
                type="number"
                value={form.dailyMatchLimit}
                onChange={(e) => setForm({ ...form, dailyMatchLimit: e.target.value })}
                className="mt-1 w-full rounded border border-slate-700 bg-surface-950 px-2 py-1.5 text-sm text-slate-100"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-3 text-xs text-slate-300">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={form.advancedFilters}
                onChange={(e) => setForm({ ...form, advancedFilters: e.target.checked })}
              />
              Advanced Filters
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={form.vipBadge}
                onChange={(e) => setForm({ ...form, vipBadge: e.target.checked })}
              />
              VIP Badge
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              />
              Active
            </label>
          </div>
          <button
            type="submit"
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
          >
            {form.id ? 'Update Plan' : 'Create Plan'}
          </button>
        </form>

        <div className="lg:col-span-2 overflow-x-auto rounded-xl border border-slate-800 bg-surface-900">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 bg-surface-950/60 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Plan</th>
                <th className="px-4 py-3">Duration</th>
                <th className="px-4 py-3">Price</th>
                <th className="px-4 py-3">Benefits</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {plans.map((p) => (
                <tr key={p._id}>
                  <td className="px-4 py-3 font-medium text-slate-100">{p.name}</td>
                  <td className="px-4 py-3 text-slate-300">{p.durationDays}d</td>
                  <td className="px-4 py-3 text-amber-300">
                    {p.priceCoins} coins / ${p.priceFiat}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-400">
                    Discovery: {p.benefits?.extraDiscoveryLimit ?? 0}, Filters:{' '}
                    {p.benefits?.advancedFilters ? 'Yes' : 'No'}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={p.isActive ? 'active' : 'inactive'} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        setForm({
                          id: p._id,
                          name: p.name,
                          slug: p.slug,
                          durationDays: p.durationDays,
                          priceCoins: p.priceCoins,
                          priceFiat: p.priceFiat,
                          extraDiscoveryLimit: p.benefits?.extraDiscoveryLimit ?? 100,
                          dailyMatchLimit: p.benefits?.dailyMatchLimit ?? 50,
                          advancedFilters: p.benefits?.advancedFilters !== false,
                          vipBadge: p.benefits?.vipBadge !== false,
                          priorityVisibility: p.benefits?.priorityVisibility !== false,
                          description: p.description || '',
                          isActive: p.isActive,
                        })
                      }
                      className="rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-200"
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-slate-800 bg-surface-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-100">Member Subscriptions</h2>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              reload(e.target.value);
            }}
            className="rounded-lg border border-slate-700 bg-surface-950 px-3 py-1.5 text-sm text-slate-200"
          >
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="expired">Expired</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-3 py-2">User TG</th>
                <th className="px-3 py-2">Plan</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Expires</th>
                <th className="px-3 py-2 text-right">Manage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {subscriptions.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-slate-400">
                    No subscriptions found.
                  </td>
                </tr>
              ) : (
                subscriptions.map((s) => (
                  <tr key={s._id}>
                    <td className="px-3 py-2 text-slate-200">{s.userId?.telegramId || '—'}</td>
                    <td className="px-3 py-2 text-slate-300">{s.planId?.name || 'VIP'}</td>
                    <td className="px-3 py-2">
                      <StatusBadge status={s.status} />
                    </td>
                    <td className="px-3 py-2 text-xs text-slate-400">
                      {new Date(s.expiresAt).toISOString().slice(0, 10)}
                    </td>
                    <td className="px-3 py-2 text-right space-x-2">
                      {s.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => updateSubStatus(s._id, 'cancelled')}
                          className="rounded border border-rose-500/30 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-500/10"
                        >
                          Cancel
                        </button>
                      )}
                      {s.status !== 'active' && (
                        <button
                          type="button"
                          onClick={() => updateSubStatus(s._id, 'active')}
                          className="rounded border border-emerald-500/30 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-500/10"
                        >
                          Activate
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
