import { CartesianGrid, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts';
import { axisProps, colors } from '../../theme/palette';
import { formatHours, formatNumber } from '../../utils/format';
import { ChartCard } from './ChartCard';

// Both axes are logarithmic: PR sizes and merge times both span several orders of magnitude.
const SIZE_TICKS = [1, 10, 100, 1000, 10000, 100000];
const HOUR_TICKS = [
  [0.5, '30m'],
  [1, '1h'],
  [4, '4h'],
  [24, '1d'],
  [72, '3d'],
  [168, '1w'],
  [720, '1mo'],
  [2160, '3mo'],
];
const MIN_HOURS = 0.5;

function PointTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const pr = payload[0].payload;
  return (
    <div className="max-w-xs rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-lg">
      <p className="font-medium text-slate-900">
        #{pr.number} {pr.title}
      </p>
      <p className="text-slate-600">
        <span className="font-semibold text-slate-900">{formatNumber(pr.size)}</span> lines changed ·{' '}
        merged in <span className="font-semibold text-slate-900">{formatHours(pr.hours)}</span>
      </p>
    </div>
  );
}

export function SizeVsCycleChart({ query, className }) {
  return (
    <ChartCard
      title="Do bigger PRs take longer?"
      subtitle="Each dot is a merged PR: lines changed vs. time to merge (log scales)"
      query={query}
      isEmpty={(d) => d.data.length === 0}
      emptyMessage="No merged pull requests in this period."
      className={className}
    >
      {({ data }) => {
        const points = data
          .filter((p) => p.size > 0)
          .map((p) => ({ ...p, plotHours: Math.max(p.hours, MIN_HOURS) }));
        const maxSize = Math.max(...points.map((p) => p.size), 10);
        const maxHours = Math.max(...points.map((p) => p.plotHours), 24);
        const xTicks = SIZE_TICKS.filter((t) => t <= maxSize * 10);
        const yTicks = HOUR_TICKS.filter(([t]) => t <= maxHours * 3);
        return (
          <ResponsiveContainer width="100%" height={300}>
            <ScatterChart margin={{ top: 8, right: 16, left: -4, bottom: 8 }} accessibilityLayer>
              <CartesianGrid stroke={colors.grid} />
              <XAxis
                type="number"
                dataKey="size"
                name="Lines changed"
                scale="log"
                domain={[1, xTicks.at(-1)]}
                ticks={xTicks}
                tickFormatter={formatNumber}
                {...axisProps}
                label={{ value: 'Lines changed', position: 'insideBottom', offset: -4, fill: colors.axis, fontSize: 12 }}
              />
              <YAxis
                type="number"
                dataKey="plotHours"
                name="Time to merge"
                scale="log"
                domain={[MIN_HOURS, yTicks.at(-1)[0]]}
                ticks={yTicks.map(([t]) => t)}
                tickFormatter={(t) => HOUR_TICKS.find(([v]) => v === t)?.[1] ?? t}
                width={52}
                {...axisProps}
              />
              <Tooltip cursor={{ strokeDasharray: '3 3' }} content={(props) => <PointTooltip {...props} />} />
              <Scatter data={points} fill={colors.primary} fillOpacity={0.6} stroke={colors.primary} />
            </ScatterChart>
          </ResponsiveContainer>
        );
      }}
    </ChartCard>
  );
}
