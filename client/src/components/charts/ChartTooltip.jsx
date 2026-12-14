/**
 * Consistent tooltip for every Recharts chart.
 * Use as: <Tooltip content={(props) => <ChartTooltip {...props} labelFormatter={…} valueFormatter={…} />} />
 */
export function ChartTooltip({ active, payload, label, labelFormatter, valueFormatter }) {
  if (!active || !payload?.length) return null;
  const title = labelFormatter ? labelFormatter(label, payload) : label;

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-lg">
      {title != null && title !== '' && <p className="mb-1 font-medium text-slate-900">{title}</p>}
      <ul className="space-y-0.5">
        {payload.map((entry) => (
          <li key={`${entry.dataKey}-${entry.name}`} className="flex items-center gap-2 text-slate-600">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ background: entry.color ?? entry.payload?.fill }}
              aria-hidden="true"
            />
            <span>{entry.name}:</span>
            <span className="font-semibold text-slate-900">
              {valueFormatter ? valueFormatter(entry.value, entry) : entry.value}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Small "label: value" stat used beside chart legends. */
export function StatPill({ color, label, value }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm text-slate-600">
      {color && <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} aria-hidden="true" />}
      {label}
      <span className="font-semibold text-slate-900">{value}</span>
    </span>
  );
}
