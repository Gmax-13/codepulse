import { formatDuration, formatNumber, formatRelative } from '../../utils/format';
import { ChartCard } from './ChartCard';
import { Pill } from '../dev/DevUi';

function BarList({ rows, value, max, render, color }) {
  return (
    <ul className="space-y-2.5">
      {rows.map((row) => (
        <li key={`${row.workflowId}-${row.name}`} className="text-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="min-w-0 truncate" title={`${row.workflowName} › ${row.name}`}>
              <span className="font-medium text-slate-900">{row.name}</span>
              <span className="text-slate-600"> · {row.workflowName}</span>
            </span>
            <span className="shrink-0 tabular-nums text-slate-700">{render(row)}</span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full" style={{ width: `${Math.max(2, (value(row) / max) * 100)}%`, background: color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Flaky jobs (failed then passed on the same commit), slowest jobs, and where CI minutes go. */
export function CiJobsCard({ query, className }) {
  return (
    <ChartCard
      title="Flaky & slow jobs"
      subtitle="Job-level CI health: flaky = failed and passed on the same commit"
      query={query}
      isEmpty={(d) => d.summary.jobs === 0}
      emptyMessage="No job data yet. Sync to collect GitHub Actions job runs."
      height={200}
      className={className}
    >
      {(d) => (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
              🎲 Flaky jobs <Pill tone={d.flaky.length ? 'rose' : 'green'}>{d.summary.flakyJobs}</Pill>
            </h3>
            {d.flaky.length === 0 ? (
              <p className="rounded-lg bg-green-50 px-3 py-4 text-sm text-green-800">No flaky jobs detected — results are consistent per commit.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {d.flaky.map((j) => (
                  <li key={`${j.workflowId}-${j.name}`} className="py-2 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-slate-900" title={`${j.workflowName} › ${j.name}`}>
                        {j.name}
                      </span>
                      <Pill tone={j.flakeRate >= 10 ? 'rose' : 'amber'}>{j.flakeRate}% of commits</Pill>
                    </div>
                    <p className="text-xs text-slate-600">
                      {j.workflowName} · flaked on {j.flakyCommits} of {j.commits} commits · last {formatRelative(j.lastFlakyAt)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h3 className="mb-3 text-sm font-semibold text-slate-900">🐢 Slowest jobs (average)</h3>
            <BarList
              rows={d.slowest}
              value={(r) => r.avgSec}
              max={Math.max(1, ...d.slowest.map((r) => r.avgSec))}
              render={(r) => `${formatDuration(r.avgSec)} · p90 ${formatDuration(r.p90Sec)}`}
              color="#b45309"
            />
          </div>
          <div>
            <h3 className="mb-3 text-sm font-semibold text-slate-900">⏱️ Where CI minutes go · {formatNumber(d.summary.totalMinutes)} min total</h3>
            <BarList rows={d.minutes} value={(r) => r.totalMinutes} max={Math.max(1, ...d.minutes.map((r) => r.totalMinutes))} render={(r) => `${formatNumber(r.totalMinutes)} min · ${r.pct}%`} color="#4f46e5" />
          </div>
        </div>
      )}
    </ChartCard>
  );
}
