import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { axisProps, colors } from '../../theme/palette';
import { ChartCard } from './ChartCard';
import { ChartTooltip } from './ChartTooltip';

/** Framed as activity (what happened), not a performance ranking. */
export function ContributorsChart({ query, className }) {
  return (
    <ChartCard
      title="Activity by contributor"
      subtitle="Commits and pull requests opened (8 most active)"
      query={query}
      isEmpty={(d) => d.data.length === 0}
      className={className}
    >
      {({ data }) => (
        <ResponsiveContainer width="100%" height={Math.max(200, data.length * 36 + 60)}>
          <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }} accessibilityLayer>
            <CartesianGrid stroke={colors.grid} horizontal={false} />
            <XAxis type="number" {...axisProps} allowDecimals={false} />
            <YAxis
              type="category"
              dataKey="login"
              {...axisProps}
              axisLine={false}
              width={110}
              tickFormatter={(login) => (login.length > 14 ? `${login.slice(0, 13)}…` : login)}
            />
            <Tooltip cursor={{ fill: '#f1f5f9' }} content={(props) => <ChartTooltip {...props} />} />
            <Legend iconType="circle" itemSorter={null} wrapperStyle={{ fontSize: 13, color: colors.axis }} />
            <Bar dataKey="commits" name="Commits" stackId="activity" fill={colors.primary} maxBarSize={22} />
            <Bar dataKey="prs" name="Pull requests" stackId="activity" fill={colors.secondary} radius={[0, 4, 4, 0]} maxBarSize={22} />
          </BarChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}
