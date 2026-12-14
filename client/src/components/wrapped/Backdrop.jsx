// Animated slide background: drifting color blobs, film grain and twinkling sparkles. Purely decorative.

// Fixed positions so sparkles don't jump around between renders.
const SPARKLES = [
  { x: 12, y: 18, s: 10, d: 0 },
  { x: 84, y: 12, s: 14, d: 0.8 },
  { x: 72, y: 38, s: 8, d: 1.6 },
  { x: 20, y: 62, s: 12, d: 2.2 },
  { x: 88, y: 70, s: 10, d: 0.4 },
  { x: 46, y: 88, s: 8, d: 1.2 },
  { x: 8, y: 86, s: 9, d: 2.6 },
];

export function Sparkle({ size = 12, color = '#fff', className = '', style }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={className} style={style} aria-hidden="true">
      <path d="M12 0c.6 5.6 2.9 9.4 12 12-9.1 2.6-11.4 6.4-12 12-.6-5.6-2.9-9.4-12-12 9.1-2.6 11.4-6.4 12-12z" fill={color} />
    </svg>
  );
}

export function Backdrop({ theme }) {
  const [a, b, c] = theme.blobs;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <div className="cp-blob-a absolute -left-20 -top-16 h-72 w-72 rounded-full opacity-70 blur-3xl" style={{ background: a }} />
      <div className="cp-blob-b absolute -right-24 top-1/3 h-80 w-80 rounded-full opacity-60 blur-3xl" style={{ background: b }} />
      <div className="cp-blob-a absolute -bottom-24 left-1/4 h-72 w-72 rounded-full opacity-60 blur-3xl" style={{ background: c, animationDelay: '-6s' }} />
      <div className={`cp-noise absolute inset-0 ${theme.dark ? 'opacity-[0.12] mix-blend-overlay' : 'opacity-[0.06] mix-blend-multiply'}`} />
      {SPARKLES.map((p, i) => (
        <Sparkle
          key={i}
          size={p.s}
          color={theme.sparkle}
          className="cp-twinkle absolute"
          style={{ left: `${p.x}%`, top: `${p.y}%`, animationDelay: `${p.d}s` }}
        />
      ))}
    </div>
  );
}
