import { Skeleton } from '../ui/Skeleton';
import { Sparkline } from './Sparkline';

export function KpiCard({ label, value, caption, series, seriesKey, seriesName, color, valueFormatter, isLoading, isDimmed }) {
  return (
    <section
      className={`rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-opacity ${isDimmed ? 'opacity-60' : ''}`}
      aria-busy={isLoading || undefined}
    >
      <h2 className="text-sm font-medium text-slate-600">{label}</h2>
      {isLoading ? (
        <>
          <Skeleton className="mt-2 h-8 w-24" />
          <Skeleton className="mt-3 h-11 w-full" />
        </>
      ) : (
        <>
          <p className="mt-1 text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">{value}</p>
          <p className="text-xs text-slate-600">{caption}</p>
          <div className="mt-2 h-11">
            {series && seriesKey && (
              <Sparkline data={series} dataKey={seriesKey} name={seriesName} color={color} valueFormatter={valueFormatter} />
            )}
          </div>
        </>
      )}
    </section>
  );
}
