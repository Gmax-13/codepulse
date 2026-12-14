export const RANGES = [30, 60, 90, 180, 365];
export const rangeLabel = (days) => (days === 365 ? '1y' : `${days}d`);

/** Segmented control for the analytics window. */
export function RangeFilter({ value, onChange }) {
  return (
    <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 shadow-sm" role="group" aria-label="Date range">
      {RANGES.map((range) => {
        const active = range === value;
        return (
          <button
            key={range}
            type="button"
            aria-pressed={active}
            aria-label={range === 365 ? 'Last year' : `Last ${range} days`}
            onClick={() => onChange(range)}
            className={`h-8 rounded-md px-3 text-sm font-medium transition-colors ${
              active ? 'bg-indigo-600 text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {rangeLabel(range)}
          </button>
        );
      })}
    </div>
  );
}
