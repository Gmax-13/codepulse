import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { axisProps, colors } from '../../theme/palette';
import { ChartCard } from './ChartCard';
import { ChartTooltip } from './ChartTooltip';

export function PrSizeChart({ query, className }) {
  return (
    <ChartCard
      title="PR size"
      subtitle="Lines changed (additions + deletions) per PR"
      query={query}
      isEmpty={(d) => d.total === 0}
      emptyMessage="No pull requests opened in this period."
      className={className}
    >
      {({ data }) => (
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={data} margin={{ top: 20, right: 8, left: -12, bottom: 0 }} accessibilityLayer>
            <CartesianGrid stroke={colors.grid} vertical={false} />
            <XAxis dataKey="label" {...axisProps} />
            <YAxis {...axisProps} allowDecimals={false} axisLine={false} width={40} />
            <Tooltip
              cursor={{ fill: '#f1f5f9' }}
              content={(props) => (
                <ChartTooltip {...props} labelFormatter={(label, payload) => `${label} (${payload?.[0]?.payload.range})`} />
              )}
            />
            <Bar dataKey="count" name="Pull requests" fill={colors.primary} radius={[6, 6, 0, 0]} maxBarSize={64}>
              <LabelList dataKey="count" position="top" fill={colors.axis} fontSize={12} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}
