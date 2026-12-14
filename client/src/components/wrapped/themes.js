// Slide themes. Every text/background pair is at least 4.5:1 (WCAG AA): dark themes use white
// text over deep bases with mid-dark blobs; light themes use near-black text over pastels.
// `bg` is a layered CSS gradient; `blobs` are the animated color fields behind the content;
// `shine` is the gradient used for big shimmering numbers (large text, ≥ 3:1).

export const THEMES = {
  indigo: {
    dark: true,
    bg: 'radial-gradient(120% 80% at 10% 0%, #4338ca 0%, transparent 55%), radial-gradient(90% 70% at 100% 100%, #7e22ce 0%, transparent 60%), #1e1b4b',
    blobs: ['#6d28d9', '#be185d', '#1d4ed8'],
    text: 'text-white', muted: 'text-indigo-100', accent: 'text-amber-300',
    shine: 'linear-gradient(90deg, #fde68a, #f9a8d4, #a5b4fc, #fde68a)',
    track: 'bg-white/25', bar: 'bg-white', chip: 'bg-white/12 ring-1 ring-white/15 backdrop-blur-sm', sparkle: '#fde68a',
    backdrop: 'linear-gradient(135deg, #e0e7ff, #fae8ff)',
  },
  violet: {
    dark: true,
    bg: 'radial-gradient(100% 80% at 90% 0%, #a21caf 0%, transparent 55%), radial-gradient(90% 70% at 0% 100%, #4338ca 0%, transparent 60%), #2e1065',
    blobs: ['#a21caf', '#7c3aed', '#be185d'],
    text: 'text-white', muted: 'text-violet-100', accent: 'text-lime-300',
    shine: 'linear-gradient(90deg, #bef264, #67e8f9, #f0abfc, #bef264)',
    track: 'bg-white/25', bar: 'bg-white', chip: 'bg-white/12 ring-1 ring-white/15 backdrop-blur-sm', sparkle: '#bef264',
    backdrop: 'linear-gradient(135deg, #f5d0fe, #e0e7ff)',
  },
  teal: {
    dark: true,
    bg: 'radial-gradient(110% 80% at 0% 0%, #0f766e 0%, transparent 55%), radial-gradient(90% 70% at 100% 100%, #0e7490 0%, transparent 60%), #042f2e',
    blobs: ['#0f766e', '#0e7490', '#4d7c0f'],
    text: 'text-white', muted: 'text-teal-100', accent: 'text-amber-300',
    shine: 'linear-gradient(90deg, #fde68a, #5eead4, #fde68a)',
    track: 'bg-white/25', bar: 'bg-white', chip: 'bg-white/12 ring-1 ring-white/15 backdrop-blur-sm', sparkle: '#fde68a',
    backdrop: 'linear-gradient(135deg, #ccfbf1, #e0f2fe)',
  },
  rose: {
    dark: true,
    bg: 'radial-gradient(110% 80% at 100% 0%, #be123c 0%, transparent 55%), radial-gradient(90% 70% at 0% 100%, #c2410c 0%, transparent 60%), #4c0519',
    blobs: ['#be123c', '#c2410c', '#9d174d'],
    text: 'text-white', muted: 'text-rose-100', accent: 'text-amber-200',
    shine: 'linear-gradient(90deg, #fef08a, #fdba74, #fda4af, #fef08a)',
    track: 'bg-white/25', bar: 'bg-white', chip: 'bg-white/12 ring-1 ring-white/15 backdrop-blur-sm', sparkle: '#fef08a',
    backdrop: 'linear-gradient(135deg, #ffe4e6, #ffedd5)',
  },
  amber: {
    dark: false,
    bg: 'radial-gradient(110% 80% at 0% 0%, #fde68a 0%, transparent 55%), radial-gradient(90% 70% at 100% 100%, #fbcfe8 0%, transparent 60%), #fff7ed',
    blobs: ['#fcd34d', '#f9a8d4', '#fdba74'],
    text: 'text-amber-950', muted: 'text-amber-900', accent: 'text-rose-700',
    shine: 'linear-gradient(90deg, #be123c, #c2410c, #7c2d12, #be123c)',
    track: 'bg-amber-950/15', bar: 'bg-amber-950', chip: 'bg-white/60 ring-1 ring-amber-950/10 backdrop-blur-sm', sparkle: '#f97316',
    backdrop: 'linear-gradient(135deg, #fef3c7, #fce7f3)',
  },
  sky: {
    dark: false,
    bg: 'radial-gradient(110% 80% at 100% 0%, #bae6fd 0%, transparent 55%), radial-gradient(90% 70% at 0% 100%, #ddd6fe 0%, transparent 60%), #f0f9ff',
    blobs: ['#7dd3fc', '#c4b5fd', '#a5f3fc'],
    text: 'text-sky-950', muted: 'text-sky-900', accent: 'text-indigo-700',
    shine: 'linear-gradient(90deg, #4338ca, #0369a1, #6d28d9, #4338ca)',
    track: 'bg-sky-950/15', bar: 'bg-sky-950', chip: 'bg-white/60 ring-1 ring-sky-950/10 backdrop-blur-sm', sparkle: '#6366f1',
    backdrop: 'linear-gradient(135deg, #e0f2fe, #ede9fe)',
  },
  lime: {
    dark: false,
    bg: 'radial-gradient(110% 80% at 0% 100%, #d9f99d 0%, transparent 55%), radial-gradient(90% 70% at 100% 0%, #a7f3d0 0%, transparent 60%), #f7fee7',
    blobs: ['#bef264', '#6ee7b7', '#fde047'],
    text: 'text-green-950', muted: 'text-green-900', accent: 'text-teal-700',
    shine: 'linear-gradient(90deg, #0f766e, #15803d, #4d7c0f, #0f766e)',
    track: 'bg-green-950/15', bar: 'bg-green-950', chip: 'bg-white/60 ring-1 ring-green-950/10 backdrop-blur-sm', sparkle: '#16a34a',
    backdrop: 'linear-gradient(135deg, #ecfccb, #d1fae5)',
  },
  white: {
    dark: false,
    bg: 'radial-gradient(100% 70% at 100% 0%, #e0e7ff 0%, transparent 55%), radial-gradient(90% 70% at 0% 100%, #fce7f3 0%, transparent 60%), #ffffff',
    blobs: ['#c7d2fe', '#fbcfe8', '#bae6fd'],
    text: 'text-slate-900', muted: 'text-slate-600', accent: 'text-indigo-700',
    shine: 'linear-gradient(90deg, #4338ca, #be185d, #0369a1, #4338ca)',
    track: 'bg-slate-900/10', bar: 'bg-indigo-600', chip: 'bg-white/70 ring-1 ring-slate-900/10 backdrop-blur-sm', sparkle: '#6366f1',
    backdrop: 'linear-gradient(135deg, #eef2ff, #fdf2f8)',
  },
};
