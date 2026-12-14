// Hand-made illustrations for the Wrapped slides (inline SVG/CSS — no external assets to load).
import { useState } from 'react';
import { initials } from './wrappedText';

const delay = (ms) => ({ animationDelay: `${ms}ms` });

/** A code editor window whose lines "type" themselves in. */
export function CodeWindow({ className = '' }) {
  const lines = [
    { indent: 0, parts: [['#f472b6', 22], ['#93c5fd', 38]] },
    { indent: 1, parts: [['#fde68a', 18], ['#e2e8f0', 30], ['#86efac', 20]] },
    { indent: 2, parts: [['#c4b5fd', 26], ['#e2e8f0', 24]] },
    { indent: 2, parts: [['#86efac', 34], ['#fda4af', 16]] },
    { indent: 1, parts: [['#93c5fd', 20]] },
    { indent: 0, parts: [['#f472b6', 12]] },
  ];
  return (
    <div className={`cp-pop w-full max-w-[290px] rotate-[-3deg] rounded-2xl bg-slate-900/90 p-4 shadow-2xl ring-1 ring-white/10 ${className}`} aria-hidden="true">
      <div className="mb-3 flex gap-1.5">
        <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
        <span className="h-2.5 w-2.5 rounded-full bg-amber-300" />
        <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
      </div>
      <div className="space-y-2">
        {lines.map((line, i) => (
          <div key={i} className="flex overflow-hidden" style={{ paddingLeft: line.indent * 14 }}>
            <div className="cp-type flex gap-1.5 overflow-hidden whitespace-nowrap" style={delay(200 + i * 180)}>
              {line.parts.map(([color, width], j) => (
                <span key={j} className="inline-block h-2 shrink-0 rounded-full" style={{ background: color, width }} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** A tear-off calendar page. */
export function CalendarPage({ month, day, weekday }) {
  return (
    <div className="cp-pop relative w-36 overflow-hidden rounded-2xl bg-white text-center shadow-2xl ring-1 ring-black/5" aria-hidden="true" style={{ '--cp-rot': '4deg' }}>
      <div className="bg-rose-600 py-2 text-sm font-bold uppercase tracking-widest text-white">{month}</div>
      <div className="py-2 text-6xl font-black leading-none text-slate-900">{day}</div>
      <div className="pb-3 text-sm font-semibold text-slate-600">{weekday}</div>
      <div className="absolute left-1/2 top-0 flex -translate-x-1/2 gap-10">
        <span className="-mt-1 h-3 w-3 rounded-full bg-rose-900" />
        <span className="-mt-1 h-3 w-3 rounded-full bg-rose-900" />
      </div>
    </div>
  );
}

/** A flickering flame. */
export function Flame({ size = 150 }) {
  return (
    <div className="relative" style={{ width: size, height: size * 1.3 }} aria-hidden="true">
      <div className="absolute inset-x-0 bottom-0 mx-auto h-2/3 w-2/3 rounded-full bg-orange-500/50 blur-2xl" />
      <svg viewBox="0 0 120 160" className="relative h-full w-full">
        <g className="cp-flicker" style={{ transformBox: 'fill-box' }}>
          <path d="M60 4C70 40 108 56 108 100c0 34-22 56-48 56S12 134 12 100c0-28 18-40 26-64 6 20 14 24 18 26 0-22-4-40 4-58z" fill="#f97316" />
        </g>
        <g className="cp-flicker" style={{ transformBox: 'fill-box', animationDelay: '-0.4s' }}>
          <path d="M60 50c6 26 32 38 32 62 0 24-14 38-32 38s-32-14-32-36c0-18 12-26 16-40 4 14 10 18 14 18 0-14-2-28 2-42z" fill="#fbbf24" />
        </g>
        <g className="cp-flicker" style={{ transformBox: 'fill-box', animationDelay: '-0.8s' }}>
          <path d="M60 96c4 16 18 22 18 36 0 12-8 20-18 20s-18-8-18-18c0-12 10-18 14-30z" fill="#fef9c3" />
        </g>
      </svg>
    </div>
  );
}

/** A spinning vinyl record — "on repeat". */
export function Vinyl({ size = 150, label = '#6366f1' }) {
  return (
    <div className="cp-pop relative" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 200 200" className="cp-spin h-full w-full drop-shadow-2xl">
        <circle cx="100" cy="100" r="98" fill="#0f172a" />
        {[88, 78, 68, 58, 50].map((r) => (
          <circle key={r} cx="100" cy="100" r={r} fill="none" stroke="#334155" strokeWidth="1.5" />
        ))}
        <path d="M100 8a92 92 0 0 1 80 46" stroke="#ffffff" strokeOpacity="0.18" strokeWidth="10" fill="none" strokeLinecap="round" />
        <circle cx="100" cy="100" r="36" fill={label} />
        <circle cx="100" cy="100" r="36" fill="url(#vinyl-shade)" />
        <text x="100" y="98" textAnchor="middle" fontSize="11" fontWeight="800" fill="#fff">CODE</text>
        <text x="100" y="112" textAnchor="middle" fontSize="9" fill="#fff" opacity="0.85">on repeat</text>
        <circle cx="100" cy="100" r="4" fill="#0f172a" />
        <defs>
          <radialGradient id="vinyl-shade">
            <stop offset="0.6" stopColor="#000" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity="0.35" />
          </radialGradient>
        </defs>
      </svg>
    </div>
  );
}

/** A rocket mid-launch. */
export function Rocket({ size = 120 }) {
  return (
    <div style={{ width: size, height: size * 1.4 }} aria-hidden="true">
      <svg viewBox="0 0 100 170" className="cp-launch h-full w-full overflow-visible drop-shadow-xl">
        <g className="cp-exhaust" style={{ transformBox: 'fill-box' }}>
          <path d="M36 112Q50 168 64 112Z" fill="#f59e0b" />
          <path d="M42 112Q50 148 58 112Z" fill="#fef08a" />
        </g>
        <path d="M26 74 8 112l20-8zM74 74l18 38-20-8z" fill="#f43f5e" />
        <path d="M50 4c20 20 26 52 24 100H26C24 56 30 24 50 4z" fill="#f8fafc" />
        <path d="M50 4c8 8 14 18 18 30H32C36 22 42 12 50 4z" fill="#f43f5e" />
        <circle cx="50" cy="58" r="11" fill="#38bdf8" stroke="#1e293b" strokeWidth="4" />
        <rect x="34" y="102" width="32" height="10" rx="3" fill="#94a3b8" />
      </svg>
    </div>
  );
}

function gearPath(cx, cy, outer, inner, teeth) {
  const step = (Math.PI * 2) / teeth;
  let d = '';
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const pts = [
      [inner, a],
      [outer, a + step * 0.15],
      [outer, a + step * 0.45],
      [inner, a + step * 0.6],
    ];
    for (const [r, ang] of pts) {
      d += `${d ? 'L' : 'M'}${(cx + r * Math.cos(ang)).toFixed(1)} ${(cy + r * Math.sin(ang)).toFixed(1)}`;
    }
  }
  return `${d}Z`;
}

/** Two interlocking gears turning. */
export function Gears({ size = 170 }) {
  return (
    <div className="cp-pop" style={{ width: size, height: size * 0.8 }} aria-hidden="true">
      <svg viewBox="0 0 200 160" className="h-full w-full drop-shadow-xl">
        <g className="cp-spin" style={{ transformOrigin: '70px 85px' }}>
          <path d={gearPath(70, 85, 58, 46, 12)} fill="#fde68a" />
          <circle cx="70" cy="85" r="18" fill="#7c2d12" />
        </g>
        <g className="cp-spin-rev" style={{ transformOrigin: '148px 52px' }}>
          <path d={gearPath(148, 52, 38, 29, 9)} fill="#fda4af" />
          <circle cx="148" cy="52" r="11" fill="#7c2d12" />
        </g>
      </svg>
    </div>
  );
}

/** Floating code-review comment bubbles. */
export function ReviewBubbles() {
  const bubbles = [
    { text: 'LGTM ✅', cls: 'left-0 top-0 bg-white text-slate-900', rot: '-6deg', d: 100 },
    { text: 'nit: rename this?', cls: 'right-0 top-10 bg-emerald-700 text-white', rot: '5deg', d: 350 },
    { text: 'Ship it 🚀', cls: 'left-6 top-24 bg-teal-900 text-white', rot: '-3deg', d: 600 },
  ];
  return (
    <div className="relative h-36 w-full max-w-[300px]" aria-hidden="true">
      {bubbles.map((b) => (
        <span
          key={b.text}
          className={`cp-pop absolute rounded-2xl px-4 py-2 text-base font-bold shadow-lg ${b.cls}`}
          style={{ '--cp-rot': b.rot, ...delay(b.d) }}
        >
          <span className="cp-float inline-block" style={{ '--cp-rot': '0deg', animationDelay: `${b.d}ms` }}>
            {b.text}
          </span>
        </span>
      ))}
    </div>
  );
}

/** Big glowing emblem with icons orbiting it (personality slide). */
export function Emblem({ icon, orbit = [] }) {
  return (
    <div className="cp-pop relative mx-auto flex h-48 w-48 items-center justify-center" aria-hidden="true">
      <div className="absolute inset-4 rounded-full bg-white/25 blur-2xl" />
      <div className="absolute inset-6 rounded-full bg-white/15 ring-2 ring-white/40" />
      <span className="cp-float relative text-8xl drop-shadow-xl">{icon}</span>
      <div className="cp-spin absolute inset-0" style={{ animationDuration: '14s' }}>
        {orbit.map((o, i) => {
          const angle = (i / orbit.length) * Math.PI * 2;
          return (
            <span
              key={o}
              className="absolute text-3xl"
              style={{ left: `${50 + 46 * Math.cos(angle)}%`, top: `${50 + 46 * Math.sin(angle)}%`, transform: 'translate(-50%, -50%)' }}
            >
              {o}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/** A tilted sticker (emoji or short text) that pops in and floats. */
export function Sticker({ children, className = '', rotate = 0, delayMs = 0 }) {
  return (
    <span className={`cp-pop absolute select-none ${className}`} style={{ '--cp-rot': `${rotate}deg`, ...delay(delayMs) }} aria-hidden="true">
      <span className="cp-float inline-block" style={{ '--cp-rot': '0deg', animationDelay: `${delayMs * 2}ms` }}>
        {children}
      </span>
    </span>
  );
}

// Linguist-style language colors.
const LANGUAGE_COLORS = {
  JavaScript: '#f1e05a', TypeScript: '#3178c6', Python: '#3572a5', Java: '#b07219', Kotlin: '#a97bff', Go: '#00add8',
  Ruby: '#701516', Rust: '#dea584', PHP: '#4f5d95', 'C#': '#178600', C: '#555555', 'C++': '#f34b7d', 'C/C++': '#f34b7d',
  Swift: '#f05138', Dart: '#00b4ab', Vue: '#41b883', Svelte: '#ff3e00', HTML: '#e34c26', CSS: '#663399',
  Markdown: '#083fa1', JSON: '#292929', YAML: '#cb171e', Shell: '#89e051', SQL: '#e38c00', Docker: '#384d54',
};

const hexLuminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export function languageColor(name) {
  const bg = LANGUAGE_COLORS[name] ?? '#6366f1';
  return { bg, fg: hexLuminance(bg) > 0.35 ? '#0f172a' : '#ffffff' };
}

/** Languages as a cluster of bubbles sized by share. */
export function LanguageBubbles({ languages }) {
  const layout = [
    { x: 30, y: 52 },
    { x: 74, y: 30 },
    { x: 76, y: 78 },
  ];
  return (
    <div className="relative mx-auto h-60 w-full max-w-[320px]" aria-hidden="true">
      {languages.map((l, i) => {
        const size = 96 + (l.pct / 100) * 110;
        const { bg, fg } = languageColor(l.name);
        return (
          <div
            key={l.name}
            className="cp-pop absolute flex flex-col items-center justify-center rounded-full text-center shadow-xl"
            style={{
              width: size,
              height: size,
              left: `${layout[i].x}%`,
              top: `${layout[i].y}%`,
              marginLeft: -size / 2,
              marginTop: -size / 2,
              background: `radial-gradient(circle at 30% 25%, rgba(255,255,255,0.35), transparent 55%), ${bg}`,
              color: fg,
              ...delay(250 + i * 200),
            }}
          >
            <span className="text-2xl font-black leading-none">{l.pct}%</span>
            <span className="mt-1 px-2 text-sm font-bold leading-tight">{l.name}</span>
          </div>
        );
      })}
    </div>
  );
}

const AVATAR_LOGIN = /^[A-Za-z0-9-]+$/; // real GitHub logins only (not git author names or bots)

/** GitHub avatar with an initials fallback. */
export function GithubAvatar({ login, size = 44, className = '' }) {
  const [failed, setFailed] = useState(false);
  const usable = AVATAR_LOGIN.test(login) && !failed;
  return usable ? (
    <img
      src={`https://github.com/${login}.png?size=${size * 2}`}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      onError={() => setFailed(true)}
      className={`shrink-0 rounded-full bg-white object-cover ring-2 ring-white/70 ${className}`}
      style={{ width: size, height: size }}
    />
  ) : (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full bg-white font-bold text-slate-900 ring-2 ring-white/70 ${className}`}
      style={{ width: size, height: size, fontSize: size * 0.36 }}
      aria-hidden="true"
    >
      {initials(login)}
    </span>
  );
}
