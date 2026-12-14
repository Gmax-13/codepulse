import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { statusColors } from '../../theme/palette';
import { ChartCard } from './ChartCard';
import { ChartTooltip } from './ChartTooltip';

const LABELS = { merged: 'Merged', open: 'Open', closed: 'Closed' };

export function PrStatusChart({ query, className }) {
  return (
    <ChartCard
      title="PR status"
      subtitle="Pull requests opened in this period"
      query={query}
      isEmpty={(d) => d.total === 0}
      emptyMessage="No pull requests opened in this period."
      className={className}
    >
      {({ data, total }) => {
        const slices = data.filter((d) => d.count > 0).map((d) => ({ ...d, name: LABELS[d.status] }));
        return (
          <div className="flex h-full flex-col items-center justify-center gap-4">
            <div className="relative h-[200px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart accessibilityLayer>
                  <Pie
                    data={slices}
                    dataKey="count"
                    nameKey="name"
                    innerRadius="62%"
                    outerRadius="90%"
                    paddingAngle={slices.length > 1 ? 2 : 0}
                    stroke="#fff"
                    strokeWidth={2}
                  >
                    {slices.map((s) => (
                      <Cell key={s.status} fill={statusColors[s.status]} />
                    ))}
                  </Pie>
                  <Tooltip
                    content={(props) => (
                      <ChartTooltip
                        {...props}
                        valueFormatter={(v) => `${v} (${Math.round((v / total) * 100)}%)`}
                      />
                    )}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-semibold text-slate-900">{total}</span>
                <span className="text-xs text-slate-600">PRs</span>
              </div>
            </div>
            <ul className="flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm">
              {data.map((d) => (
                <li key={d.status} className="flex items-center gap-2 text-slate-600">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: statusColors[d.status] }} aria-hidden="true" />
                  {LABELS[d.status]}
                  <span className="font-semibold text-slate-900">{d.count}</span>
                </li>
              ))}
            </ul>
          </div>
        );
      }}
    </ChartCard>
  );
}
