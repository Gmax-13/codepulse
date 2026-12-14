import { basename } from '../../utils/format';
import { ChartCard } from './ChartCard';

const dirname = (path) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '/');

/** Pairs of files that are usually changed in the same commit (hidden coupling). */
export function CouplingCard({ query, className }) {
  return (
    <ChartCard
      title="Files that change together"
      subtitle="Pairs edited in the same commit at least 3 times — hidden coupling worth knowing about when you change one of them"
      query={query}
      isEmpty={(d) => d.data.length === 0}
      emptyMessage="No strongly coupled files in this period."
      height={160}
      className={className}
    >
      {({ data }) => (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {data.map((pair) => (
            <li key={`${pair.a}|${pair.b}`} className="rounded-lg border border-slate-200 p-3 text-sm">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-medium text-slate-900" title={pair.a}>
                  {basename(pair.a)}
                </span>
                <span className="text-indigo-600" aria-label="changes together with">
                  ⇄
                </span>
                <span className="min-w-0 flex-1 truncate text-right font-medium text-slate-900" title={pair.b}>
                  {basename(pair.b)}
                </span>
              </div>
              <div className="mt-1 flex justify-between gap-2 text-xs text-slate-600">
                <span className="truncate" title={dirname(pair.a)}>{dirname(pair.a)}</span>
                <span className="truncate text-right" title={dirname(pair.b)}>{dirname(pair.b)}</span>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-indigo-600" style={{ width: `${pair.confidence}%` }} />
                </div>
                <span className="shrink-0 text-xs text-slate-700">
                  {pair.count}× together · {pair.confidence}%
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </ChartCard>
  );
}
