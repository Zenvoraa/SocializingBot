'use client';

import { useState } from 'react';
import { Check, X, Eye } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import { StatusBadge } from '@/components/StatusBadge';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useToast } from '@/components/ToastProvider';

export function PaymentsClient({ initialData, initialStatus = '' }) {
  const { notify } = useToast();
  const [payments, setPayments] = useState(initialData.items || []);
  const [pagination, setPagination] = useState(initialData.pagination || { page: 1, totalPages: 1, total: 0 });
  const [status, setStatus] = useState(initialStatus);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [loading, setLoading] = useState(false);

  const [selectedPayment, setSelectedPayment] = useState(null);
  const [confirmState, setConfirmState] = useState({ open: false, action: null, payment: null });
  const [actionLoading, setActionLoading] = useState(false);

  async function loadPayments(page = 1, overrides = {}) {
    setLoading(true);
    try {
      const q = new URLSearchParams({ page: String(page), limit: '15' });
      const st = overrides.status !== undefined ? overrides.status : status;
      const sd = overrides.startDate !== undefined ? overrides.startDate : startDate;
      const ed = overrides.endDate !== undefined ? overrides.endDate : endDate;
      if (st) q.set('status', st);
      if (sd) q.set('startDate', sd);
      if (ed) q.set('endDate', ed);

      const data = await apiRequest(`/admin/payments?${q.toString()}`);
      setPayments(data.items || []);
      setPagination(data.pagination || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirm(reason) {
    if (!confirmState.payment) return;
    setActionLoading(true);
    try {
      const pid = confirmState.payment._id;
      if (confirmState.action === 'approve') {
        await apiRequest(`/admin/payments/${pid}/approve`, {
          method: 'POST',
          body: JSON.stringify({ adminNotes: reason || 'Bank transfer verified' }),
        });
        notify('Payment approved and wallet credited once');
      } else {
        await apiRequest(`/admin/payments/${pid}/reject`, {
          method: 'POST',
          body: JSON.stringify({ rejectionReason: reason }),
        });
        notify('Payment rejected');
      }
      setConfirmState({ open: false, action: null, payment: null });
      setSelectedPayment(null);
      await loadPayments(pagination.page);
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
          loadPayments(1);
        }}
        className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-800 bg-surface-900 p-4"
      >
        <label className="text-xs text-slate-400">
          Status
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              loadPayments(1, { status: e.target.value });
            }}
            className="mt-1 block rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-200"
          >
            <option value="">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </label>

        <label className="text-xs text-slate-400">
          From
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="mt-1 block rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-200"
          />
        </label>

        <label className="text-xs text-slate-400">
          To
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="mt-1 block rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-200"
          />
        </label>

        <button
          type="submit"
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
        >
          Apply Filters
        </button>
      </form>

      <div className="overflow-hidden rounded-xl border border-slate-800 bg-surface-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 bg-surface-950/60 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Amount / Coins</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Submitted</th>
                <th className="px-4 py-3 text-right">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Loading payments...
                  </td>
                </tr>
              ) : payments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    No payment requests found.
                  </td>
                </tr>
              ) : (
                payments.map((p) => (
                  <tr key={p._id} className="hover:bg-surface-800/40">
                    <td className="px-4 py-3 font-mono text-xs text-slate-200">
                      {p.referenceNumber}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-300">
                      {p.userId?.firstName || p.userId?.telegramId || 'User'}
                      <div className="text-slate-500">TG: {p.userId?.telegramId}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-100">
                        {p.amountFiat} {p.currency}
                      </div>
                      <div className="text-xs text-amber-300">
                        {p.coinsToCredit > 0 ? `+${p.coinsToCredit} coins` : 'Fiat credit'}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-400">
                      {new Date(p.createdAt).toISOString().slice(0, 16).replace('T', ' ')}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedPayment(p)}
                          title="Review payment evidence"
                          className="rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-surface-800"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        {p.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmState({ open: true, action: 'approve', payment: p })
                              }
                              title="Approve payment"
                              className="rounded-lg border border-emerald-500/30 p-1.5 text-emerald-300 hover:bg-emerald-500/10"
                            >
                              <Check className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmState({ open: true, action: 'reject', payment: p })
                              }
                              title="Reject payment"
                              className="rounded-lg border border-rose-500/30 p-1.5 text-rose-300 hover:bg-rose-500/10"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </>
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
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} records)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!pagination.hasPrevPage || loading}
              onClick={() => loadPayments(pagination.page - 1)}
              className="rounded border border-slate-700 px-3 py-1 hover:bg-surface-800 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={!pagination.hasNextPage || loading}
              onClick={() => loadPayments(pagination.page + 1)}
              className="rounded border border-slate-700 px-3 py-1 hover:bg-surface-800 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {selectedPayment && (
        <section className="rounded-xl border border-slate-800 bg-surface-900 p-6">
          <div className="flex items-start justify-between border-b border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-100">
                Payment Evidence Review — {selectedPayment.referenceNumber}
              </h2>
              <p className="text-xs text-slate-400">
                Submitted by TG {selectedPayment.userId?.telegramId} • Status: {selectedPayment.status}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedPayment(null)}
              className="rounded-lg border border-slate-700 px-3 py-1 text-xs text-slate-300"
            >
              Close
            </button>
          </div>

          <div className="mt-4 grid gap-4 text-sm md:grid-cols-2">
            <div className="space-y-1.5 text-slate-300">
              <p>Amount: <strong>{selectedPayment.amountFiat} {selectedPayment.currency}</strong></p>
              <p>Coins to Credit: <strong>{selectedPayment.coinsToCredit}</strong></p>
              <p>Package: {selectedPayment.packageId?.name || 'Custom'}</p>
              <p>Bank Name: {selectedPayment.bankName || '—'}</p>
              <p>Sender Name: {selectedPayment.senderAccountName || '—'}</p>
            </div>
            <div className="space-y-1.5 text-slate-300">
              <p>Proof File ID: <code className="text-xs text-indigo-300">{selectedPayment.proofFileId || 'None'}</code></p>
              <p>Proof URL: {selectedPayment.proofUrl || 'None'}</p>
              <p>Proof SHA-256: <code className="text-xs text-slate-400">{selectedPayment.proofHash || '—'}</code></p>
              <p>Reviewed By: {selectedDetailLabel(selectedPayment)}</p>
              {selectedPayment.rejectionReason && (
                <p className="text-rose-300">Rejection Reason: {selectedPayment.rejectionReason}</p>
              )}
            </div>
          </div>

          {selectedPayment.status === 'pending' && (
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() =>
                  setConfirmState({ open: true, action: 'approve', payment: selectedPayment })
                }
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500"
              >
                Approve & Credit Once
              </button>
              <button
                type="button"
                onClick={() =>
                  setConfirmState({ open: true, action: 'reject', payment: selectedPayment })
                }
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-500"
              >
                Reject Payment
              </button>
            </div>
          )}
        </section>
      )}

      <ConfirmDialog
        open={confirmState.open}
        title={confirmState.action === 'approve' ? 'Approve Bank Transfer' : 'Reject Bank Transfer'}
        description={
          confirmState.action === 'approve'
            ? `Confirm bank receipt for ${confirmState.payment?.referenceNumber}? This credits ${confirmState.payment?.coinsToCredit || confirmState.payment?.amountFiat} atomically.`
            : `Reject payment ${confirmState.payment?.referenceNumber}?`
        }
        confirmLabel={confirmState.action === 'approve' ? 'Approve Payment' : 'Reject Payment'}
        confirmVariant={confirmState.action === 'reject' ? 'danger' : 'primary'}
        requireReason={confirmState.action === 'reject'}
        reasonLabel="Rejection Reason"
        loading={actionLoading}
        onCancel={() => setConfirmState({ open: false, action: null, payment: null })}
        onConfirm={handleConfirm}
      />
    </div>
  );
}

function selectedDetailLabel(payment) {
  if (!payment.reviewedBy) return 'Not yet reviewed';
  return `${payment.reviewedBy.name} (${payment.reviewedBy.email})`;
}
