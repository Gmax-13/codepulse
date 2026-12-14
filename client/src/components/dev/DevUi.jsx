// Small shared pieces for the developer views (review queue, cleanup, structure, architecture).
import { useState } from 'react';
import { laneColors } from '../../theme/palette';
import { GithubAvatar } from '../wrapped/art';

/** Links to the repository on GitHub. */
export const githubUrl = {
  pr: (repo, n) => `https://github.com/${repo}/pull/${n}`,
  issue: (repo, n) => `https://github.com/${repo}/issues/${n}`,
  branch: (repo, name) => `https://github.com/${repo}/tree/${encodeURIComponent(name)}`,
  file: (repo, ref, path) => `https://github.com/${repo}/blob/${encodeURIComponent(ref)}/${path}`,
};

/** Stable color per person (used for "color by owner"). */
export function ownerColor(login) {
  let hash = 0;
  for (const ch of login ?? '') hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return laneColors[hash % laneColors.length];
}

/** Section card for lists (same look as chart cards). */
export function Panel({ title, subtitle, count, action, children, className = '' }) {
  return (
    <section className={`flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm ${className}`}>
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            {title}
            {count != null && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">{count}</span>}
          </h2>
          {subtitle && <p className="mt-0.5 text-sm text-slate-600">{subtitle}</p>}
        </div>
        {action}
      </header>
      <div className="flex-1">{children}</div>
    </section>
  );
}

/** Friendly empty list state. */
export function AllClear({ icon = '🎉', title, message }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 rounded-lg bg-slate-50 px-6 py-8 text-center">
      <span className="text-3xl" aria-hidden="true">{icon}</span>
      <p className="font-medium text-slate-800">{title}</p>
      {message && <p className="text-sm text-slate-600">{message}</p>}
    </div>
  );
}

const PILL_TONES = {
  rose: 'bg-rose-50 text-rose-800 ring-rose-200',
  amber: 'bg-amber-50 text-amber-900 ring-amber-200',
  green: 'bg-green-50 text-green-800 ring-green-200',
  indigo: 'bg-indigo-50 text-indigo-800 ring-indigo-200',
  slate: 'bg-slate-100 text-slate-700 ring-slate-200',
};

export function Pill({ tone = 'slate', children, title }) {
  return (
    <span title={title} className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${PILL_TONES[tone]}`}>
      {children}
    </span>
  );
}

/** Age badge: green under a day, amber under 3 days, rose after. */
export function AgePill({ days, label = 'old' }) {
  const tone = days < 1 ? 'green' : days < 3 ? 'amber' : 'rose';
  return <Pill tone={tone}>{days < 1 ? 'today' : `${days}d ${label}`}</Pill>;
}

/** One row in an action list: avatar, linked title, meta line, trailing pills. */
export function Row({ avatar, href, title, meta, children }) {
  return (
    <li className="flex items-center gap-3 py-3">
      {avatar && <GithubAvatar login={avatar} size={32} className="ring-slate-200" />}
      <div className="min-w-0 flex-1">
        <a href={href} target="_blank" rel="noreferrer" className="block truncate font-medium text-slate-900 hover:text-indigo-700 hover:underline" title={title}>
          {title}
        </a>
        {meta && <p className="truncate text-xs text-slate-600">{meta}</p>}
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">{children}</div>
    </li>
  );
}

export function RowList({ children }) {
  return <ul className="divide-y divide-slate-100">{children}</ul>;
}

/** Code block with a copy button. */
export function CopyBlock({ text, label = 'Copy', className = '' }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className={`relative ${className}`}>
      <pre className="max-h-72 overflow-auto rounded-lg bg-slate-900 p-4 pr-24 font-mono text-xs leading-relaxed text-slate-100">{text}</pre>
      <button
        type="button"
        onClick={copy}
        className="absolute right-2 top-2 rounded-md bg-white/10 px-2.5 py-1 text-xs font-semibold text-white ring-1 ring-white/20 hover:bg-white/20"
      >
        {copied ? 'Copied ✓' : label}
      </button>
    </div>
  );
}

/** Small numeric stat card row. */
export function StatRow({ items }) {
  return (
    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
      {items.map((item) => (
        <div key={item.label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="flex items-center gap-2 text-sm font-medium text-slate-600">
            <span aria-hidden="true">{item.icon}</span>
            {item.label}
          </p>
          <p className={`mt-1 text-3xl font-semibold tabular-nums ${item.highlight ? 'text-rose-700' : 'text-slate-900'}`}>{item.value}</p>
          {item.caption && <p className="text-xs text-slate-600">{item.caption}</p>}
        </div>
      ))}
    </div>
  );
}

export const formatBytes = (bytes) => {
  if (bytes == null) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
};
