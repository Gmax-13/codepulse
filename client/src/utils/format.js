// The browser's IANA time zone. Sent to the API so daily/weekly buckets match what the user sees.
export const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

const numberFormat = new Intl.NumberFormat('en-US');
export const formatNumber = (n) => (n == null ? '—' : numberFormat.format(n));

/** 5.2 → "5.2h", 50 → "2.1d" */
export function formatHours(hours) {
  if (hours == null) return '—';
  if (hours < 48) return `${hours.toFixed(1)}h`;
  return `${(hours / 24).toFixed(1)}d`;
}

// API date keys ('YYYY-MM-DD') are already in the user's time zone; format them as UTC to avoid shifting.
const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const longDate = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const keyToDate = (key) => new Date(`${key}T00:00:00Z`);

export const formatDayShort = (key) => shortDate.format(keyToDate(key));
export const formatDayLong = (key) => longDate.format(keyToDate(key));
export const formatWeek = (key) => `Week of ${shortDate.format(keyToDate(key))}`;

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const formatHour = (h) => `${String(h).padStart(2, '0')}:00`;

export function formatRelative(date) {
  if (!date) return 'never';
  const seconds = Math.round((Date.now() - new Date(date).getTime()) / 1000);
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return rtf.format(-Math.round(seconds / 60), 'minute');
  if (seconds < 86400) return rtf.format(-Math.round(seconds / 3600), 'hour');
  return rtf.format(-Math.round(seconds / 86400), 'day');
}

/** 270 → "4m 30s", 3900 → "1h 5m" */
export function formatDuration(seconds) {
  if (seconds == null) return '—';
  const total = Math.round(seconds);
  if (total < 60) return `${total}s`;
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${minutes}m ${total % 60}s`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

export const formatPercent = (value) => (value == null ? '—' : `${value}%`);

const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
export const formatDate = (date) => (date ? dateFormat.format(new Date(date)) : '—');

export const basename = (path) => path.split('/').pop();
