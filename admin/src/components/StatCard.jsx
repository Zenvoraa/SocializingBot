export function StatCard({ label, value, hint = null, icon: Icon = null, accent = 'text-indigo-400' }) {
  return (
    <article className="rounded-xl border border-slate-800 bg-surface-900 p-5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wider text-slate-400">{label}</span>
        {Icon ? <Icon className={`h-4 w-4 ${accent}`} /> : null}
      </div>
      <div className="mt-2 text-2xl font-semibold tracking-tight text-slate-50">{value}</div>
      {hint ? <p className="mt-1.5 text-xs text-slate-500">{hint}</p> : null}
    </article>
  );
}
