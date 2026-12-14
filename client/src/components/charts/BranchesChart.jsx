import { Bar, BarChart, CartesianGrid, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { axisProps, colors } from '../../theme/palette';
import { formatRelative } from '../../utils/format';
import { ChartCard } from './ChartCard';
import { StatPill } from './ChartTooltip';

const MAX_BRANCHES_SHOWN = 25;

function BranchTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const b = payload[0].payload;
  return (
    <div className="max-w-xs rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-lg">
      <p className="break-all font-medium text-slate-900">
        {b.name}
        {b.isStale && <span className="ml-2 text-xs font-normal text-amber-800">stale</span>}
      </p>
      <p className="text-slate-600">
        <span className="font-semibold text-slate-900">{b.ahead ?? '?'}</span> ahead ·{' '}
        <span className="font-semibold text-slate-900">{b.behind ?? '?'}</span> behind
      </p>
      <p className="text-slate-600">
        Last commit {formatRelative(b.lastCommitAt)}
        {b.lastCommitAuthor ? ` by ${b.lastCommitAuthor}` : ''}
      </p>
    </div>
  );
}

/** Diverging bars: commits behind the default branch (left) and ahead of it (right). */
export function BranchesChart({ query, className }) {
  return (
    <ChartCard
      title="Branch health"
      subtitle="Commits each branch is behind (left) and ahead of (right) the default branch, as of the last sync"
      query={query}
      isEmpty={(d) => d.data.filter((b) => !b.isDefault).length === 0}
      emptyMessage="Only the default branch exists, or branches haven't been synced yet."
      className={className}
    >
      {({ defaultBranch, summary, data }) => {
        const rows = data
          .filter((b) => !b.isDefault)
          .slice(0, MAX_BRANCHES_SHOWN)
          .map((b) => ({
            ...b,
            label: `${b.isStale ? '⚠ ' : ''}${b.name.length > 22 ? `${b.name.slice(0, 21)}…` : b.name}`,
            behindBar: -(b.behind ?? 0),
            aheadBar: b.ahead ?? 0,
          }));
        return (
          <>
            <div className="mb-3 flex flex-wrap gap-x-6 gap-y-1">
              <StatPill label="Compared with" value={defaultBranch} />
              <StatPill label="Branches" value={summary.total - 1} />
              <StatPill label="Stale (30+ days, ⚠)" value={summary.stale} />
            </div>
            <ResponsiveContainer width="100%" height={Math.max(180, rows.length * 30 + 60)}>
              <BarChart data={rows} layout="vertical" stackOffset="sign" margin={{ top: 0, right: 16, left: 0, bottom: 0 }} accessibilityLayer>
                <CartesianGrid stroke={colors.grid} horizontal={false} />
                <XAxis type="number" {...axisProps} allowDecimals={false} tickFormatter={(v) => Math.abs(v)} />
                <YAxis type="category" dataKey="label" {...axisProps} axisLine={false} width={170} interval={0} />
                <ReferenceLine x={0} stroke={colors.axis} />
                <Tooltip cursor={{ fill: '#f1f5f9' }} content={(props) => <BranchTooltip {...props} />} />
                <Legend iconType="circle" itemSorter={null} wrapperStyle={{ fontSize: 13, color: colors.axis }} />
                <Bar dataKey="behindBar" name="Behind" stackId="diff" fill={colors.neutral} maxBarSize={18} radius={[4, 0, 0, 4]} />
                <Bar dataKey="aheadBar" name="Ahead" stackId="diff" fill={colors.primary} maxBarSize={18} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
            {data.length - 1 > MAX_BRANCHES_SHOWN && (
              <p className="mt-2 text-xs text-slate-600">Showing the {MAX_BRANCHES_SHOWN} most recently updated branches.</p>
            )}
          </>
        );
      }}
    </ChartCard>
  );
}
