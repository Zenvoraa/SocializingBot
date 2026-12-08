'use client';

import { useState } from 'react';
import { apiRequest } from '@/lib/clientApi';
import { useToast } from '@/components/ToastProvider';

export function WalletsClient({ initialWallets, initialTransactions }) {
  const { notify } = useToast();
  const [tab, setTab] = useState('wallets');
  const [wallets, setWallets] = useState(initialWallets.items || []);
  const [transactions, setTransactions] = useState(initialTransactions.items || []);

  const [adjustTarget, setAdjustTarget] = useState(null);
  const [currencyType, setCurrencyType] = useState('coin');
  const [delta, setDelta] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function refreshAll() {
    const [w, t] = await Promise.all([
      apiRequest('/admin/wallets?limit=25'),
      apiRequest('/admin/transactions?limit=30'),
    ]);
    setWallets(w.items || []);
    setTransactions(t.items || []);
  }

  async function handleAdjustSubmit(e) {
    e.preventDefault();
    if (!adjustTarget) return;
    setSubmitting(true);
    try {
      const uid = adjustTarget.userId?._id || adjustTarget.userId;
      await apiRequest(`/admin/wallets/${uid}/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          currencyType,
          delta: Number(delta),
          reason,
          idempotencyKey: `admin_adj_${uid}_${Date.now()}`,
        }),
      });
      notify('Wallet adjusted with immutable ledger entry');
      setAdjustTarget(null);
      setDelta('');
      setReason('');
      await refreshAll();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setTab('wallets')}
          className={`rounded-lg px-4 py-2 text-sm font-medium ${
            tab === 'wallets'
              ? 'bg-indigo-600 text-white'
              : 'border border-slate-800 bg-surface-900 text-slate-300'
          }`}
        >
          User Wallets ({wallets.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('ledger')}
          className={`rounded-lg px-4 py-2 text-sm font-medium ${
            tab === 'ledger'
              ? 'bg-indigo-600 text-white'
              : 'border border-slate-800 bg-surface-900 text-slate-300'
          }`}
        >
          Financial Audit Ledger ({transactions.length})
        </button>
      </div>

      {adjustTarget && (
        <form
          onSubmit={handleAdjustSubmit}
          className="rounded-xl border border-indigo-500/40 bg-surface-900 p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-100">
              Authorized Manual Adjustment — TG {adjustTarget.userId?.telegramId}
            </h2>
            <button
              type="button"
              onClick={() => setAdjustTarget(null)}
              className="text-xs text-slate-400 hover:text-slate-200"
            >
              Cancel
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="text-xs text-slate-400">
              Currency
              <select
                value={currencyType}
                onChange={(e) => setCurrencyType(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
              >
                <option value="coin">Coins</option>
                <option value="fiat">Fiat (USD)</option>
              </select>
            </label>
            <label className="text-xs text-slate-400">
              Delta (+ credit / - debit)
              <input
                type="number"
                step={currencyType === 'coin' ? '1' : '0.01'}
                required
                value={delta}
                onChange={(e) => setDelta(e.target.value)}
                placeholder="e.g. 50 or -10"
                className="mt-1 block w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
            <label className="text-xs text-slate-400">
              Mandatory Reason
              <input
                type="text"
                required
                minLength={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Compensation for support ticket #42"
                className="mt-1 block w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {submitting ? 'Applying...' : 'Commit Ledger Adjustment'}
          </button>
        </form>
      )}

      {tab === 'wallets' ? (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-surface-900">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 bg-surface-950/60 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Coin Balance</th>
                <th className="px-4 py-3">Fiat Balance</th>
                <th className="px-4 py-3">Purchased / Spent</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {wallets.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    No wallets found.
                  </td>
                </tr>
              ) : (
                wallets.map((w) => (
                  <tr key={w._id} className="hover:bg-surface-800/40">
                    <td className="px-4 py-3 text-xs">
                      <div className="font-medium text-slate-100">
                        {w.userId?.firstName || w.userId?.telegramId || 'User'}
                      </div>
                      <div className="text-slate-500">TG: {w.userId?.telegramId}</div>
                    </td>
                    <td className="px-4 py-3 font-semibold text-amber-300">{w.coinBalance}</td>
                    <td className="px-4 py-3 font-semibold text-emerald-300">
                      {Number(w.fiatBalance).toFixed(2)} {w.currency}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-400">
                      +{w.totalPurchasedCoins} / -{w.totalSpentCoins}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setAdjustTarget(w)}
                        className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-surface-800"
                      >
                        Adjust Balance
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-surface-900">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-surface-950/60 uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Before → After</th>
                <th className="px-4 py-3">Actor / Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {transactions.map((tx) => (
                <tr key={tx._id} className="hover:bg-surface-800/40">
                  <td className="px-4 py-3 text-slate-400">
                    {new Date(tx.createdAt).toISOString().slice(0, 16).replace('T', ' ')}
                  </td>
                  <td className="px-4 py-3 text-slate-200">{tx.userId?.telegramId || '—'}</td>
                  <td className="px-4 py-3 text-indigo-300">{tx.type}</td>
                  <td className="px-4 py-3 font-medium text-slate-100">
                    {tx.amount} {tx.currencyType}
                  </td>
                  <td className="px-4 py-3 text-slate-300">
                    {tx.balanceBefore} → {tx.balanceAfter}
                  </td>
                  <td className="px-4 py-3 text-slate-400">
                    {tx.performedBy ? `[${tx.performedBy.email}] ` : ''}
                    {tx.description}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
