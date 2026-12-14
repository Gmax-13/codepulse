import { useId } from 'react';
import { Area, AreaChart, ResponsiveContainer, Tooltip } from 'recharts';
import { formatWeek } from '../../utils/format';
import { ChartTooltip } from '../charts/ChartTooltip';

/** Tiny weekly trend line for KPI cards. */
export function Sparkline({ data, dataKey, name, color, valueFormatter }) {
  const gradientId = `spark-${useId().replace(/:/g, '')}`;
  return (
    <ResponsiveContainer width="100%" height={44}>
      <AreaChart data={data} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.25} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <Tooltip
          cursor={{ stroke: '#cbd5e1' }}
          content={(props) => (
            <ChartTooltip
              {...props}
              labelFormatter={(_, payload) => (payload?.[0] ? formatWeek(payload[0].payload.week) : '')}
              valueFormatter={valueFormatter}
            />
          )}
        />
        <Area
          type="monotone"
          dataKey={dataKey}
          name={name}
          stroke={color}
          strokeWidth={2}
          fill={`url(#${gradientId})`}
          connectNulls
          dot={false}
          activeDot={{ r: 3 }}
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
