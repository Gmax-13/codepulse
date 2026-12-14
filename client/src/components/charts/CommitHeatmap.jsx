import { useState } from 'react';
import { heatmapScale } from '../../theme/palette';
import { TIME_ZONE, WEEKDAYS, formatHour } from '../../utils/format';
import { ChartCard } from './ChartCard';

const HOURS = Array.from({ length: 24 }, (_, h) => h);

function level(count, max) {
  if (!count || !max) return 0;
  return Math.min(4, Math.max(1, Math.ceil((count / max) * 4)));
}

// Recharts has no heatmap, so this is a CSS grid with a cursor-following tooltip.
// The tooltip is position: fixed, so it is never clipped by the horizontal scroll container.
function Heatmap({ data, max }) {
  const [hover, setHover] = useState(null);
  const cells = new Map(data.map((c) => [`${c.day}-${c.hour}`, c.count]));

  const busiest = data.reduce((best, c) => (c.count > (best?.count ?? 0) ? c : best), null);
  const summary = busiest
    ? `Busiest time: ${WEEKDAYS[busiest.day]} at ${formatHour(busiest.hour)} with ${busiest.count} commits.`
    : 'No commits.';

  return (
    <div>
      <div className="overflow-x-auto pb-1">
        <div
          className="grid min-w-[640px] gap-[3px]"
          style={{ gridTemplateColumns: '40px repeat(24, minmax(0, 1fr))' }}
          role="img"
          aria-label={`Commit activity by weekday and hour (${TIME_ZONE}). ${summary}`}
          onMouseLeave={() => setHover(null)}
        >
          {WEEKDAYS.map((dayLabel, day) => (
            <div key={dayLabel} className="contents">
              <div className="flex items-center text-xs text-slate-600">{dayLabel}</div>
              {HOURS.map((hour) => {
                const count = cells.get(`${day}-${hour}`) ?? 0;
                return (
                  <div
                    key={hour}
                    className="h-6 rounded-[3px] ring-indigo-900 hover:ring-2"
                    style={{ background: heatmapScale[level(count, max)] }}
                    onMouseMove={(e) => setHover({ day, hour, count, x: e.clientX, y: e.clientY })}
                  />
                );
              })}
            </div>
          ))}
          <div />
          {HOURS.map((hour) => (
            <div key={hour} className="pt-1 text-center text-[11px] text-slate-600">
              {hour % 3 === 0 ? hour : ''}
            </div>
          ))}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span>Hour of day ({TIME_ZONE})</span>
        <span className="flex items-center gap-1" aria-hidden="true">
          Less
          {heatmapScale.map((color) => (
            <span key={color} className="h-3 w-3 rounded-[3px]" style={{ background: color }} />
          ))}
          More
        </span>
      </div>

      {hover && (
        <div
          className="pointer-events-none fixed z-50 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-lg"
          style={{ left: hover.x + 14, top: hover.y + 14 }}
        >
          <p className="font-medium text-slate-900">
            {WEEKDAYS[hover.day]} · {formatHour(hover.hour)}–{formatHour((hover.hour + 1) % 24)}
          </p>
          <p className="text-slate-600">
            <span className="font-semibold text-slate-900">{hover.count}</span> {hover.count === 1 ? 'commit' : 'commits'}
          </p>
        </div>
      )}
    </div>
  );
}

export function CommitHeatmap({ query, className }) {
  return (
    <ChartCard
      title="When commits happen"
      subtitle="Commits by weekday and hour"
      query={query}
      isEmpty={(d) => d.max === 0}
      height={220}
      className={className}
    >
      {(d) => <Heatmap data={d.data} max={d.max} />}
    </ChartCard>
  );
}
