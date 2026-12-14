import { useState } from 'react';
import { ResponsiveContainer, Tooltip, Treemap } from 'recharts';
import { useAnalytics } from '../../../api/queries';
import { heatmapScale } from '../../../theme/palette';
import { formatNumber } from '../../../utils/format';
import { Skeleton } from '../../ui/Skeleton';
import { EmptyState, ErrorState } from '../../ui/States';
import { GithubAvatar, languageColor } from '../../wrapped/art';
import { AllClear, CopyBlock, Panel, Pill, StatRow, formatBytes, githubUrl, ownerColor } from '../../dev/DevUi';

const heat = (changes, max) => (changes ? heatmapScale[Math.min(4, Math.max(1, Math.ceil((changes / max) * 4)))] : '#e2e8f0');

function Toggle({ label, value, options, onChange }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-slate-600">{label}</span>
      <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5" role="group" aria-label={label}>
        {options.map(([id, text]) => (
          <button
            key={id}
            type="button"
            aria-pressed={value === id}
            onClick={() => onChange(id)}
            className={`rounded-md px-2.5 py-1 font-medium ${value === id ? 'bg-indigo-600 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

function Cell({ x, y, width, height, name, type, fill, onOpen, path }) {
  if (width <= 0 || height <= 0 || !name) return null;
  const clickable = type === 'dir';
  const maxChars = Math.floor((width - 14) / 7);
  return (
    <g onClick={clickable ? () => onOpen(path) : undefined} style={{ cursor: clickable ? 'pointer' : 'default' }}>
      <rect x={x} y={y} width={width} height={height} rx={6} fill={fill} stroke="#fff" strokeWidth={2} />
      {width > 50 && height > 26 && (
        <text
          x={x + 8}
          y={y + 18}
          fontSize={12}
          fontWeight={700}
          fill="#fff"
          stroke="rgba(15,23,42,0.55)"
          strokeWidth={3}
          paintOrder="stroke"
        >
          {clickable ? '📁 ' : ''}
          {name.length > maxChars ? `${name.slice(0, Math.max(1, maxChars - 1))}…` : name}
        </text>
      )}
    </g>
  );
}

function CellTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const c = payload[0].payload;
  return (
    <div className="max-w-xs rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-lg">
      <p className="break-all font-medium text-slate-900">{c.path}</p>
      <p className="text-slate-600">
        {c.type === 'dir' ? `${formatNumber(c.files)} files · ` : ''}
        {formatBytes(c.bytes)} · {c.changes} changes
      </p>
      {c.topOwner && (
        <p className="text-slate-600">
          Most changes: <span className="font-semibold text-slate-900">@{c.topOwner.login}</span> ({c.topOwner.pct}%)
        </p>
      )}
      {c.risk && <p className="font-semibold text-rose-700">⚠ One person made 80%+ of changes</p>}
      {c.type === 'dir' && <p className="mt-1 text-xs text-indigo-700">Click to open</p>}
    </div>
  );
}

function LanguageBar({ languages }) {
  return (
    <div>
      <div className="flex h-3 overflow-hidden rounded-full bg-slate-100">
        {languages.map((l) => (
          <div key={l.name} style={{ width: `${l.pct}%`, background: languageColor(l.name).bg }} title={`${l.name} ${l.pct}%`} />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-700">
        {languages.map((l) => (
          <span key={l.name} className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full" style={{ background: languageColor(l.name).bg }} aria-hidden="true" />
            {l.name} {l.pct}%
          </span>
        ))}
      </div>
    </div>
  );
}

function Explorer({ repoId, range, repo }) {
  const [path, setPath] = useState('');
  const [sizeBy, setSizeBy] = useState('files');
  const [colorBy, setColorBy] = useState('activity');
  const query = useAnalytics('structure', repoId, range, { path });

  if (query.isPending) return <Skeleton className="h-[460px]" />;
  if (query.isError) return <ErrorState className="py-16" message={query.error.message} onRetry={query.refetch} />;
  const data = query.data;
  if (!data.available) return null;
  if (data.notFound) {
    return (
      <EmptyState
        className="rounded-xl border border-slate-200 bg-white py-16"
        title="That folder no longer exists"
        message="It may have been moved or deleted since the last sync."
        action={
          <button type="button" onClick={() => setPath('')} className="mt-2 text-sm font-medium text-indigo-700 hover:underline">
            Back to the repository root
          </button>
        }
      />
    );
  }

  const max = Math.max(1, ...data.children.map((c) => c.changes));
  const cells = data.children.map((c) => ({
    ...c,
    size: Math.max(1, sizeBy === 'files' ? c.files : c.bytes),
    fill: colorBy === 'activity' ? heat(c.changes, max) : c.topOwner ? ownerColor(c.topOwner.login) : '#94a3b8',
  }));
  const folders = data.children.filter((c) => c.type === 'dir');
  const s = data.summary;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Project explorer</h2>
          <nav className="mt-1 flex flex-wrap items-center gap-1 text-sm" aria-label="Folder path">
            <button type="button" onClick={() => setPath('')} className="font-medium text-indigo-700 hover:underline">
              {repo.name}
            </button>
            {data.breadcrumbs.map((b) => (
              <span key={b.path} className="flex items-center gap-1">
                <span className="text-slate-400" aria-hidden="true">/</span>
                <button type="button" onClick={() => setPath(b.path)} className="font-medium text-indigo-700 hover:underline">
                  {b.name}
                </button>
              </span>
            ))}
          </nav>
        </div>
        <div className="flex flex-wrap gap-4">
          <Toggle label="Size" value={sizeBy} onChange={setSizeBy} options={[['files', 'Files'], ['bytes', 'Bytes']]} />
          <Toggle label="Color" value={colorBy} onChange={setColorBy} options={[['activity', 'Activity'], ['owner', 'Owner']]} />
        </div>
      </header>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_300px]">
        <div className={query.isPlaceholderData ? 'opacity-60 transition-opacity' : ''}>
          {cells.length === 0 ? (
            <EmptyState className="h-[400px]" title="Empty folder" />
          ) : (
            <ResponsiveContainer width="100%" height={420}>
              <Treemap data={cells} dataKey="size" nameKey="name" isAnimationActive={false} content={(props) => <Cell {...props} onOpen={setPath} />}>
                <Tooltip content={(props) => <CellTooltip {...props} />} />
              </Treemap>
            </ResponsiveContainer>
          )}
          <p className="mt-2 text-xs text-slate-600">
            {colorBy === 'activity' ? 'Darker = more changes in the selected range; grey = untouched.' : 'Colored by the person with the most changes; grey = untouched.'}{' '}
            {data.childrenTruncated && 'Showing the 300 largest entries.'}
          </p>
        </div>

        <aside className="space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-2">
            {[
              ['Files', formatNumber(s.files)],
              ['Size', formatBytes(s.bytes)],
              ['Changes', formatNumber(s.changes)],
              ['Untouched', `${s.files ? Math.round((s.coldFiles / s.files) * 100) : 0}%`],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-slate-50 px-3 py-2">
                <p className="text-xs text-slate-600">{label}</p>
                <p className="font-semibold text-slate-900">{value}</p>
              </div>
            ))}
          </div>
          {s.risk && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-rose-800 ring-1 ring-rose-200">
              ⚠ <span className="font-semibold">Bus factor 1:</span> one person made 80%+ of the changes here.
            </p>
          )}
          <div>
            <p className="mb-2 font-semibold text-slate-900">Who knows this code</p>
            {s.owners.length === 0 ? (
              <p className="text-slate-600">No changes in the selected range.</p>
            ) : (
              <ul className="space-y-2">
                {s.owners.map((o) => (
                  <li key={o.login} className="flex items-center gap-2">
                    <GithubAvatar login={o.login} size={26} className="ring-slate-200" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-slate-900">@{o.login}</span>
                      <span className="mt-0.5 block h-1.5 overflow-hidden rounded-full bg-slate-100">
                        <span className="block h-full rounded-full" style={{ width: `${o.pct}%`, background: ownerColor(o.login) }} />
                      </span>
                    </span>
                    <span className="w-10 text-right tabular-nums text-slate-700">{o.pct}%</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {s.languages.length > 0 && (
            <div>
              <p className="mb-2 font-semibold text-slate-900">Languages</p>
              <LanguageBar languages={s.languages} />
            </div>
          )}
          <p className="text-slate-600">
            Tests: <span className="font-semibold text-slate-900">{s.testFiles}</span> test files for{' '}
            <span className="font-semibold text-slate-900">{s.sourceFiles}</span> source files
          </p>
          {folders.length > 0 && (
            <div>
              <p className="mb-1 font-semibold text-slate-900">Folders</p>
              <ul className="max-h-40 space-y-0.5 overflow-auto">
                {folders.map((f) => (
                  <li key={f.path}>
                    <button type="button" onClick={() => setPath(f.path)} className="flex w-full items-center justify-between rounded px-2 py-1 text-left hover:bg-slate-100">
                      <span className="truncate text-indigo-700">📁 {f.name}</span>
                      <span className="text-xs text-slate-600">{formatNumber(f.files)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}

function Bars({ rows, value, max, label, color = '#4f46e5', render }) {
  return (
    <ul className="space-y-2.5">
      {rows.map((row) => (
        <li key={label(row)} className="text-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="truncate font-medium text-slate-900" title={label(row)}>
              {label(row)}
            </span>
            <span className="shrink-0 text-slate-700">{render(row)}</span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full" style={{ width: `${Math.min(100, (value(row) / max) * 100)}%`, background: typeof color === 'function' ? color(row) : color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Insights({ repoId, range, repo }) {
  const query = useAnalytics('structure-insights', repoId, range);
  if (query.isPending) return <Skeleton className="h-96" />;
  if (query.isError) return <ErrorState className="py-16" message={query.error.message} onRetry={query.refetch} />;
  const i = query.data;
  if (!i.available) return null;

  return (
    <div className="space-y-6">
      <StatRow
        items={[
          { icon: '🗂️', label: 'Files', value: formatNumber(i.totals.files), caption: `${formatNumber(i.totals.folders)} folders` },
          { icon: '💾', label: 'Repository size', value: formatBytes(i.totals.bytes), caption: `on ${i.ref}` },
          { icon: '🧊', label: 'Untouched files', value: `${i.totals.coldPct}%`, caption: 'no changes in the selected range' },
          { icon: '🧪', label: 'Test files', value: formatNumber(i.totals.testFiles), caption: `for ${formatNumber(i.totals.sourceFiles)} source files` },
        ]}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Panel title="Languages by size" subtitle="Share of bytes on the default branch">
          {i.languages.length ? <LanguageBar languages={i.languages} /> : <AllClear icon="🤷" title="No recognised languages" />}
        </Panel>

        <Panel title="Hottest folders" subtitle="Most changed folders in the selected range">
          {i.hotFolders.length === 0 ? (
            <AllClear icon="🧊" title="No changes in this range" />
          ) : (
            <Bars rows={i.hotFolders} value={(r) => r.changes} max={i.hotFolders[0].changes} label={(r) => r.path} render={(r) => `${r.changes} changes`} color={(r) => (r.owner ? ownerColor(r.owner.login) : '#94a3b8')} />
          )}
        </Panel>

        <Panel title="Single-owner risk" subtitle="Folders where one person made 80%+ of the changes (bus factor 1)" count={i.singleOwnerRisks.length}>
          {i.singleOwnerRisks.length === 0 ? (
            <AllClear icon="🤝" title="Knowledge is well shared" message="No folder depends on a single person." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {i.singleOwnerRisks.map((r) => (
                <li key={r.path} className="flex items-center gap-3 py-2.5 text-sm">
                  <GithubAvatar login={r.owner.login} size={28} className="ring-slate-200" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-slate-900">{r.path}</span>
                    <span className="text-xs text-slate-600">
                      @{r.owner.login} · {r.changes} changes
                    </span>
                  </span>
                  <Pill tone="rose">{r.owner.pct}%</Pill>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Tests per folder" subtitle="Test files per source file in each top-level folder">
          {i.tests.length === 0 ? (
            <AllClear icon="🤷" title="No source files found" />
          ) : (
            <Bars
              rows={i.tests}
              value={(r) => r.ratio ?? 0}
              max={1}
              label={(r) => r.folder}
              render={(r) => `${r.testFiles} / ${r.sourceFiles}`}
              color={(r) => ((r.ratio ?? 0) >= 0.5 ? '#15803d' : (r.ratio ?? 0) >= 0.2 ? '#b45309' : '#e11d48')}
            />
          )}
        </Panel>

        <Panel title="Largest files" subtitle="Biggest files on the default branch">
          <ul className="divide-y divide-slate-100">
            {i.largestFiles.map((f) => (
              <li key={f.path} className="flex items-center justify-between gap-3 py-2 text-sm">
                <a href={githubUrl.file(repo.fullName, i.ref, f.path)} target="_blank" rel="noreferrer" className="truncate text-indigo-700 hover:underline" title={f.path}>
                  {f.path}
                </a>
                <span className="shrink-0 tabular-nums text-slate-700">{formatBytes(f.bytes)}</span>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="CODEOWNERS draft" subtitle="Generated from who changed each folder most — review before committing to .github/CODEOWNERS">
          <CopyBlock text={i.codeowners} />
        </Panel>
      </div>
      {i.truncated && <p className="text-xs text-slate-600">This repository is very large; only the first 25,000 files were analyzed.</p>}
    </div>
  );
}

export function StructureTab({ repoId, range, repo }) {
  const probe = useAnalytics('structure-insights', repoId, range);
  if (probe.data && !probe.data.available) {
    return (
      <EmptyState
        className="rounded-xl border border-dashed border-slate-300 bg-white py-20"
        title="No file tree yet"
        message="Click Sync to read this repository's files, then the project structure will appear here."
      />
    );
  }
  return (
    <div className="space-y-6">
      <Explorer repoId={repoId} range={range} repo={repo} />
      <Insights repoId={repoId} range={range} repo={repo} />
    </div>
  );
}
