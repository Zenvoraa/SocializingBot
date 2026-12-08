export function StatusBadge({ status }) {
  const normalized = String(status || 'unknown').toLowerCase();

  const styles = {
    up: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    ok: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    ready: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    active: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    approved: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    verified: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    rewarded: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    resolved: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    matched: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    degraded: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    pending: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    pending_verification: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    open: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    under_review: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    paused: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
    expired: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
    dismissed: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
    inactive: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
    down: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    rejected: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    suspended: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    banned: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    cancelled: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    deleted: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    unreachable: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    unknown: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
  };

  const badgeClass = styles[normalized] || styles.unknown;

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${badgeClass}`}
    >
      {normalized.replace(/_/g, ' ')}
    </span>
  );
}
