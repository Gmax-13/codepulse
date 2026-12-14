import { useCallback, useEffect, useRef, useState } from 'react';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';
import { Backdrop } from './Backdrop';
import { Confetti } from './Confetti';

const HOLD_TO_PAUSE_MS = 220;
const isInteractive = (el) => Boolean(el.closest('button, a, input, select, [role="switch"], [data-no-advance]'));

/**
 * Full-screen story player: progress bars, auto-advance, tap left/right, hold to pause,
 * and keyboard controls (← → to move, Space to pause, Esc to close).
 * A slide with `duration: null` waits for the viewer. With reduced motion, nothing auto-advances.
 */
export function StoryPlayer({ slides, onClose }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const reducedMotion = usePrefersReducedMotion();
  const cardRef = useRef(null);
  const hold = useRef({ timer: null, held: false });

  const slide = slides[Math.min(index, slides.length - 1)];
  const autoAdvance = !reducedMotion && slide.duration != null;
  const isLast = index >= slides.length - 1;

  const next = useCallback(() => setIndex((i) => Math.min(i + 1, slides.length - 1)), [slides.length]);
  const prev = useCallback(() => setIndex((i) => Math.max(i - 1, 0)), []);

  useEffect(() => cardRef.current?.focus(), []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') prev();
      else if (e.key === 'Escape') onClose();
      else if (e.key === ' ' && !isInteractive(e.target)) {
        e.preventDefault();
        setPaused((p) => !p);
      } else return;
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, onClose]);

  const onPointerDown = (e) => {
    if (isInteractive(e.target)) return;
    hold.current.held = false;
    hold.current.timer = setTimeout(() => {
      hold.current.held = true;
      setPaused(true);
    }, HOLD_TO_PAUSE_MS);
  };

  const onPointerUp = (e) => {
    if (isInteractive(e.target)) return;
    clearTimeout(hold.current.timer);
    if (hold.current.held) {
      setPaused(false); // releasing a hold resumes; it doesn't navigate
      return;
    }
    const { left, width } = e.currentTarget.getBoundingClientRect();
    if (e.clientX - left < width * 0.3) prev();
    else next();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center transition-[background] duration-700 sm:gap-6"
      style={{ background: slide.theme.backdrop }}
    >
      <button
        type="button"
        onClick={prev}
        disabled={index === 0}
        className="hidden h-11 w-11 items-center justify-center rounded-full bg-white text-slate-700 shadow-md transition hover:bg-slate-50 disabled:opacity-40 sm:flex"
        aria-label="Previous slide"
      >
        ‹
      </button>

      <div
        ref={cardRef}
        tabIndex={-1}
        role="group"
        aria-roledescription="story"
        aria-label={`Wrapped, slide ${index + 1} of ${slides.length}`}
        className={`relative flex h-[100dvh] w-full flex-col overflow-hidden outline-none transition-[background] duration-500 sm:h-[min(820px,94dvh)] sm:w-[440px] sm:rounded-[2rem] sm:shadow-[0_30px_80px_-20px_rgba(30,27,75,0.45)] ${slide.theme.text}`}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerLeave={() => {
          clearTimeout(hold.current.timer);
          if (hold.current.held) setPaused(false);
        }}
        style={{ background: slide.theme.bg, touchAction: 'manipulation', userSelect: 'none' }}
      >
        <Backdrop key={slide.id} theme={slide.theme} />
        {slide.confetti && <Confetti key={`confetti-${slide.id}`} seed={index + 3} />}

        {/* Progress + controls */}
        <div className="relative z-10 px-4 pt-4" data-export-ignore="true">
          <div className="flex gap-1" aria-hidden="true">
            {slides.map((s, i) => (
              <div key={s.id} className={`h-1 flex-1 overflow-hidden rounded-full ${slide.theme.track}`}>
                {i < index && <div className={`h-full w-full ${slide.theme.bar}`} />}
                {i === index && (
                  <div
                    key={`${s.id}-${index}`}
                    className={`h-full ${slide.theme.bar}`}
                    style={
                      autoAdvance
                        ? {
                            animation: `cp-progress ${s.duration}ms linear forwards`,
                            animationPlayState: paused ? 'paused' : 'running',
                          }
                        : { width: isLast || reducedMotion ? '100%' : '0%' }
                    }
                    onAnimationEnd={() => !isLast && next()}
                  />
                )}
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between">
            <span className="text-sm font-semibold tracking-tight opacity-90">CodePulse Wrapped</span>
            <div className="flex items-center gap-1">
              {autoAdvance && (
                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  className={`flex h-9 w-9 items-center justify-center rounded-full ${slide.theme.dark ? 'hover:bg-white/15' : 'hover:bg-black/10'}`}
                  aria-label={paused ? 'Play' : 'Pause'}
                >
                  {paused ? '▶' : '❚❚'}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className={`flex h-9 w-9 items-center justify-center rounded-full text-lg ${slide.theme.dark ? 'hover:bg-white/15' : 'hover:bg-black/10'}`}
                aria-label="Close Wrapped"
              >
                ✕
              </button>
            </div>
          </div>
        </div>

        {/* Slide body — re-mounted per slide so entrance animations and count-ups replay */}
        <div key={slide.id} className="cp-slide-in relative z-10 flex flex-1 flex-col justify-center overflow-y-auto overflow-x-hidden px-7 pb-10">
          {slide.render({ next, isLast, restart: () => setIndex(0) })}
        </div>

        <p className="sr-only" aria-live="polite">
          Slide {index + 1} of {slides.length}: {slide.label}
          {paused ? ' (paused)' : ''}
        </p>
      </div>

      <button
        type="button"
        onClick={next}
        disabled={isLast}
        className="hidden h-11 w-11 items-center justify-center rounded-full bg-white text-slate-700 shadow-md transition hover:bg-slate-50 disabled:opacity-40 sm:flex"
        aria-label="Next slide"
      >
        ›
      </button>
    </div>
  );
}
