// Copy and small formatters for the Wrapped slides.

export const PERSONALITIES = {
  'night-owl': { title: 'Night Owl', icon: '🦉', line: 'Your best work happens after dark — a big share of commits landed between 10pm and 4am.' },
  'early-bird': { title: 'Early Bird', icon: '🌅', line: 'You ship before most people have had coffee — lots of commits between 5 and 9am.' },
  'nine-to-five': { title: 'Nine-to-Fiver', icon: '💼', line: 'Focused and sustainable — most commits land during working hours.' },
  'weekend-warrior': { title: 'Weekend Warrior', icon: '🏕️', line: 'Saturdays and Sundays are when the magic happens for you.' },
  steady: { title: 'Steady Shipper', icon: '⚙️', line: 'No single rush hour — you ship at a steady pace all day long.' },
};

const monthFormat = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' });
const monthShortFormat = new Intl.DateTimeFormat('en-US', { month: 'narrow', timeZone: 'UTC' });
const dayFormat = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
const shortDayFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

export const monthName = (key) => monthFormat.format(new Date(`${key}-01T00:00:00Z`));
export const monthInitial = (key) => monthShortFormat.format(new Date(`${key}-01T00:00:00Z`));
export const longDay = (key) => dayFormat.format(new Date(`${key}T00:00:00Z`));
export const shortDay = (key) => shortDayFormat.format(new Date(`${key}T00:00:00Z`));

/** 0.4 → "24 minutes", 10 → "10 hours", 50 → "2.1 days" */
export function humanHours(hours) {
  if (hours == null) return '—';
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} minutes`;
  if (hours < 48) return `${Math.round(hours * 10) / 10} hours`;
  return `${Math.round((hours / 24) * 10) / 10} days`;
}

export function hourLabel(hour) {
  const suffix = hour < 12 ? 'am' : 'pm';
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h}${suffix}`;
}

/** A playful comparison for time spent in CI. */
export function ciComparison(totalHours) {
  if (totalHours >= 4) return `That's about ${Math.round(totalHours / 2)} feature-length movies of CI time.`;
  const minutes = Math.round(totalHours * 60);
  return `That's about ${Math.max(1, Math.round(minutes / 15))} coffee breaks of CI time.`;
}

export const initials = (login) => login.replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase() || '?';
