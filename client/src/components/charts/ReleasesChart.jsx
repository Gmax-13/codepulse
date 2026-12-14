import { CartesianGrid, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts';
import { axisProps, colors } from '../../theme/palette';
import { formatDate } from '../../utils/format';
import { ChartCard } from './ChartCard';
import { StatPill } from './ChartTooltip';

const DAY_MS = 86_400_000;
const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

function ReleaseTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const r = payload[0].payload;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-lg">
      <p className="font-medium text-slate-900">
        {r.tagName}
        {r.isPrerelease && <span className="ml-2 text-xs font-normal text-amber-800">pre-release</span>}
      </p>
      {r.name && r.name !== r.tagName && <p className="text-slate-600">{r.name}</p>}
      <p className="text-slate-600">{formatDate(r.publishedAt)}</p>
    </div>
  );
}

/** Release timeline: one dot per published release across the selected range. */
export function ReleasesChart({ query, range, className }) {
  return (
    <ChartCard
      title="Releases"
      subtitle="Published GitHub releases over time"
      query={query}
      isEmpty={(d) => d.summary.count === 0}
      emptyMessage="No releases published in this period."
      height={160}
      className={className}
    >
      {({ summary, data }) => {
        const now = Date.now();
        const from = now - range * DAY_MS;
        const points = data.map((r) => ({ ...r, t: new Date(r.publishedAt).getTime(), y: r.isPrerelease ? 0 : 1 }));
        return (
          <>
            <div className="mb-2 flex flex-wrap gap-x-6 gap-y-1">
              <StatPill label="Releases" value={summary.count} />
              <StatPill
                label="Avg time between"
                value={summary.avgDaysBetween != null ? `${summary.avgDaysBetween} days` : '—'}
              />
              <StatPill color={colors.primary} label="Release" value="" />
              <StatPill color={colors.accent} label="Pre-release" value="" />
            </div>
            <ResponsiveContainer width="100%" height={140}>
              <ScatterChart margin={{ top: 16, right: 16, left: 16, bottom: 0 }} accessibilityLayer>
                <CartesianGrid stroke={colors.grid} horizontal={false} />
                <XAxis
                  type="number"
                  dataKey="t"
                  domain={[from, now]}
                  tickFormatter={(t) => shortDate.format(new Date(t))}
                  {...axisProps}
                  tickCount={8}
                />
                <YAxis type="number" dataKey="y" domain={[-0.5, 1.5]} hide />
                <Tooltip cursor={false} content={(props) => <ReleaseTooltip {...props} />} />
                <Scatter data={points.filter((p) => !p.isPrerelease)} fill={colors.primary} shape="circle" />
                <Scatter data={points.filter((p) => p.isPrerelease)} fill={colors.accent} shape="diamond" />
              </ScatterChart>
            </ResponsiveContainer>
          </>
        );
      }}
    </ChartCard>
  );
}
