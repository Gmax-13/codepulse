import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { axisProps, colors } from '../../theme/palette';
import { formatDayShort, formatHours, formatWeek } from '../../utils/format';
import { ChartCard } from './ChartCard';
import { ChartTooltip, StatPill } from './ChartTooltip';

export function IssuesChart({ query, className }) {
  return (
    <ChartCard
      title="Issues opened vs closed"
      subtitle="Per week (pull requests excluded)"
      query={query}
      isEmpty={(d) => d.trend.every((w) => w.opened === 0 && w.closed === 0)}
      emptyMessage="No issues opened or closed in this period."
      className={className}
    >
      {({ summary, trend }) => (
        <>
          <div className="mb-3 flex flex-wrap gap-x-6 gap-y-1">
            <StatPill label="Time to close avg / p90" value={`${formatHours(summary.avgHours)} / ${formatHours(summary.p90Hours)}`} />
          </div>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={trend} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} accessibilityLayer>
              <CartesianGrid stroke={colors.grid} vertical={false} />
              <XAxis dataKey="week" {...axisProps} tickFormatter={formatDayShort} />
              <YAxis {...axisProps} allowDecimals={false} axisLine={false} width={40} />
              <Tooltip content={(props) => <ChartTooltip {...props} labelFormatter={formatWeek} />} />
              <Legend iconType="circle" itemSorter={null} wrapperStyle={{ fontSize: 13, color: colors.axis }} />
              <Line type="monotone" dataKey="opened" name="Opened" stroke={colors.accent} strokeWidth={2} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="closed" name="Closed" stroke={colors.positive} strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </>
      )}
    </ChartCard>
  );
}
