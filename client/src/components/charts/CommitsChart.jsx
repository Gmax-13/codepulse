import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { axisProps, colors } from '../../theme/palette';
import { formatDayLong, formatDayShort, formatNumber } from '../../utils/format';
import { ChartCard } from './ChartCard';
import { ChartTooltip } from './ChartTooltip';

export function CommitsChart({ query, className }) {
  return (
    <ChartCard
      title="Commits over time"
      subtitle={query.data ? `${formatNumber(query.data.total)} commits on the default branch` : 'Daily commits on the default branch'}
      query={query}
      isEmpty={(d) => d.total === 0}
      className={className}
    >
      {({ data }) => (
        <ResponsiveContainer width="100%" height={280}>
          <AreaChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} accessibilityLayer>
            <defs>
              <linearGradient id="commitsFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={colors.primary} stopOpacity={0.25} />
                <stop offset="100%" stopColor={colors.primary} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke={colors.grid} vertical={false} />
            <XAxis dataKey="date" {...axisProps} tickFormatter={formatDayShort} minTickGap={28} />
            <YAxis {...axisProps} allowDecimals={false} axisLine={false} width={40} />
            <Tooltip
              cursor={{ stroke: colors.grid }}
              content={(props) => <ChartTooltip {...props} labelFormatter={formatDayLong} />}
            />
            <Area
              type="monotone"
              dataKey="commits"
              name="Commits"
              stroke={colors.primary}
              strokeWidth={2}
              fill="url(#commitsFill)"
              activeDot={{ r: 4 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}
