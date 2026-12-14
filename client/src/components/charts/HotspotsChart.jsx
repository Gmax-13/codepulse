import { ResponsiveContainer, Tooltip, Treemap } from 'recharts';
import { heatmapScale } from '../../theme/palette';
import { basename, formatNumber } from '../../utils/format';
import { ChartCard } from './ChartCard';

// Darker = touched by more commits. Text switches to white on the two darkest steps.
function shade(value, max) {
  const level = Math.min(4, Math.max(1, Math.ceil((value / max) * 4)));
  return { fill: heatmapScale[level], text: level >= 3 ? '#ffffff' : '#0f172a' };
}

function Cell({ x, y, width, height, name, commits, max }) {
  if (width <= 0 || height <= 0 || commits == null) return null;
  const { fill, text } = shade(commits, max);
  const label = basename(name ?? '');
  const showLabel = width > 64 && height > 30;
  const maxChars = Math.floor((width - 12) / 7);
  return (
    <g>
      <rect x={x} y={y} width={width} height={height} fill={fill} stroke="#fff" strokeWidth={2} rx={4} />
      {showLabel && (
        <>
          <text x={x + 8} y={y + 18} fontSize={12} fontWeight={600} fill={text}>
            {label.length > maxChars ? `${label.slice(0, maxChars - 1)}…` : label}
          </text>
          {height > 46 && (
            <text x={x + 8} y={y + 34} fontSize={11} fill={text} fillOpacity={0.85}>
              {commits} commits
            </text>
          )}
        </>
      )}
    </g>
  );
}

function HotspotTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const f = payload[0].payload;
  return (
    <div className="max-w-sm rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-lg">
      <p className="break-all font-medium text-slate-900">{f.name}</p>
      <p className="text-slate-600">
        <span className="font-semibold text-slate-900">{f.commits}</span> commits ·{' '}
        <span className="font-semibold text-slate-900">{formatNumber(f.churn)}</span> lines changed ·{' '}
        <span className="font-semibold text-slate-900">{f.authors}</span> {f.authors === 1 ? 'author' : 'authors'}
      </p>
    </div>
  );
}

export function HotspotsChart({ query, className }) {
  return (
    <ChartCard
      title="Code hotspots"
      subtitle="Files changed by the most commits (size and color = commits; lockfiles and build output excluded)"
      query={query}
      isEmpty={(d) => d.data.length === 0}
      emptyMessage="No file changes recorded in this period. Run a sync to collect file data."
      height={320}
      className={className}
    >
      {({ data, coverage }) => {
        const max = Math.max(...data.map((d) => d.commits));
        const cells = data.map((d) => ({ ...d, name: d.path, size: d.commits }));
        const partial = coverage.commits > 0 && coverage.commitsWithFiles < coverage.commits;
        return (
          <>
            {partial && (
              <p className="mb-3 text-xs text-amber-900">
                File data covers {coverage.commitsWithFiles} of {coverage.commits} commits — sync again to fill in the rest.
              </p>
            )}
            <ResponsiveContainer width="100%" height={320}>
              <Treemap
                data={cells}
                dataKey="size"
                nameKey="name"
                isAnimationActive={false}
                content={(props) => <Cell {...props} max={max} />}
              >
                <Tooltip content={(props) => <HotspotTooltip {...props} />} />
              </Treemap>
            </ResponsiveContainer>
          </>
        );
      }}
    </ChartCard>
  );
}
