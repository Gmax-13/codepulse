import { useRef, useState } from 'react';
import { formatNumber } from '../../utils/format';
import { downloadDataUrl, nodeToPng, safeFileName } from '../../utils/download';
import { PERSONALITIES, monthName } from './wrappedText';
import { languageColor } from './art';

function Stat({ icon, label, value, sub, tint }) {
  return (
    <div className="relative overflow-hidden rounded-2xl px-3.5 py-3" style={{ background: tint }}>
      <span className="absolute -right-1 -top-1 text-3xl opacity-90" aria-hidden="true">
        {icon}
      </span>
      <p className="text-[11px] font-bold uppercase tracking-widest text-slate-700">{label}</p>
      <p className="mt-0.5 truncate pr-6 text-xl font-black text-slate-900" title={String(value)}>
        {value}
      </p>
      {sub && <p className="truncate text-xs font-medium text-slate-700">{sub}</p>}
    </div>
  );
}

/** The shareable recap card (last slide), downloadable as a PNG. */
export function SummaryCard({ data, repoName, onClose, onRestart }) {
  const cardRef = useRef(null);
  const [state, setState] = useState('idle'); // idle | saving | error
  const personality = data.personality ? PERSONALITIES[data.personality.type] : null;
  const topLanguage = data.languages[0];

  async function download() {
    setState('saving');
    try {
      const dataUrl = await nodeToPng(cardRef.current, { backgroundColor: '#ffffff' });
      downloadDataUrl(dataUrl, `codepulse-wrapped-${data.year}-${safeFileName(repoName)}${data.scope === 'me' ? `-${data.login}` : ''}.png`);
      setState('idle');
    } catch {
      setState('error');
    }
  }

  // Pastel tiles (dark text on light tints keeps contrast high).
  const stats = [
    { icon: '💾', label: 'Commits', value: formatNumber(data.commits.total), sub: `${data.commits.activeDays} active days`, tint: '#ede9fe' },
    { icon: '🔀', label: 'PRs merged', value: formatNumber(data.pullRequests.merged), tint: '#e0f2fe' },
    data.streak && { icon: '🔥', label: 'Best streak', value: `${data.streak.days} days`, tint: '#ffe4e6' },
    topLanguage && { icon: '🗣️', label: 'Top language', value: topLanguage.name, sub: `${topLanguage.pct}% of changes`, tint: '#fef9c3' },
    personality && { icon: personality.icon, label: 'Personality', value: personality.title, tint: '#ccfbf1' },
    data.busiestMonth && { icon: '📆', label: 'Busiest month', value: monthName(data.busiestMonth.month), tint: '#ffedd5' },
    data.topFiles[0] && { icon: '💿', label: 'On repeat', value: data.topFiles[0].path.split('/').pop(), sub: `${data.topFiles[0].commits} commits`, tint: '#fce7f3' },
    data.ci
      ? { icon: '⚙️', label: 'CI runs', value: formatNumber(data.ci.runs), sub: data.ci.passRate != null ? `${data.ci.passRate}% passed` : null, tint: '#dcfce7' }
      : { icon: '👀', label: 'Reviews', value: formatNumber(data.reviews.given), tint: '#dcfce7' },
  ].filter(Boolean);

  return (
    <div className="cp-slide-in">
      <div ref={cardRef} className="overflow-hidden rounded-[1.75rem] bg-white shadow-[0_25px_60px_-15px_rgba(67,56,202,0.45)] ring-1 ring-slate-200">
        <div
          className="relative overflow-hidden px-5 pb-6 pt-5 text-white"
          style={{
            background:
              'radial-gradient(120% 90% at 0% 0%, #6d28d9 0%, transparent 60%), radial-gradient(100% 80% at 100% 100%, #be185d 0%, transparent 55%), #1e1b4b',
          }}
        >
          <span className="absolute -right-3 -top-3 rotate-12 text-6xl" aria-hidden="true">🚀</span>
          <span className="absolute bottom-2 right-16 -rotate-12 text-3xl" aria-hidden="true">✨</span>
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-indigo-100">CodePulse Wrapped</p>
          <p className="mt-1 text-5xl font-black leading-none tracking-tighter">
            {data.year}
            <span className="ml-2 text-amber-300">in code</span>
          </p>
          <p className="mt-2 truncate text-sm font-medium text-indigo-100">
            {repoName}
            {data.scope === 'me' ? ` · @${data.login}` : ''}
          </p>
          {topLanguage && (
            <span
              className="mt-3 inline-block rounded-full px-3 py-1 text-xs font-extrabold"
              style={{ background: languageColor(topLanguage.name).bg, color: languageColor(topLanguage.name).fg }}
            >
              {topLanguage.name} · {topLanguage.pct}%
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 p-3">
          {stats.map((s) => (
            <Stat key={s.label} {...s} />
          ))}
        </div>
        <p className="pb-3 text-center text-[11px] font-semibold text-slate-600">Made with CodePulse</p>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2" data-export-ignore="true">
        <button
          type="button"
          onClick={download}
          disabled={state === 'saving'}
          className="rounded-full bg-indigo-600 px-5 py-2.5 text-sm font-extrabold text-white shadow-lg shadow-indigo-600/30 transition hover:scale-[1.03] hover:bg-indigo-700 disabled:opacity-60"
        >
          {state === 'saving' ? 'Saving…' : '⬇ Download image'}
        </button>
        <button type="button" onClick={onRestart} className="rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50">
          ↺ Replay
        </button>
        <button type="button" onClick={onClose} className="rounded-full px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-white/70">
          Back to dashboard
        </button>
      </div>
      {state === 'error' && (
        <p className="mt-2 text-sm text-rose-700" role="alert">
          Could not create the image. Please try again.
        </p>
      )}
    </div>
  );
}
