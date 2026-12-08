'use client';

import { useState } from 'react';
import { apiRequest } from '@/lib/clientApi';
import { StatusBadge } from '@/components/StatusBadge';
import { useToast } from '@/components/ToastProvider';

export function ModerationClient({ initialReports, initialBlocks, initialAuditLogs }) {
  const { notify } = useToast();
  const [tab, setTab] = useState('reports');
  const [reports, setReports] = useState(initialReports.items || []);
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedReport, setSelectedReport] = useState(null);
  const [resolutionStatus, setResolutionStatus] = useState('resolved');
  const [actionTaken, setActionTaken] = useState('warning');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function loadReports(nextStatus = statusFilter) {
    const q = nextStatus ? `?status=${nextStatus}` : '';
    const data = await apiRequest(`/admin/moderation/reports${q}`);
    setReports(data.items || []);
  }

  async function submitReview(e) {
    e.preventDefault();
    if (!selectedReport) return;
    setSubmitting(true);
    try {
      await apiRequest(`/admin/moderation/reports/${selectedReport._id}/review`, {
        method: 'POST',
        body: JSON.stringify({
          status: resolutionStatus,
          actionTaken,
          resolutionNotes,
          suspendDays: 7,
        }),
      });
      notify('Report reviewed and moderation action logged');
      setSelectedReport(null);
      setResolutionNotes('');
      await loadReports();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('reports')}
          className={`rounded-lg px-4 py-2 text-sm font-medium ${
            tab === 'reports'
              ? 'bg-indigo-600 text-white'
              : 'border border-slate-800 bg-surface-900 text-slate-300'
          }`}
        >
          User Reports ({reports.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('blocks')}
          className={`rounded-lg px-4 py-2 text-sm font-medium ${
            tab === 'blocks'
              ? 'bg-indigo-600 text-white'
              : 'border border-slate-800 bg-surface-900 text-slate-300'
          }`}
        >
          Blocks ({(initialBlocks.items || []).length})
        </button>
        <button
          type="button"
          onClick={() => setTab('audit')}
          className={`rounded-lg px-4 py-2 text-sm font-medium ${
            tab === 'audit'
              ? 'bg-indigo-600 text-white'
              : 'border border-slate-800 bg-surface-900 text-slate-300'
          }`}
        >
          Moderation & Admin Audit Log
        </button>
      </div>

      {tab === 'reports' && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                loadReports(e.target.value);
              }}
              className="rounded-lg border border-slate-700 bg-surface-900 px-3 py-2 text-sm text-slate-200"
            >
              <option value="">All Report Statuses</option>
              <option value="open">Open</option>
              <option value="under_review">Under Review</option>
              <option value="resolved">Resolved</option>
              <option value="dismissed">Dismissed</option>
            </select>
          </div>

          {selectedReport && (
            <form
              onSubmit={submitReview}
              className="space-y-4 rounded-xl border border-indigo-500/40 bg-surface-900 p-5"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-100">
                    Review Report against TG {selectedReport.reportedUserId?.telegramId}
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    Reason: {selectedReport.reason} • Context: {selectedReport.contextType}
                  </p>
                  {selectedReport.description && (
                    <p className="mt-2 rounded bg-surface-950 p-2.5 text-sm text-slate-300">
                      {selectedReport.description}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedReport(null)}
                  className="text-xs text-slate-400 hover:text-slate-200"
                >
                  Close
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-3 text-xs text-slate-400">
                <label>
                  Report Status
                  <select
                    value={resolutionStatus}
                    onChange={(e) => setResolutionStatus(e.target.value)}
                    className="mt-1 block w-full rounded border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
                  >
                    <option value="resolved">Resolved</option>
                    <option value="dismissed">Dismissed</option>
                    <option value="under_review">Under Review</option>
                  </select>
                </label>
                <label>
                  Account Enforcement
                  <select
                    value={actionTaken}
                    onChange={(e) => setActionTaken(e.target.value)}
                    className="mt-1 block w-full rounded border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
                  >
                    <option value="none">No Enforcement</option>
                    <option value="warning">Send Warning</option>
                    <option value="suspended">Suspend 7 Days</option>
                    <option value="banned">Permanent Ban</option>
                  </select>
                </label>
                <label>
                  Resolution Notes
                  <input
                    type="text"
                    value={resolutionNotes}
                    onChange={(e) => setResolutionNotes(e.target.value)}
                    placeholder="Notes saved to audit log"
                    className="mt-1 block w-full rounded border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
              >
                {submitting ? 'Submitting...' : 'Submit Moderation Decision'}
              </button>
            </form>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-surface-900">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 bg-surface-950/60 text-xs uppercase text-slate-400">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Reported User</th>
                  <th className="px-4 py-3">Reporter</th>
                  <th className="px-4 py-3">Reason / Context</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {reports.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                      No reports in queue.
                    </td>
                  </tr>
                ) : (
                  reports.map((r) => (
                    <tr key={r._id}>
                      <td className="px-4 py-3 text-xs text-slate-400">
                        {new Date(r.createdAt).toISOString().slice(0, 10)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-200">
                        TG {r.reportedUserId?.telegramId || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-400">
                        TG {r.reporterId?.telegramId || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-medium text-slate-200">{r.reason}</div>
                        <div className="text-slate-500">{r.contextType}</div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={r.status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedReport(r)}
                          className="rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-surface-800"
                        >
                          Review
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'blocks' && (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-surface-900">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 bg-surface-950/60 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Blocker TG</th>
                <th className="px-4 py-3">Blocked TG</th>
                <th className="px-4 py-3">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {(initialBlocks.items || []).map((b) => (
                <tr key={b._id}>
                  <td className="px-4 py-3 text-xs text-slate-400">
                    {new Date(b.createdAt).toISOString().slice(0, 10)}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-200">
                    {b.blockerId?.telegramId || '—'}
                  </td>
                  <td className="px-4 py-3 text-xs text-rose-300">
                    {b.blockedId?.telegramId || '—'}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-400">{b.reason || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'audit' && (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-surface-900">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-surface-950/60 uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Target</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {(initialAuditLogs.items || []).map((log) => (
                <tr key={log._id}>
                  <td className="px-4 py-3 text-slate-400">
                    {new Date(log.createdAt).toISOString().slice(0, 16).replace('T', ' ')}
                  </td>
                  <td className="px-4 py-3 text-slate-200">
                    {log.actorId?.email || log.actorType}
                  </td>
                  <td className="px-4 py-3 font-mono text-indigo-300">{log.action}</td>
                  <td className="px-4 py-3 text-slate-300">
                    {log.targetType}: {log.targetId || '—'}
                  </td>
                  <td className="px-4 py-3 text-slate-400">
                    {JSON.stringify(log.details || {})}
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
