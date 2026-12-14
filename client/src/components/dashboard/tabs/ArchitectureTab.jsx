import { useMemo, useRef, useState } from 'react';
import { useAnalytics, useGenerateArchitecture } from '../../../api/queries';
import { formatNumber, formatRelative } from '../../../utils/format';
import { SIZES, layoutArchitecture, toMermaid } from '../../../utils/archLayout';
import { downloadDataUrl, safeFileName } from '../../../utils/download';
import { Button } from '../../ui/Button';
import { Skeleton } from '../../ui/Skeleton';
import { Alert, ErrorState } from '../../ui/States';
import { CopyBlock, Panel, Pill } from '../../dev/DevUi';

const KIND_STYLE = {
  frontend: { label: 'Frontend', fill: '#eef2ff', stroke: '#6366f1', text: '#3730a3' },
  mobile: { label: 'Mobile app', fill: '#eef2ff', stroke: '#6366f1', text: '#3730a3' },
  desktop: { label: 'Desktop app', fill: '#eef2ff', stroke: '#6366f1', text: '#3730a3' },
  fullstack: { label: 'Full-stack', fill: '#f5f3ff', stroke: '#7c3aed', text: '#5b21b6' },
  backend: { label: 'Backend', fill: '#f0fdfa', stroke: '#0d9488', text: '#115e59' },
  service: { label: 'Service', fill: '#f8fafc', stroke: '#64748b', text: '#334155' },
};
const CATEGORY = {
  database: { icon: '🗄️', label: 'Database', color: '#b45309' },
  cache: { icon: '⚡', label: 'Cache', color: '#be123c' },
  search: { icon: '🔎', label: 'Search', color: '#0369a1' },
  queue: { icon: '📨', label: 'Queue', color: '#7c3aed' },
  service: { icon: '☁️', label: 'External API', color: '#0f766e' },
  payments: { icon: '💳', label: 'Payments', color: '#4338ca' },
  cloud: { icon: '☁️', label: 'Cloud', color: '#0369a1' },
  storage: { icon: '📦', label: 'Storage', color: '#a16207' },
  ai: { icon: '🤖', label: 'AI API', color: '#9333ea' },
  email: { icon: '✉️', label: 'Email', color: '#0f766e' },
  monitoring: { icon: '📈', label: 'Monitoring', color: '#be185d' },
  proxy: { icon: '🌐', label: 'Proxy', color: '#475569' },
};
const EDGE_STYLE = {
  import: { stroke: '#64748b', dash: null, label: 'imports' },
  uses: { stroke: '#4f46e5', dash: null, label: 'uses' },
  http: { stroke: '#0d9488', dash: '7 5', label: 'calls over HTTP (inferred)' },
  declared: { stroke: '#94a3b8', dash: '3 4', label: 'declared dependency' },
};
const PAD = 24;

function Diagram({ model, svgRef }) {
  const layout = useMemo(() => layoutArchitecture(model), [model]);
  const [focus, setFocus] = useState(null);
  const connected = (e) => !focus || e.from === focus || e.to === focus;
  const width = layout.width + PAD * 2;
  const height = layout.height + PAD * 2;
  const strokeWidth = (count) => Math.min(5, 1.2 + Math.log2(count + 1) * 0.8);

  return (
    <div className="overflow-auto rounded-lg border border-slate-100 bg-slate-50/60">
      <svg
        ref={svgRef}
        xmlns="http://www.w3.org/2000/svg"
        width={width}
        height={height}
        viewBox={`${-PAD} ${-PAD} ${width} ${height}`}
        role="img"
        aria-label={`Architecture: ${model.apps.map((a) => `${a.name} (${KIND_STYLE[a.kind]?.label ?? a.kind})`).join(', ')}; external systems: ${model.externals.map((e) => e.name).join(', ') || 'none'}`}
        style={{ fontFamily: 'ui-sans-serif, system-ui, sans-serif' }}
      >
        <defs>
          {Object.entries(EDGE_STYLE).map(([kind, s]) => (
            <marker key={kind} id={`arrow-${kind}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M0 0 L10 5 L0 10 z" fill={s.stroke} />
            </marker>
          ))}
        </defs>

        {/* App containers */}
        {layout.apps.map((app) => {
          const style = KIND_STYLE[app.kind] ?? KIND_STYLE.service;
          const badges = [...app.frameworks, ...app.tools].slice(0, 4).join(' · ');
          return (
            <g key={app.id} onMouseEnter={() => setFocus(app.id)} onMouseLeave={() => setFocus(null)}>
              <rect x={app.x} y={app.y} width={app.w} height={app.h} rx={14} fill={style.fill} stroke={style.stroke} strokeWidth={1.5} />
              <text x={app.x + 16} y={app.y + 24} fontSize={15} fontWeight={800} fill="#0f172a">
                {app.name}
                {app.containerized ? ' 🐳' : ''}
              </text>
              <text x={app.x + 16} y={app.y + 43} fontSize={11.5} fontWeight={600} fill={style.text}>
                {style.label}
                {app.language ? ` · ${app.language}` : ''}
                {badges ? ` · ${badges}` : ''}
              </text>
              <title>{`${app.name}: ${app.files} source files${app.path ? ` in ${app.path}/` : ''}`}</title>
            </g>
          );
        })}

        {/* Edges (under the boxes' text) */}
        {layout.edges.map((e) => {
          const s = EDGE_STYLE[e.kind];
          const on = connected(e);
          return (
            <path
              key={`${e.from}-${e.to}-${e.kind}`}
              d={e.path}
              fill="none"
              stroke={s.stroke}
              strokeWidth={strokeWidth(e.count)}
              strokeDasharray={s.dash ?? undefined}
              markerEnd={`url(#arrow-${e.kind})`}
              opacity={on ? (e.sameApp ? 0.75 : 0.95) : 0.1}
              style={{ transition: 'opacity 150ms' }}
            >
              <title>{`${e.from.split(':').pop()} → ${e.to.split(':').pop()}: ${s.label}${e.kind === 'import' || e.kind === 'uses' ? ` (${e.count} import${e.count === 1 ? '' : 's'})` : ''}`}</title>
            </path>
          );
        })}

        {/* Modules */}
        {layout.apps.flatMap((app) =>
          app.modules.map((m) => {
            const style = KIND_STYLE[app.kind] ?? KIND_STYLE.service;
            const dim = focus && focus !== m.id && !layout.edges.some((e) => (e.from === focus && e.to === m.id) || (e.to === focus && e.from === m.id));
            return (
              <g key={m.id} onMouseEnter={() => setFocus(m.id)} onMouseLeave={() => setFocus(null)} opacity={dim ? 0.35 : 1} style={{ transition: 'opacity 150ms', cursor: 'default' }}>
                <rect x={m.x} y={m.y} width={SIZES.moduleW} height={SIZES.moduleH} rx={9} fill="#fff" stroke={style.stroke} strokeOpacity={0.55} />
                <text x={m.x + 12} y={m.y + 17} fontSize={12.5} fontWeight={700} fill="#0f172a">
                  {m.name.length > 18 ? `${m.name.slice(0, 17)}…` : m.name}
                </text>
                <text x={m.x + 12} y={m.y + 31} fontSize={10.5} fill="#475569">
                  {formatNumber(m.files)} file{m.files === 1 ? '' : 's'}
                </text>
                <title>{`${m.name} — ${m.files} source files`}</title>
              </g>
            );
          })
        )}

        {/* External systems */}
        {layout.externals.map((ext) => {
          const cat = CATEGORY[ext.category] ?? CATEGORY.service;
          const dim = focus && focus !== ext.id && !layout.edges.some((e) => e.to === ext.id && e.from === focus);
          return (
            <g key={ext.id} onMouseEnter={() => setFocus(ext.id)} onMouseLeave={() => setFocus(null)} opacity={dim ? 0.35 : 1} style={{ transition: 'opacity 150ms' }}>
              <rect x={ext.x} y={ext.y} width={ext.w} height={ext.h} rx={ext.category === 'database' ? 22 : 10} fill="#fff" stroke={cat.color} strokeWidth={1.6} />
              <text x={ext.x + 14} y={ext.y + 21} fontSize={13} fontWeight={800} fill="#0f172a">
                {cat.icon} {ext.name}
              </text>
              <text x={ext.x + 14} y={ext.y + 37} fontSize={10.5} fill="#475569">
                {cat.label}
                {ext.sources.includes('docker-compose') ? ' · in docker-compose' : ''}
              </text>
              <title>{`${ext.name} — found in: ${ext.sources.join(', ')}`}</title>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-700">
      {Object.entries(EDGE_STYLE).map(([kind, s]) => (
        <span key={kind} className="flex items-center gap-2">
          <svg width="30" height="8" aria-hidden="true">
            <line x1="0" y1="4" x2="30" y2="4" stroke={s.stroke} strokeWidth="2" strokeDasharray={s.dash ?? undefined} />
          </svg>
          {s.label}
        </span>
      ))}
      <span>Hover a box to highlight its connections.</span>
    </div>
  );
}

export function ArchitectureTab({ repoId, repo }) {
  const query = useAnalytics('architecture', repoId, 30);
  const generate = useGenerateArchitecture(repoId);
  const svgRef = useRef(null);
  const [showMermaid, setShowMermaid] = useState(false);

  if (query.isPending) return <Skeleton className="h-[520px]" />;
  if (query.isError) return <ErrorState className="py-16" message={query.error.message} onRetry={query.refetch} />;

  const model = query.data;
  const run = () => generate.mutate();

  if (!model.available) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
        <p className="text-5xl" aria-hidden="true">🗺️</p>
        <h2 className="mt-4 text-xl font-semibold text-slate-900">Generate an architecture diagram</h2>
        <p className="mx-auto mt-2 max-w-xl text-slate-600">
          CodePulse reads this repository once — its manifests, imports, docker-compose and CI files — and draws how the apps, modules, databases and
          services connect. Rule-based, no AI. Takes a few seconds and is saved until you regenerate it.
        </p>
        {generate.isError && (
          <div className="mx-auto mt-4 max-w-md">
            <Alert>{generate.error.message}</Alert>
          </div>
        )}
        <Button className="mt-6" onClick={run} loading={generate.isPending}>
          {generate.isPending ? 'Reading the code…' : 'Generate diagram'}
        </Button>
      </div>
    );
  }

  const downloadSvg = () => {
    const source = new XMLSerializer().serializeToString(svgRef.current);
    const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
    downloadDataUrl(url, `codepulse-architecture-${safeFileName(repo.fullName)}.svg`);
  };
  const st = model.stats;

  return (
    <div className="space-y-6">
      <Panel
        title="Architecture"
        subtitle={`Generated ${formatRelative(model.generatedAt)} from ${model.ref} · ${model.apps.length} app${model.apps.length === 1 ? '' : 's'} · ${model.modules.length} modules · ${model.externals.length} external systems${st.importsAnalyzed ? ` · ${formatNumber(st.importsResolved)} of ${formatNumber(st.importsFound)} imports mapped` : ''}`}
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowMermaid((v) => !v)}>
              {showMermaid ? 'Hide Mermaid' : 'Copy as Mermaid'}
            </Button>
            <Button variant="secondary" size="sm" onClick={downloadSvg}>
              Download SVG
            </Button>
            <Button size="sm" onClick={run} loading={generate.isPending}>
              {generate.isPending ? 'Regenerating…' : 'Regenerate'}
            </Button>
          </div>
        }
      >
        {generate.isError && (
          <div className="mb-4">
            <Alert>{generate.error.message}</Alert>
          </div>
        )}
        {model.note && (
          <div className="mb-4">
            <Alert tone="warning">{model.note}</Alert>
          </div>
        )}
        {showMermaid && (
          <div className="mb-4">
            <p className="mb-2 text-sm text-slate-700">Paste into a README or any Markdown viewer that renders Mermaid:</p>
            <CopyBlock text={`\`\`\`mermaid\n${toMermaid(model)}\n\`\`\``} label="Copy Mermaid" />
          </div>
        )}
        {model.apps.length === 0 ? (
          <p className="py-10 text-center text-slate-600">No source code was found to diagram.</p>
        ) : (
          <>
            <Diagram model={model} svgRef={svgRef} />
            <div className="mt-3">
              <Legend />
            </div>
          </>
        )}
      </Panel>

      {(model.delivery.ci.length > 0 || model.delivery.deploy.length > 0) && (
        <Panel title="Build & delivery" subtitle="Detected from workflow and deployment files">
          <div className="flex flex-wrap gap-2">
            {model.delivery.deploy.map((d) => (
              <Pill key={d} tone="indigo">🚀 {d}</Pill>
            ))}
            {model.delivery.ci.map((w) => (
              <Pill key={w} tone="green">⚙️ Workflow: {w}</Pill>
            ))}
          </div>
        </Panel>
      )}
    </div>
  );
}
