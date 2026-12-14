import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { axisProps, colors } from '../../theme/palette';
import { formatDayShort, formatWeek } from '../../utils/format';
import { ChartCard } from './ChartCard';
import { ChartTooltip } from './ChartTooltip';

export function CiHealthChart({ query, className }) {
  return (
    <ChartCard
      title="CI runs by outcome"
      subtitle="Completed GitHub Actions runs per week, with pass rate (cancelled/skipped count as other)"
      query={query}
      isEmpty={(d) => d.summary.runs === 0}
      emptyMessage="No GitHub Actions runs in this period."
      className={className}
    >
      {({ trend }) => (
        <ResponsiveContainer width="100%" height={280}>
          <ComposedChart data={trend} margin={{ top: 8, right: 0, left: -12, bottom: 0 }} accessibilityLayer>
            <CartesianGrid stroke={colors.grid} vertical={false} />
            <XAxis dataKey="week" {...axisProps} tickFormatter={formatDayShort} minTickGap={16} />
            <YAxis yAxisId="runs" {...axisProps} allowDecimals={false} axisLine={false} width={40} />
            <YAxis
              yAxisId="rate"
              orientation="right"
              domain={[0, 100]}
              tickFormatter={(v) => `${v}%`}
              {...axisProps}
              axisLine={false}
              width={44}
            />
            <Tooltip
              cursor={{ fill: '#f1f5f9' }}
              content={(props) => (
                <ChartTooltip
                  {...props}
                  labelFormatter={formatWeek}
                  valueFormatter={(v, entry) => (entry.dataKey === 'passRate' ? (v == null ? '—' : `${v}%`) : v)}
                />
              )}
            />
            <Legend iconType="circle" itemSorter={null} wrapperStyle={{ fontSize: 13, color: colors.axis }} />
            <Bar yAxisId="runs" dataKey="passed" name="Passed" stackId="runs" fill={colors.positive} maxBarSize={36} />
            <Bar yAxisId="runs" dataKey="failed" name="Failed" stackId="runs" fill={colors.danger} maxBarSize={36} />
            <Bar yAxisId="runs" dataKey="other" name="Other" stackId="runs" fill={colors.neutral} maxBarSize={36} radius={[4, 4, 0, 0]} />
            <Line yAxisId="rate" type="monotone" dataKey="passRate" name="Pass rate" stroke={colors.primary} strokeWidth={2} dot={{ r: 3 }} connectNulls />
          </ComposedChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}
