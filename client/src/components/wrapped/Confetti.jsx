import { useMemo } from 'react';

const COLORS = ['#f43f5e', '#f59e0b', '#10b981', '#3b82f6', '#a855f7', '#ec4899', '#facc15', '#22d3ee'];

// Deterministic pseudo-random so the burst looks the same on every render of a slide.
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** A one-shot confetti shower (CSS only). Hidden when the viewer prefers reduced motion. */
export function Confetti({ pieces = 60, seed = 7 }) {
  const items = useMemo(() => {
    const rand = seeded(seed);
    return Array.from({ length: pieces }, (_, i) => ({
      left: rand() * 100,
      delay: rand() * 0.9,
      duration: 2.6 + rand() * 2.2,
      drift: (rand() - 0.5) * 160,
      turn: 360 + rand() * 720,
      w: 6 + rand() * 6,
      h: 8 + rand() * 10,
      round: rand() < 0.3,
      color: COLORS[i % COLORS.length],
    }));
  }, [pieces, seed]);

  return (
    <div className="cp-confetti pointer-events-none absolute inset-0 z-20 overflow-hidden" aria-hidden="true">
      {items.map((p, i) => (
        <span
          key={i}
          className="absolute top-0 block"
          style={{
            left: `${p.left}%`,
            width: p.w,
            height: p.round ? p.w : p.h,
            borderRadius: p.round ? '9999px' : '2px',
            background: p.color,
            '--cp-drift': `${p.drift}px`,
            '--cp-turn': `${p.turn}deg`,
            animation: `cp-confetti ${p.duration}s cubic-bezier(0.25, 0.6, 0.4, 1) ${p.delay}s both`,
          }}
        />
      ))}
    </div>
  );
}
