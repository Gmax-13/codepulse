import { useEffect, useState } from 'react';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';

const DURATION_MS = 1200;
const format = new Intl.NumberFormat('en-US');

/** Counts from 0 to `value` with an ease-out curve (shows the final value with reduced motion). */
export function CountUp({ value, decimals = 0, className = '' }) {
  const reduced = usePrefersReducedMotion();
  const [shown, setShown] = useState(reduced ? value : 0);

  useEffect(() => {
    if (reduced) {
      setShown(value);
      return undefined;
    }
    let frame;
    const start = performance.now();
    const tick = (t) => {
      const progress = Math.min(1, (t - start) / DURATION_MS);
      setShown(value * (1 - Math.pow(1 - progress, 3)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, reduced]);

  const text = decimals ? shown.toFixed(decimals) : format.format(Math.round(shown));
  return (
    <span className={`tabular-nums ${className}`} aria-label={decimals ? value.toFixed(decimals) : format.format(value)}>
      {text}
    </span>
  );
}
