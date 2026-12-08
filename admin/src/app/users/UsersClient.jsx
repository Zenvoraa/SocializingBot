'use client';

import { useState } from 'react';
import { Search, Eye, ShieldCheck, Ban, RotateCcw } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import { StatusBadge } from '@/components/StatusBadge';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useToast } from '@/components/ToastProvider';

export function UsersClient({ initialData }) {
  const { notify } = useToast();
  const [users, setUsers] = useState(initialData.items || []);
  const [pagination, setPagination] = useState(initialData.pagination || { page: 1, totalPages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [accountStatus, setAccountStatus] = useState('');
  const [verificationStatus, setVerificationStatus] = useState('');
  const [loading, setLoading] = useState(false);

  const [selectedDetail, setSelectedDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [confirmState, setConfirmState] = useState({ open: false, action: null, user: null });
  const [actionLoading, setActionLoading] = useState(false);

  async function loadUsers(page = 1, overrides = {}) {
    setLoading(true);
    try {
      const q = new URLSearchParams({ page: String(page), limit: '15' });
      const s = overrides.search !== undefined ? overrides.search : search;
      const a = overrides.accountStatus !== undefined ? overrides.accountStatus : accountStatus;
      const v = overrides.verificationStatus !== undefined ? overrides.verificationStatus : verificationStatus;
      if (s.trim()) q.set('search', s.trim());
      if (a) q.set('accountStatus', a);
      if (v) q.set('verificationStatus', v);

      const data = await apiRequest(`/admin/users?${q.toString()}`);
      setUsers(data.items || []);
      setPagination(data.pagination || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  async function openDetail(userId) {
    setDetailLoading(true);
    setSelectedDetail(null);
    try {
      const detail = await apiRequest(`/admin/users/${userId}`);
      setSelectedDetail(detail);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setDetailLoading(false);
    }
  }

  async function executeConfirm(reason) {
    if (!confirmState.user) return;
    setActionLoading(true);
    try {
      const uid = confirmState.user._id;
      if (confirmState.action === 'suspend') {
        await apiRequest(`/admin/users/${uid}/suspend`, {
          method: 'POST',
          body: JSON.stringify({ reason, days: 7 }),
        });
        notify('User suspended for 7 days');
      } else if (confirmState.action === 'restore') {
        await apiRequest(`/admin/users/${uid}/restore`, {
          method: 'POST',
          body: JSON.stringify({ reason: reason || 'Restored by administrator' }),
        });
        notify('User account restored');
      } else if (confirmState.action === 'verify') {
        await apiRequest(`/admin/users/${uid}/verify`, {
          method: 'POST',
          body: JSON.stringify({ verified: true, reason: reason || 'Verified by administrator' }),
        });
        notify('User adult verification approved');
      }
      setConfirmState({ open: false, action: null, user: null });
      await loadUsers(pagination.page);
      if (selectedDetail?.user?._id === uid) {
        await openDetail(uid);
      }
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          loadUsers(1);
        }}
        className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-surface-900 p-4"
      >
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Telegram ID, username, name, referral code..."
            className="w-full rounded-lg border border-slate-700 bg-surface-950 py-2 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <select
          value={accountStatus}
          onChange={(e) => {
            setAccountStatus(e.target.value);
            loadUsers(1, { accountStatus: e.target.value });
          }}
          className="rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-200 focus:border-indigo-500 focus:outline-none"
        >
          <option value="">All Account Statuses</option>
          <option value="active">Active</option>
          <option value="pending_verification">Pending Verification</option>
          <option value="paused">Paused</option>
          <option value="suspended">Suspended</option>
          <option value="banned">Banned</option>
          <option value="deleted">Deleted</option>
        </select>

        <select
          value={verificationStatus}
          onChange={(e) => {
            setVerificationStatus(e.target.value);
            loadUsers(1, { verificationStatus: e.target.value });
          }}
          className="rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-200 focus:border-indigo-500 focus:outline-none"
        >
          <option value="">All Verifications</option>
          <option value="verified">Verified</option>
          <option value="pending">Pending</option>
          <option value="unverified">Unverified</option>
          <option value="rejected">Rejected</option>
        </select>

        <button
          type="submit"
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
        >
          Search
        </button>
      </form>

      <div className="overflow-hidden rounded-xl border border-slate-800 bg-surface-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 bg-surface-950/60 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Telegram ID</th>
                <th className="px-4 py-3">Account</th>
                <th className="px-4 py-3">18+ Verification</th>
                <th className="px-4 py-3">VIP</th>
                <th className="px-4 py-3">Joined</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Loading users...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    No users match the current filter.
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u._id} className="hover:bg-surface-800/40">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-100">
                        {u.firstName || u.username || 'Unnamed'}
                      </div>
                      <div className="text-xs text-slate-500">
                        {u.username ? `@${u.username}` : 'No username'} • Ref: {u.referralCode || '—'}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-300">{u.telegramId}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={u.accountStatus} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={u.verificationStatus} />
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {u.isVip ? (
                        <span className="rounded bg-amber-500/15 px-2 py-0.5 font-medium text-amber-300">
                          VIP
                        </span>
                      ) : (
                        <span className="text-slate-500">Standard</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-400">
                      {new Date(u.createdAt).toISOString().slice(0, 10)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openDetail(u._id)}
                          title="Inspect user details"
                          className="rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-surface-800"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        {u.verificationStatus !== 'verified' && (
                          <button
                            type="button"
                            onClick={() => setConfirmState({ open: true, action: 'verify', user: u })}
                            title="Approve 18+ verification"
                            className="rounded-lg border border-emerald-500/30 p-1.5 text-emerald-300 hover:bg-emerald-500/10"
                          >
                            <ShieldCheck className="h-4 w-4" />
                          </button>
                        )}
                        {u.accountStatus === 'suspended' || u.accountStatus === 'banned' ? (
                          <button
                            type="button"
                            onClick={() => setConfirmState({ open: true, action: 'restore', user: u })}
                            title="Restore user"
                            className="rounded-lg border border-sky-500/30 p-1.5 text-sky-300 hover:bg-sky-500/10"
                          >
                            <RotateCcw className="h-4 w-4" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmState({ open: true, action: 'suspend', user: u })}
                            title="Suspend user"
                            className="rounded-lg border border-rose-500/30 p-1.5 text-rose-300 hover:bg-rose-500/10"
                          >
                            <Ban className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-slate-800 px-4 py-3 text-xs text-slate-400">
          <span>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} users)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!pagination.hasPrevPage || loading}
              onClick={() => loadUsers(pagination.page - 1)}
              className="rounded border border-slate-700 px-3 py-1 hover:bg-surface-800 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={!pagination.hasNextPage || loading}
              onClick={() => loadUsers(pagination.page + 1)}
              className="rounded border border-slate-700 px-3 py-1 hover:bg-surface-800 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {(detailLoading || selectedDetail) && (
        <section className="rounded-xl border border-slate-800 bg-surface-900 p-6">
          {detailLoading ? (
            <p className="text-sm text-slate-400">Loading user detail...</p>
          ) : (
            <div className="space-y-6">
              <div className="flex items-start justify-between border-b border-slate-800 pb-4">
                <div>
                  <h2 className="text-lg font-semibold text-slate-100">
                    {selectedDetail.profile?.displayName || selectedDetail.user.firstName || 'User Detail'}
                  </h2>
                  <p className="text-xs text-slate-400">
                    Telegram ID: {selectedDetail.user.telegramId} • ID: {selectedDetail.user._id}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDetail(null)}
                  className="rounded-lg border border-slate-700 px-3 py-1 text-xs text-slate-300 hover:bg-surface-800"
                >
                  Close
                </button>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                <div className="rounded-lg border border-slate-800 bg-surface-950/60 p-4 text-sm">
                  <h3 className="text-xs font-semibold uppercase text-slate-400">Profile</h3>
                  {selectedDetail.profile ? (
                    <div className="mt-2 space-y-1 text-slate-300">
                      <p>Age / Gender: {selectedDetail.profile.age} / {selectedDetail.profile.gender}</p>
                      <p>City: {selectedDetail.profile.city}</p>
                      <p>Completion: {selectedDetail.profile.completionPercentage}%</p>
                      <p className="text-xs text-slate-400">{selectedDetail.profile.bio}</p>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">Profile not created yet.</p>
                  )}
                </div>

                <div className="rounded-lg border border-slate-800 bg-surface-950/60 p-4 text-sm">
                  <h3 className="text-xs font-semibold uppercase text-slate-400">Wallet</h3>
                  <div className="mt-2 space-y-1 text-slate-300">
                    <p>Coins: <strong>{selectedDetail.wallet?.coinBalance ?? 0}</strong></p>
                    <p>Fiat: <strong>{Number(selectedDetail.wallet?.fiatBalance ?? 0).toFixed(2)} {selectedDetail.wallet?.currency || 'USD'}</strong></p>
                    <p>Purchased: {selectedDetail.wallet?.totalPurchasedCoins ?? 0}</p>
                    <p>Spent: {selectedDetail.wallet?.totalSpentCoins ?? 0}</p>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-800 bg-surface-950/60 p-4 text-sm">
                  <h3 className="text-xs font-semibold uppercase text-slate-400">Reports Against User</h3>
                  <div className="mt-2 space-y-1 text-xs text-slate-300">
                    {selectedDetail.reportsAgainst?.length ? (
                      selectedDetail.reportsAgainst.map((r) => (
                        <div key={r._id} className="flex items-center justify-between">
                          <span>{r.reason}</span>
                          <StatusBadge status={r.status} />
                        </div>
                      ))
                    ) : (
                      <p className="text-slate-500">No reports filed.</p>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase text-slate-400">
                  Recent Transactions
                </h3>
                {selectedDetail.transactions?.length ? (
                  <div className="overflow-x-auto rounded-lg border border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-surface-950 text-slate-400">
                        <tr>
                          <th className="px-3 py-2">Date</th>
                          <th className="px-3 py-2">Type</th>
                          <th className="px-3 py-2">Amount</th>
                          <th className="px-3 py-2">Balance After</th>
                          <th className="px-3 py-2">Description</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {selectedDetail.transactions.map((tx) => (
                          <tr key={tx._id}>
                            <td className="px-3 py-2 text-slate-400">
                              {new Date(tx.createdAt).toISOString().slice(0, 16).replace('T', ' ')}
                            </td>
                            <td className="px-3 py-2 text-slate-200">{tx.type}</td>
                            <td className="px-3 py-2 text-slate-200">
                              {tx.amount} {tx.currencyType}
                            </td>
                            <td className="px-3 py-2 text-slate-300">{tx.balanceAfter}</td>
                            <td className="px-3 py-2 text-slate-400">{tx.description}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">No transactions yet.</p>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      <ConfirmDialog
        open={confirmState.open}
        title={
          confirmState.action === 'suspend'
            ? 'Suspend User Account'
            : confirmState.action === 'restore'
              ? 'Restore User Account'
              : 'Approve Adult Verification'
        }
        description={
          confirmState.action === 'suspend'
            ? `Suspend Telegram ID ${confirmState.user?.telegramId} for 7 days?`
            : confirmState.action === 'restore'
              ? `Restore account access for Telegram ID ${confirmState.user?.telegramId}?`
              : `Mark Telegram ID ${confirmState.user?.telegramId} as 18+ verified?`
        }
        confirmLabel={
          confirmState.action === 'suspend'
            ? 'Suspend User'
            : confirmState.action === 'restore'
              ? 'Restore Account'
              : 'Verify User'
        }
        confirmVariant={confirmState.action === 'suspend' ? 'danger' : 'primary'}
        requireReason={confirmState.action === 'suspend'}
        loading={actionLoading}
        onCancel={() => setConfirmState({ open: false, action: null, user: null })}
        onConfirm={executeConfirm}
      />
    </div>
  );
}
