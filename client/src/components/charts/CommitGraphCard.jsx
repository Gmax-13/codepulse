import { laneColors } from '../../theme/palette';
import { formatRelative } from '../../utils/format';
import { layoutCommitGraph } from '../../utils/commitGraphLayout';
import { ChartCard } from './ChartCard';

const ROW_H = 34;
const LANE_W = 16;
const DOT_R = 4.5;
const MAX_ROWS = 80;

const laneColor = (lane) => laneColors[lane % laneColors.length];
const laneX = (lane) => LANE_W / 2 + lane * LANE_W + 4;
const rowY = (row) => row * ROW_H + ROW_H / 2;

function Graph({ graph }) {
  const { rows, laneCount } = layoutCommitGraph(graph.commits, MAX_ROWS);
  const headsByOid = new Map();
  for (const head of graph.heads) headsByOid.set(head.oid, [...(headsByOid.get(head.oid) ?? []), head.name]);
  const svgWidth = laneCount * LANE_W + 8;

  return (
    <div className="max-h-[560px] overflow-auto rounded-lg border border-slate-100">
      <div className="relative" style={{ height: rows.length * ROW_H }}>
        <svg className="absolute left-0 top-0" width={svgWidth} height={rows.length * ROW_H} aria-hidden="true">
          {rows.map((row, r) =>
            row.segments.map((s) => {
              const x1 = laneX(s.fromLane);
              const x2 = laneX(s.toLane);
              const y1 = rowY(r);
              const y2 = rowY(r + 1);
              const d = x1 === x2 ? `M ${x1} ${y1} L ${x2} ${y2}` : `M ${x1} ${y1} C ${x1} ${y1 + ROW_H * 0.6}, ${x2} ${y2 - ROW_H * 0.6}, ${x2} ${y2}`;
              return <path key={`${r}-${s.fromLane}-${s.toLane}-${s.lane}`} d={d} fill="none" stroke={laneColor(s.lane)} strokeWidth={2} />;
            })
          )}
          {rows.map((row, r) => (
            <circle
              key={row.commit.oid}
              cx={laneX(row.lane)}
              cy={rowY(r)}
              r={DOT_R}
              fill={row.commit.parents.length > 1 ? '#fff' : laneColor(row.lane)}
              stroke={laneColor(row.lane)}
              strokeWidth={2}
            />
          ))}
        </svg>

        <ol style={{ marginLeft: svgWidth + 8 }} aria-label="Recent commits across branches">
          {rows.map(({ commit }) => {
            const heads = headsByOid.get(commit.oid) ?? [];
            return (
              <li key={commit.oid} className="flex items-center gap-2 pr-3 text-sm" style={{ height: ROW_H }} title={commit.message}>
                {heads.map((name) => (
                  <span
                    key={name}
                    className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                      name === graph.defaultBranch ? 'bg-indigo-600 text-white' : 'bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200'
                    }`}
                  >
                    {name}
                  </span>
                ))}
                <span className="truncate text-slate-900">{commit.message || '(no message)'}</span>
                <span className="ml-auto shrink-0 pl-3 text-xs text-slate-600">
                  <span className="font-mono">{commit.oid.slice(0, 7)}</span> · {commit.authorLogin ?? commit.authorName ?? 'unknown'} ·{' '}
                  {formatRelative(commit.committedAt)}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

export function CommitGraphCard({ query, className }) {
  return (
    <ChartCard
      title="Commit graph"
      subtitle="Recent commits on the default branch and the most active branches, with merges (as of the last sync)"
      query={query}
      isEmpty={(d) => d.commits.length === 0}
      emptyMessage="No branch history yet. Run a sync to build the commit graph."
      height={240}
      className={className}
    >
      {(graph) => <Graph graph={graph} />}
    </ChartCard>
  );
}
