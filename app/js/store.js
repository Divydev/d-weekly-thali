// Everything the user makes is kept in this browser's local storage under one key.
import { DEFAULT_RULES, CUISINES, ALLERGENS, DIETS } from './rules.js';
import { usualCourses } from './planner.js';
import { weekKey, prune } from './weeks.js';
const KEY = 'thali-week-v1'; // kept from the first version, so nobody loses their data
export const blank = () => ({ v: 2, rules: structuredClone(DEFAULT_RULES), courses: usualCourses(), weeks: {}, saved: [], mine: {}, hidden: [], extras: {}, tags: [] });

const seven = a => Array.isArray(a) && a.length === 7, isObject = o => !!o && typeof o === 'object' && !Array.isArray(o), text = (s, max = 200) => typeof s === 'string' && s.length <= max;
const goodMeal = m => isObject(m) && Array.isArray(m.items) && m.items.every(i => isObject(i) && text(i.id) && i.n > 0 && i.n <= 100);
const goodMeals = (day, slots) => slots.every(s => goodMeal(day[s]));
const goodDay = d => isObject(d) && (d.brunch ? goodMeals(d, ['brunch', 'snack', 'dinner']) && (!d.split || goodMeals(d.split, ['breakfast', 'lunch'])) : goodMeals(d, ['breakfast', 'lunch', 'snack', 'dinner']));
const goodCourses = c => isObject(c) && ['breakfast', 'lunch', 'snack', 'dinner'].every(s => Array.isArray(c[s])) && (c.brunch == null || Array.isArray(c.brunch));
const goodWeek = w => isObject(w) && seven(w.plan) && w.plan.every(goodDay) && seven(w.courses) && w.courses.every(goodCourses) && w.plan.every((d, i) => !!d.brunch === !!w.courses[i].brunch);
const strings = a => Array.isArray(a) ? a.filter(x => text(x)) : [];
const number = x => x == null || (typeof x === 'number' && x >= 0 && x <= 5000);
/** A dish the user made or edited. A broken one would stop the whole app, so it is dropped. */
const goodDish = ([id, d]) => isObject(d) && d.id === id && text(d.name) && d.name.trim() !== '' && Array.isArray(d.ingredients) && d.ingredients.every(i => isObject(i) && text(i.name, 1500)) && Array.isArray(d.roles) && d.roles.length > 0 && d.roles.every(r => text(r))
  && d.n > 0 && d.n <= 100 && text(d.unit) && ['kcal', 'protein', 'iron', 'fibre'].every(k => number(d[k])) && ['contains', 'goes', 'with', 'kinds'].every(k => d[k] === undefined || (Array.isArray(d[k]) && d[k].every(x => text(x))));
/** A web link that is safe to open, or ''. Anything but http and https, such as javascript:, is refused. */
export function webLink(s) {
  const t = String(s ?? '').trim(); if (!t || t.length > 500) return '';
  try { const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`); return /^https?:$/.test(u.protocol) && u.hostname.includes('.') && !u.username ? u.href : ''; } catch { return ''; }
}
export const MAX_TAGS = 12, MAX_TAG = 24, MAX_STEPS = 6000, MAX_OWN = 60;
/** Tags as typed: trimmed, no doubles in another case, at most twelve on one dish. */
export function cleanTags(list, max = MAX_TAGS) {
  const seen = new Map();
  for (const x of Array.isArray(list) ? list : []) { const t = typeof x === 'string' ? x.trim().replace(/\s+/g, ' ').slice(0, MAX_TAG).trim() : ''; if (t && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t); }
  return [...seen.values()].slice(0, max);
}
/** What the user added to a dish: { tags, steps, video }, or null if there is nothing. */
export function cleanExtra(e) {
  if (!isObject(e)) return null;
  const out = { tags: cleanTags(e.tags), steps: typeof e.steps === 'string' ? e.steps.trim().slice(0, MAX_STEPS) : '', video: typeof e.video === 'string' ? webLink(e.video) : '' };
  return out.tags.length || out.steps || out.video ? out : null;
}
const withBrunch = courses => courses.map(c => ({ ...c, brunch: c.brunch ?? null }));

export function load(storage = globalThis.localStorage, now = new Date()) {
  try { return clean(JSON.parse(storage.getItem(KEY)), now); } catch { return blank(); }
}
/** Make saved data safe to use: older versions are brought up to date, and anything damaged is dropped. */
export function clean(s, now = new Date()) {
  const b = blank();
  if (!isObject(s)) return b;
  const courses = seven(s.courses) && s.courses.every(goodCourses) ? withBrunch(s.courses) : b.courses;
  let regions = Array.isArray(s.rules?.regions) ? s.rules.regions : b.rules.regions, weeks = s.weeks ?? {};
  if (!s.v) { // first version: one undated week, and only three cuisines
    if (seven(s.plan)) weeks = { [weekKey(now)]: { plan: s.plan, courses } };
    regions = regions.flatMap(r => r === 'north' ? ['north', 'west'] : r === 'world' ? ['chinese', 'asian', 'italian', 'mexican', 'mideast', 'african', 'world'] : [r]);
  }
  return {
    v: 2, courses, mine: Object.fromEntries(Object.entries(isObject(s.mine) ? s.mine : {}).filter(goodDish)), hidden: strings(s.hidden), tags: cleanTags(s.tags, MAX_OWN),
    extras: Object.fromEntries(Object.entries(isObject(s.extras) ? s.extras : {}).map(([id, e]) => [id, cleanExtra(e)]).filter(([id, e]) => e && text(id) && id !== '__proto__')),
    rules: { diet: Object.hasOwn(DIETS, s.rules?.diet) ? s.rules.diet : b.rules.diet, jain: s.rules?.jain === true, treats: s.rules?.treats === true, allergens: strings(s.rules?.allergens).filter(a => Object.hasOwn(ALLERGENS, a)), avoid: Array.isArray(s.rules?.avoid) ? s.rules.avoid.filter(x => text(x, 5000)) : [],
      vegDays: Array.isArray(s.rules?.vegDays) ? s.rules.vegDays.filter(d => Number.isInteger(d) && d >= 0 && d < 7) : [], regions: regions.filter(r => Object.hasOwn(CUISINES, r)) },
    weeks: prune(Object.fromEntries(Object.entries(weeks).filter(([, w]) => goodWeek(w))), now),
    saved: Array.isArray(s.saved) ? s.saved.filter(w => goodWeek(w) && text(w.id) && text(w.name)) : [],
  };
}
/** The text of a backup file. */
export const backup = (state, now = new Date()) => JSON.stringify({ app: 'D-Weekly Thali', made: now.toISOString(), data: state });
/** What is in a backup file, or null if it isn't one. */
export function fromBackup(file) {
  try { const b = JSON.parse(file); return b?.app === 'D-Weekly Thali' && isObject(b.data) && b.data.v === 2 ? clean(b.data) : null; } catch { return null; }
}
/** The saved text as it is now, to notice when another tab has changed it. */
export const stored = () => { try { return globalThis.localStorage.getItem(KEY); } catch { return null; } };
/** Returns false if the browser refused to save (private mode or storage full). */
export function save(state, storage = globalThis.localStorage) {
  try { storage.setItem(KEY, JSON.stringify(state)); return true; } catch { return false; }
}
