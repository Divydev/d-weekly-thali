// Weeks are stored under the date of their Monday, such as "2026-12-28". Pure functions.
export const BACK = 2, AHEAD = 2;
const pad = n => String(n).padStart(2, '0');
const at = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12); }; // noon, so clock changes can't move the day
const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Monday of the week that is `offset` weeks from the one holding `now`. */
export function weekKey(now = new Date(), offset = 0) {
  return keyOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (now.getDay() + 6) % 7 + 7 * offset, 12));
}
export const dayDate = (key, day) => { const d = at(key); d.setDate(d.getDate() + day); return d; };
const short = d => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
export const weekRange = key => `${short(at(key))} to ${short(dayDate(key, 6))}`;
export const weekName = offset => ['2 weeks ago', 'Last week', 'This week', 'Next week', 'In 2 weeks'][offset + BACK];
/** Forget weeks that are older than the oldest one shown. */
export const prune = (weeks, now = new Date()) => Object.fromEntries(Object.entries(weeks).filter(([k]) => k >= weekKey(now, -BACK)));
