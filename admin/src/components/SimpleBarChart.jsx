export function SimpleBarChart({ title, subtitle, data = [], valueKey = 'value', labelKey = 'label', colorClass = 'fill-indigo-500' }) {
  const maxVal = Math.max(1, ...data.map((d) => Number(d[valueKey] || 0)));

  return (
    <section className="rounded-xl border border-slate-800 bg-surface-900 p-5">
      <div className="mb-4 flex items-baseline justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
          {subtitle ? <p className="text-xs text-slate-400">{subtitle}</p> : null}
        </div>
        <span className="text-xs text-slate-500">{data.length} pts</span>
      </div>

      {data.length === 0 ? (
        <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-slate-800 text-xs text-slate-500">
          No recorded data in this period
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex h-44 items-end gap-1.5 overflow-x-auto pb-1">
            {data.map((item) => {
              const val = Number(item[valueKey] || 0);
              const pct = Math.max(4, Math.round((val / maxVal) * 100));
              return (
                <div
                  key={item[labelKey]}
                  className="group flex min-w-[20px] flex-1 flex-col items-center justify-end gap-1"
                  title={`${item[labelKey]}: ${val}`}
                >
                  <span className="text-[10px] text-slate-400 opacity-0 transition-opacity group-hover:opacity-100">
                    {val}
                  </span>
                  <div className="flex h-32 w-full items-end">
                    <svg className="h-full w-full" preserveAspectRatio="none" viewBox="0 0 10 100">
                      <rect
                        x="1"
                        y={100 - pct}
                        width="8"
                        height={pct}
                        rx="2"
                        className={colorClass}
                      />
                    </svg>
                  </div>
                  <span className="max-w-full truncate text-[10px] text-slate-500">
                    {String(item[labelKey]).slice(-5)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
