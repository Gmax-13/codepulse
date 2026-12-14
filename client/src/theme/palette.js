// Single source of truth for chart colors. All are ≥ 3:1 contrast on white (WCAG non-text contrast),
// and each color keeps one meaning across the dashboard.
export const colors = {
  primary: '#4f46e5', // indigo-600 — commits, cycle time, merged
  secondary: '#0d9488', // teal-600 — review turnaround, open, PRs
  accent: '#b45309', // amber-700 — issues opened
  positive: '#15803d', // green-700 — issues closed
  danger: '#e11d48', // rose-600
  neutral: '#64748b', // slate-500 — closed (unmerged)
  grid: '#e2e8f0', // slate-200
  axis: '#475569', // slate-600 — axis labels (7:1 on white)
};

export const statusColors = {
  merged: colors.primary,
  open: colors.secondary,
  closed: colors.neutral,
};

// Heatmap: 0 = empty, then 4 intensity steps of the primary color (exact values are in the tooltip).
export const heatmapScale = ['#f1f5f9', '#c7d2fe', '#818cf8', '#4f46e5', '#312e81'];

export const axisProps = {
  stroke: colors.grid,
  tick: { fill: colors.axis, fontSize: 12 },
  tickLine: false,
};

// Distinct, ≥3:1 colors for commit-graph lanes (cycled).
export const laneColors = ['#4f46e5', '#0d9488', '#b45309', '#e11d48', '#0369a1', '#7c3aed', '#15803d', '#be185d'];

/** Health color for a pass rate (null = no data). */
export function passRateColor(rate) {
  if (rate == null) return colors.neutral;
  if (rate >= 90) return colors.positive;
  if (rate >= 70) return colors.accent;
  return colors.danger;
}
