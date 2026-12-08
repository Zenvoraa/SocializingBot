'use client';

import { useState } from 'react';
import { apiRequest } from '@/lib/clientApi';
import { StatusBadge } from '@/components/StatusBadge';
import { useToast } from '@/components/ToastProvider';

export function CoinsClient({ initialPackages, initialPricing, initialTransactions }) {
  const { notify } = useToast();
  const [packages, setPackages] = useState(initialPackages || []);
  const [pricing, setPricing] = useState(initialPricing || []);
  const [transactions] = useState(initialTransactions || []);

  const [form, setForm] = useState({
    id: null,
    name: '',
    slug: '',
    coins: 100,
    bonusCoins: 0,
    priceFiat: 4.99,
    description: '',
    isActive: true,
    sortOrder: 0,
  });
  const [savingPkg, setSavingPkg] = useState(false);

  async function reloadData() {
    const [p, pr] = await Promise.all([
      apiRequest('/admin/coins/packages'),
      apiRequest('/admin/coins/pricing'),
    ]);
    setPackages(p);
    setPricing(pr);
  }

  async function handlePackageSubmit(e) {
    e.preventDefault();
    setSavingPkg(true);
    try {
      if (form.id) {
        await apiRequest(`/admin/coins/packages/${form.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: form.name,
            coins: Number(form.coins),
            bonusCoins: Number(form.bonusCoins),
            priceFiat: Number(form.priceFiat),
            description: form.description,
            isActive: form.isActive,
            sortOrder: Number(form.sortOrder),
          }),
        });
        notify('Coin package updated');
      } else {
        await apiRequest('/admin/coins/packages', {
          method: 'POST',
          body: JSON.stringify({
            name: form.name,
            slug: form.slug,
            coins: Number(form.coins),
            bonusCoins: Number(form.bonusCoins),
            priceFiat: Number(form.priceFiat),
            description: form.description,
            isActive: form.isActive,
            sortOrder: Number(form.sortOrder),
          }),
        });
        notify('Coin package created');
      }
      setForm({
        id: null,
        name: '',
        slug: '',
        coins: 100,
        bonusCoins: 0,
        priceFiat: 4.99,
        description: '',
        isActive: true,
        sortOrder: 0,
      });
      await reloadData();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSavingPkg(false);
    }
  }

  async function togglePackageActive(pkg) {
    try {
      if (pkg.isActive) {
        await apiRequest(`/admin/coins/packages/${pkg._id}`, { method: 'DELETE' });
        notify('Package deactivated');
      } else {
        await apiRequest(`/admin/coins/packages/${pkg._id}`, {
          method: 'PATCH',
          body: JSON.stringify({ isActive: true }),
        });
        notify('Package activated');
      }
      await reloadData();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function savePricingRow(item, newCost, newActive) {
    try {
      await apiRequest('/admin/coins/pricing', {
        method: 'PUT',
        body: JSON.stringify({
          actionKey: item.actionKey,
          label: item.label,
          coinCost: Number(newCost),
          isActive: Boolean(newActive),
          description: item.description || '',
        }),
      });
      notify(`Updated pricing for ${item.label}`);
      await reloadData();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div className="space-y-8">
      <section className="grid gap-6 lg:grid-cols-3">
        <form
          onSubmit={handlePackageSubmit}
          className="space-y-4 rounded-xl border border-slate-800 bg-surface-900 p-5"
        >
          <h2 className="text-base font-semibold text-slate-100">
            {form.id ? 'Edit Coin Package' : 'Create Coin Package'}
          </h2>
          <label className="block text-xs text-slate-400">
            Package Name
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
            />
          </label>
          {!form.id && (
            <label className="block text-xs text-slate-400">
              Slug
              <input
                type="text"
                required
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                placeholder="e.g. starter-pack"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
          )}
          <div className="grid grid-cols-3 gap-2">
            <label className="text-xs text-slate-400">
              Coins
              <input
                type="number"
                min={1}
                required
                value={form.coins}
                onChange={(e) => setForm({ ...form, coins: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-2 text-sm text-slate-100"
              />
            </label>
            <label className="text-xs text-slate-400">
              Bonus
              <input
                type="number"
                min={0}
                value={form.bonusCoins}
                onChange={(e) => setForm({ ...form, bonusCoins: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-2 text-sm text-slate-100"
              />
            </label>
            <label className="text-xs text-slate-400">
              Price (USD)
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={form.priceFiat}
                onChange={(e) => setForm({ ...form, priceFiat: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-2 text-sm text-slate-100"
              />
            </label>
          </div>
          <label className="block text-xs text-slate-400">
            Description
            <input
              type="text"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
            />
          </label>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={savingPkg}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {savingPkg ? 'Saving...' : form.id ? 'Save Changes' : 'Create Package'}
            </button>
            {form.id && (
              <button
                type="button"
                onClick={() =>
                  setForm({
                    id: null,
                    name: '',
                    slug: '',
                    coins: 100,
                    bonusCoins: 0,
                    priceFiat: 4.99,
                    description: '',
                    isActive: true,
                    sortOrder: 0,
                  })
                }
                className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300"
              >
                Cancel
              </button>
            )}
          </div>
        </form>

        <div className="lg:col-span-2 overflow-x-auto rounded-xl border border-slate-800 bg-surface-900">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 bg-surface-950/60 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Package</th>
                <th className="px-4 py-3">Coins (+Bonus)</th>
                <th className="px-4 py-3">Price</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {packages.map((pkg) => (
                <tr key={pkg._id}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-100">{pkg.name}</div>
                    <div className="text-xs text-slate-500">{pkg.slug}</div>
                  </td>
                  <td className="px-4 py-3 text-amber-300">
                    {pkg.coins} {pkg.bonusCoins ? `(+${pkg.bonusCoins})` : ''}
                  </td>
                  <td className="px-4 py-3 text-emerald-300">
                    ${pkg.priceFiat} {pkg.currency}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={pkg.isActive ? 'active' : 'inactive'} />
                  </td>
                  <td className="px-4 py-3 text-right space-x-2">
                    <button
                      type="button"
                      onClick={() =>
                        setForm({
                          id: pkg._id,
                          name: pkg.name,
                          slug: pkg.slug,
                          coins: pkg.coins,
                          bonusCoins: pkg.bonusCoins || 0,
                          priceFiat: pkg.priceFiat,
                          description: pkg.description || '',
                          isActive: pkg.isActive,
                          sortOrder: pkg.sortOrder || 0,
                        })
                      }
                      className="rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-surface-800"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => togglePackageActive(pkg)}
                      className="rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-surface-800"
                    >
                      {pkg.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-slate-800 bg-surface-900 p-5">
        <h2 className="text-base font-semibold text-slate-100">Feature Coin Costs</h2>
        <p className="mt-1 text-xs text-slate-400">
          Dynamic action pricing used by matching, random chat, and boosts.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {pricing.map((item) => (
            <PricingRow key={item.actionKey} item={item} onSave={savePricingRow} />
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-slate-800 bg-surface-900 p-5">
        <h2 className="mb-3 text-base font-semibold text-slate-100">Recent Coin Transactions</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400 uppercase">
              <tr>
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">User TG</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Coins</th>
                <th className="px-3 py-2">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {transactions.map((tx) => (
                <tr key={tx._id}>
                  <td className="px-3 py-2 text-slate-400">
                    {new Date(tx.createdAt).toISOString().slice(0, 16).replace('T', ' ')}
                  </td>
                  <td className="px-3 py-2 text-slate-200">{tx.userId?.telegramId || '—'}</td>
                  <td className="px-3 py-2 text-indigo-300">{tx.type}</td>
                  <td className="px-3 py-2 text-amber-300">{tx.amount}</td>
                  <td className="px-3 py-2 text-slate-400">{tx.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function PricingRow({ item, onSave }) {
  const [cost, setCost] = useState(item.coinCost);
  const [active, setActive] = useState(item.isActive);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-surface-950/60 p-3.5">
      <div>
        <div className="text-sm font-medium text-slate-100">{item.label}</div>
        <div className="text-xs text-slate-500">{item.actionKey}</div>
      </div>
      <div className="flex items-center gap-2">
        <input
          type="number"
          min={0}
          value={cost}
          onChange={(e) => setCost(e.target.value)}
          className="w-20 rounded border border-slate-700 bg-surface-900 px-2.5 py-1 text-sm text-slate-100"
        />
        <label className="flex items-center gap-1 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
          />
          Active
        </label>
        <button
          type="button"
          onClick={() => onSave(item, cost, active)}
          className="rounded bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-500"
        >
          Save
        </button>
      </div>
    </div>
  );
}
