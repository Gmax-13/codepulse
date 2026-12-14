import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { axisProps, colors } from '../../theme/palette';
import { formatDayShort, formatHours, formatWeek } from '../../utils/format';
import { ChartCard } from './ChartCard';
import { ChartTooltip, StatPill } from './ChartTooltip';

const PHASES = [
  { key: 'waitingForReview', label: 'Waiting for review', color: colors.accent },
  { key: 'inReview', label: 'In review', color: colors.primary },
  { key: 'waitingToMerge', label: 'Waiting to merge', color: colors.secondary },
];

/** Where merged PRs spend their time; the three phases add up to the cycle time. */
export function PrFlowChart({ query, className }) {
  return (
    <ChartCard
      title="Where PR time goes"
      subtitle="Average hours per phase for merged PRs, by merge week"
      query={query}
      isEmpty={(d) => d.summary.count === 0}
      emptyMessage="No merged pull requests in this period."
      className={className}
    >
      {({ summary, trend }) => (
        <>
          <div className="mb-3 flex flex-wrap gap-x-6 gap-y-1">
            {PHASES.map((p) => (
              <StatPill key={p.key} color={p.color} label={p.label} value={formatHours(summary[p.key])} />
            ))}
            <StatPill label="Merged without review" value={`${summary.unreviewedPct}%`} />
          </div>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={trend} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} accessibilityLayer>
              <CartesianGrid stroke={colors.grid} vertical={false} />
              <XAxis dataKey="week" {...axisProps} tickFormatter={formatDayShort} minTickGap={16} />
              <YAxis {...axisProps} axisLine={false} width={48} tickFormatter={(h) => `${h}h`} />
              <Tooltip
                cursor={{ fill: '#f1f5f9' }}
                content={(props) => <ChartTooltip {...props} labelFormatter={formatWeek} valueFormatter={formatHours} />}
              />
              <Legend iconType="circle" itemSorter={null} wrapperStyle={{ fontSize: 13, color: colors.axis }} />
              {PHASES.map((p, i) => (
                <Bar
                  key={p.key}
                  dataKey={p.key}
                  name={p.label}
                  stackId="phases"
                  fill={p.color}
                  maxBarSize={36}
                  radius={i === PHASES.length - 1 ? [4, 4, 0, 0] : 0}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </>
      )}
    </ChartCard>
  );
}
