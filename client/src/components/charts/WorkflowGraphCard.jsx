import { useState } from 'react';
import { colors, passRateColor } from '../../theme/palette';
import { formatDuration, formatPercent } from '../../utils/format';
import { layoutDag } from '../../utils/dagLayout';
import { ChartCard } from './ChartCard';

const NODE_W = 176;
const NODE_H = 58;
const COL_GAP = 64;
const ROW_GAP = 18;
const PAD = 4;

const truncate = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** SVG flow diagram of one workflow's jobs, ordered by `needs:`. */
function JobGraph({ workflow }) {
  const { nodes, edges, columnCount, rowCount } = layoutDag(workflow.jobs);
  const pos = new Map(
    nodes.map((n) => [n.id, { x: PAD + n.col * (NODE_W + COL_GAP), y: PAD + n.row * (NODE_H + ROW_GAP) }])
  );
  const width = PAD * 2 + columnCount * NODE_W + Math.max(0, columnCount - 1) * COL_GAP;
  const height = PAD * 2 + rowCount * NODE_H + Math.max(0, rowCount - 1) * ROW_GAP;

  return (
    <div className="overflow-x-auto pb-1">
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={`Job dependency graph for ${workflow.name}: ${workflow.jobs
          .map((j) => `${j.name}${j.needs.length ? ` after ${j.needs.join(', ')}` : ''}`)
          .join('; ')}`}
      >
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill={colors.neutral} />
          </marker>
        </defs>
        {edges.map(({ from, to }) => {
          const a = pos.get(from);
          const b = pos.get(to);
          const x1 = a.x + NODE_W;
          const y1 = a.y + NODE_H / 2;
          const x2 = b.x - 2;
          const y2 = b.y + NODE_H / 2;
          const mid = (x1 + x2) / 2;
          return (
            <path
              key={`${from}-${to}`}
              d={`M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`}
              fill="none"
              stroke={colors.neutral}
              strokeWidth={1.5}
              markerEnd="url(#arrow)"
            />
          );
        })}
        {nodes.map((job) => {
          const { x, y } = pos.get(job.id);
          const color = passRateColor(job.stats?.passRate ?? null);
          return (
            <g key={job.id} transform={`translate(${x}, ${y})`}>
              <title>
                {job.name}
                {job.stats
                  ? ` — ${formatPercent(job.stats.passRate)} pass rate over ${job.stats.runs} runs, avg ${formatDuration(job.stats.avgDurationSec)}`
                  : ' — no runs in this period'}
              </title>
              <rect width={NODE_W} height={NODE_H} rx={10} fill="#fff" stroke="#cbd5e1" />
              <rect width={5} height={NODE_H} rx={2.5} fill={color} />
              <text x={16} y={23} fontSize={13} fontWeight={600} fill="#0f172a">
                {truncate(job.name, 20)}
              </text>
              <text x={16} y={43} fontSize={12} fill={colors.axis}>
                {job.stats
                  ? `${formatPercent(job.stats.passRate)} pass · ${formatDuration(job.stats.avgDurationSec)}`
                  : 'No runs in range'}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function WorkflowGraphCard({ graphQuery, healthQuery, className }) {
  const [selectedId, setSelectedId] = useState(null);
  const healthByWorkflow = new Map((healthQuery.data?.workflows ?? []).map((w) => [w.workflowId, w]));

  return (
    <ChartCard
      title="Workflow job graph"
      subtitle="Jobs in the order they run (from the workflow's needs:), with pass rate and average duration"
      query={graphQuery}
      isEmpty={(d) => d.workflows.length === 0}
      emptyMessage="No GitHub Actions workflows found in this repository."
      height={200}
      className={className}
    >
      {({ workflows }) => {
        const selected = workflows.find((w) => w.workflowId === selectedId) ?? workflows[0];
        return (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Workflow">
              {workflows.map((wf) => {
                const health = healthByWorkflow.get(wf.workflowId);
                const active = wf.workflowId === selected.workflowId;
                return (
                  <button
                    key={wf.workflowId}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedId(wf.workflowId)}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition-colors ${
                      active ? 'border-indigo-600 bg-indigo-50 text-indigo-900' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="h-2 w-2 rounded-full" style={{ background: passRateColor(health?.passRate ?? null) }} aria-hidden="true" />
                    <span className="font-medium">{wf.name}</span>
                    {health && (
                      <span className="text-xs text-slate-600">
                        {formatPercent(health.passRate)} · {formatDuration(health.avgDurationSec)} · {health.runs} runs
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {selected.parseError ? (
              <p className="rounded-lg bg-slate-50 px-4 py-6 text-center text-sm text-slate-600">
                Could not read the jobs of <span className="font-medium">{selected.path}</span>: {selected.parseError}
              </p>
            ) : (
              <JobGraph workflow={selected} />
            )}

            <div className="flex flex-wrap gap-4 text-xs text-slate-600" aria-hidden="true">
              {[
                ['≥ 90% pass', passRateColor(95)],
                ['70–89%', passRateColor(80)],
                ['< 70%', passRateColor(10)],
                ['No runs', passRateColor(null)],
              ].map(([label, color]) => (
                <span key={label} className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} />
                  {label}
                </span>
              ))}
            </div>
          </div>
        );
      }}
    </ChartCard>
  );
}
