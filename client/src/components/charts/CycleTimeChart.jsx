import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { axisProps, colors } from '../../theme/palette';
import { formatDayShort, formatHours, formatWeek } from '../../utils/format';
import { ChartCard, combineQueries } from './ChartCard';
import { ChartTooltip, StatPill } from './ChartTooltip';

/** PR cycle time (open → merge) and review turnaround (open → first review), weekly averages. */
export function CycleTimeChart({ cycleQuery, reviewQuery, className }) {
  const query = combineQueries([cycleQuery, reviewQuery]);

  return (
    <ChartCard
      title="Cycle time & review turnaround"
      subtitle="Weekly average hours from PR opened → merged, and opened → first review"
      query={query}
      isEmpty={([cycle, review]) => cycle.summary.count === 0 && review.summary.count === 0}
      emptyMessage="No merged or reviewed pull requests in this period."
      className={className}
    >
      {([cycle, review]) => {
        const data = cycle.trend.map((w, i) => ({
          week: w.week,
          cycle: w.avgHours,
          review: review.trend[i]?.avgHours ?? null,
        }));
        return (
          <>
            <div className="mb-3 flex flex-wrap gap-x-6 gap-y-1">
              <StatPill
                color={colors.primary}
                label="Cycle time avg / p90"
                value={`${formatHours(cycle.summary.avgHours)} / ${formatHours(cycle.summary.p90Hours)}`}
              />
              <StatPill
                color={colors.secondary}
                label="Review avg / p90"
                value={`${formatHours(review.summary.avgHours)} / ${formatHours(review.summary.p90Hours)}`}
              />
            </div>
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} accessibilityLayer>
                <CartesianGrid stroke={colors.grid} vertical={false} />
                <XAxis dataKey="week" {...axisProps} tickFormatter={formatDayShort} />
                <YAxis {...axisProps} axisLine={false} width={48} tickFormatter={(h) => `${h}h`} />
                <Tooltip
                  content={(props) => <ChartTooltip {...props} labelFormatter={formatWeek} valueFormatter={formatHours} />}
                />
                <Legend iconType="circle" itemSorter={null} wrapperStyle={{ fontSize: 13, color: colors.axis }} />
                <Line type="monotone" dataKey="cycle" name="Cycle time" stroke={colors.primary} strokeWidth={2} dot={{ r: 3 }} connectNulls />
                <Line type="monotone" dataKey="review" name="Review turnaround" stroke={colors.secondary} strokeWidth={2} dot={{ r: 3 }} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          </>
        );
      }}
    </ChartCard>
  );
}
