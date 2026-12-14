export const DAY_MS = 24 * 60 * 60 * 1000;
export const HOUR_MS = 60 * 60 * 1000;
export const ALLOWED_RANGES = [30, 60, 90, 180, 365];

/** Start of an analytics window: `range` days before `now` (UTC instant). */
export function rangeStart(range, now = new Date()) {
  return new Date(now.getTime() - range * DAY_MS);
}

export function isValidTimeZone(tz) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Calendar date ('YYYY-MM-DD') of an instant, as seen in time zone `tz`. */
export function dayKey(date, tz) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Monday ('YYYY-MM-DD') of the week containing the given day key. */
export function weekKeyFromDayKey(key) {
  const d = new Date(`${key}T00:00:00Z`);
  const daysSinceMonday = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - daysSinceMonday * DAY_MS).toISOString().slice(0, 10);
}

/** Every calendar day (in `tz`) touched by the interval [from, to]. */
export function listDayKeys(from, to, tz) {
  const keys = new Set();
  // Step in 12h increments so DST shifts can never skip a calendar day.
  for (let t = from.getTime(); t <= to.getTime(); t += DAY_MS / 2) {
    keys.add(dayKey(new Date(t), tz));
  }
  keys.add(dayKey(to, tz));
  return [...keys].sort();
}

/** Every Monday-based week (in `tz`) touched by the interval [from, to]. */
export function listWeekKeys(from, to, tz) {
  return [...new Set(listDayKeys(from, to, tz).map(weekKeyFromDayKey))].sort();
}

/** Milliseconds that time zone `tz` is ahead of UTC at the given instant. */
function tzOffsetMs(date, tz) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Calendar year of an instant, as seen in time zone `tz`. */
export function yearInTz(date, tz) {
  return Number(dayKey(date, tz).slice(0, 4));
}

/** The UTC instant at which `year` begins (Jan 1, 00:00) in time zone `tz`. */
export function startOfYearInTz(year, tz) {
  const localMidnightAsUtc = Date.UTC(year, 0, 1);
  let instant = localMidnightAsUtc - tzOffsetMs(new Date(localMidnightAsUtc), tz);
  // Re-check with the offset at the candidate instant (handles zones whose offset differs across the boundary).
  instant = localMidnightAsUtc - tzOffsetMs(new Date(instant), tz);
  return new Date(instant);
}
