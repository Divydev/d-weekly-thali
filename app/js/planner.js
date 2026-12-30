// Builds the week. Pure functions: pass in dishes, rules and a random source.
import { whyNot, byHandOnly, CUISINES } from './rules.js';

export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const SLOTS = { breakfast: 'Breakfast', lunch: 'Lunch', brunch: 'Brunch', snack: 'Snack', dinner: 'Dinner' };
const ORDER = Object.keys(SLOTS);

// One adult who sits for most of the day, midway between the man (65 kg) and woman (55 kg) figures.
// ICMR-NIN 2020: energy 2110 / 1660 kcal; protein 1 g per kg on a cereal-based diet; iron EAR, the higher (women's) figure.
export const TARGET = { kcal: 1885, protein: 60, iron: 15 };

/** Parts of a lunch or dinner that can be switched on or off for each day. */
export const COURSES = { staple: 'Roti or rice', protein: 'Dal or curry', sabzi: 'Sabzi', side: 'Raita or salad', extra: 'Chutney or pickle' };
/** The same for the two small meals. */
export const SMALL = { breakfast: { breakfast: 'Breakfast dish', extra: 'Chutney or pickle' }, snack: { snack: 'Snack', drink: 'Drink', extra: 'Chutney or pickle' } };
/** What to plan on one day: each meal has a list of parts, and an empty list means the meal is not planned. */
export const usualDay = () => ({ breakfast: ['breakfast'], lunch: ['staple', 'protein', 'sabzi', 'side'], snack: ['snack'], dinner: ['staple', 'protein', 'sabzi'], brunch: null });
/** Parts of a brunch, which takes the place of breakfast and lunch when a day's `brunch` is a list. */
export const BRUNCH = { breakfast: 'Breakfast dish', ...COURSES };
export const usualBrunch = () => ['breakfast', 'staple', 'protein', 'side'];
/** The meals of a day, in order. */
export const slotsFor = c => c.brunch ? ['brunch', 'snack', 'dinner'] : ['breakfast', 'lunch', 'snack', 'dinner'];
export const isOff = (c, slot) => !c[slot]?.length;
export const usualCourses = () => DAYS.map(usualDay);

// Rough share of a day's food in each meal, so that a day without breakfast is not stuffed with a bigger lunch.
const SHARE = { breakfast: 0.2, lunch: 0.35, brunch: 0.55, snack: 0.1, dinner: 0.35 };
/** Targets for the meals planned that day. A meal that is switched off but has dishes in it still counts. */
export function dayTarget(courses, day) {
  const share = slotsFor(courses).reduce((n, s) => n + (!isOff(courses, s) || day?.[s]?.items.length ? SHARE[s] : 0), 0);
  return Object.fromEntries(Object.entries(TARGET).map(([k, v]) => [k, v * share]));
}

const emptyMeal = () => ({ items: [], locked: false, gaps: [] });
export const emptyWeek = (courses = usualCourses()) => courses.map(c => Object.fromEntries(slotsFor(c).map(s => [s, emptyMeal()])));

export function totals(items, byId) {
  const t = { kcal: 0, protein: 0, fibre: 0, iron: 0, unknown: 0 };
  for (const { id, n } of items) {
    const d = byId.get(id);
    if (!d) continue;
    if (d.kcal == null) t.unknown++;
    for (const k of ['kcal', 'protein', 'fibre', 'iron']) t[k] += (d[k] ?? 0) * n;
  }
  return t;
}
/** [slot, meal] pairs of a day. A merged day also carries `split`, its old breakfast and lunch, which is not a meal. */
export const meals = day => ORDER.filter(s => day[s]).map(s => [s, day[s]]);
export const dayItems = day => meals(day).flatMap(([, m]) => m.items);

/** Put breakfast and lunch together as brunch. The two meals are remembered, so splitting brings them back. */
export function toBrunch(day) {
  const { breakfast, lunch, snack, dinner } = day, items = new Map();
  for (const i of [...breakfast.items, ...lunch.items]) items.set(i.id, { id: i.id, n: Math.max(i.n, items.get(i.id)?.n ?? 0) });
  return { brunch: { items: [...items.values()], locked: breakfast.locked || lunch.locked, gaps: [] }, snack, dinner, split: { breakfast, lunch } };
}
export const fromBrunch = ({ split, snack, dinner }) => ({ breakfast: split?.breakfast ?? emptyMeal(), lunch: split?.lunch ?? emptyMeal(), snack, dinner });

/** Dishes in the plan that the current rules do not allow. */
export function violations(plan, rules, byId) {
  const out = [];
  plan.forEach((day, d) => meals(day).forEach(([slot, m]) => m.items.forEach(it => {
    const dish = byId.get(it.id); const why = dish ? whyNot(dish, rules, d) : 'was deleted';
    if (why) out.push({ day: d, slot, id: it.id, why });
  })));
  return out;
}

export function makePlanner(dishes, rules, rng = Math.random, courses = usualCourses()) {
  const byId = new Map(dishes.map(d => [d.id, d]));
  const inRegion = d => !CUISINES[d.region] || rules.regions.includes(d.region);
  const pools = DAYS.map((_, day) => dishes.filter(d => !d.hidden && inRegion(d) && !byHandOnly(d, rules) && !whyNot(d, rules, day)));
  // Chutneys and drinks have few dishes in some cuisines. If no ticked cuisine has a fitting one, any cuisine will do.
  const nearest = test => DAYS.map((_, day) => { const ok = dishes.filter(d => !d.hidden && test(d) && !(d.treat && !rules.treats) && !whyNot(d, rules, day)), near = ok.filter(inRegion); return near.length ? near : ok; });
  const extras = nearest(d => d.roles.includes('extra')), drinks = nearest(d => d.kinds?.includes('drink'));
  const pick = a => a[Math.floor(rng() * a.length)];

  function makeMeal(day, slot, used) {
    const meal = mainMeal(day, slot, used), left = extras[day];
    if (!courses[day][slot]?.includes('extra') || meal.items.some(i => left.some(d => d.id === i.id))) return meal;
    let best = null, low = Infinity;
    for (const d of left) { const s = (used.get(d.id) ?? 0) + rng() * 1.2; if (s < low) { low = s; best = d; } }
    best ? meal.items.push({ id: best.id, n: best.n }) : meal.gaps.push('chutney or pickle');
    return meal;
  }
  function mainMeal(day, slot, used) {
    const pool = pools[day];
    const role = r => pool.filter(d => d.roles.includes(r));
    // Prefer dishes used least so far this week, with a little chance.
    const fresh = a => { let best = null, low = Infinity; for (const d of a) { const s = (used.get(d.id) ?? 0) + rng() * 1.2; if (s < low) { low = s; best = d; } } return best; };
    const items = [], gaps = [];
    // Main dishes may come in a bigger helping, up to `max` steps, so a day of light dishes can still reach its target.
    const helping = (d, max) => d.n + (d.n >= 2 ? 1 : 0.5) * Math.floor(rng() * (max + 1));
    const add = (d, n = d?.n) => { if (d && !items.some(i => i.id === d.id)) items.push({ id: d.id, n }); };

    const on = courses[day][slot];
    if (!on?.length) return { items, gaps };
    if (slot === 'snack' && on.includes('drink')) {
      const food = role('snack').filter(d => !d.kinds.includes('drink'));
      if (on.includes('snack')) { const d = fresh(food); d ? add(d) : gaps.push('snack'); }
      const d = fresh(drinks[day]); d ? add(d) : gaps.push('drink');
      return { items, gaps };
    }
    if (slot === 'breakfast' || slot === 'snack') {
      if (!on.includes(slot)) return { items, gaps };
      const main = fresh(role(slot));
      if (!main) return { items, gaps: [slot === 'snack' ? 'snack' : 'breakfast dish'] };
      add(main, slot === 'breakfast' ? helping(main, 1) : main.n);
      // Side dishes that belong with it, such as sambar with idli: only if the rules allow them.
      for (const id of main.with ?? []) add(pool.find(d => d.id === id));
      return { items, gaps };
    }
    if (slot === 'brunch' && on.includes('breakfast')) {
      const main = fresh(role('breakfast'));
      if (main) { add(main); for (const id of main.with ?? []) add(pool.find(d => d.id === id)); } else gaps.push('breakfast dish');
      if (on.every(p => p === 'breakfast' || p === 'extra')) return { items, gaps };
    }
    const onepots = role('onepot'), staples = role('staple');
    const oneChance = slot === 'dinner' ? 0.2 : 0.3;
    const canThali = staples.length > 0;
    // A one-pot dish stands in for the roti or rice and the dal, so it needs both to be wanted.
    if (onepots.length && on.includes('staple') && on.includes('protein') && (!canThali || rng() < oneChance)) {
      const pot = fresh(onepots);
      add(pot, helping(pot, 2));
      if (on.includes('side') && !pot.alone) add(fresh(role('side').filter(d => d.id !== 'coconut-chutney')));
      return { items, gaps };
    }
    let goes = () => true;
    if (on.includes('staple')) {
      if (!canThali) return { items, gaps: ['roti, rice or one-pot dish'] };
      const kinds = [...new Set(staples.map(d => d.kind))];
      const want = slot === 'dinner' ? (rng() < 0.8 ? 'roti' : 'rice') : (rng() < 0.4 ? 'roti' : 'rice');
      const kind = kinds.includes(want) ? want : pick(kinds);
      const staple = fresh(staples.filter(d => d.kind === kind));
      goes = d => !d.goes || !kind || d.goes.includes(kind);
      add(staple, kind === 'roti' && staple.n > 1 ? staple.n - 1 + Math.floor(rng() * 3) : staple.n);
    }
    for (const [r, label] of [['protein', 'dal or curry'], ['sabzi', 'sabzi']]) {
      if (!on.includes(r)) continue;
      const d = fresh(role(r).filter(goes));
      d ? add(d) : gaps.push(label);
    }
    if (on.includes('side')) { const d = fresh(role('side').filter(d => d.id !== 'coconut-chutney')); d ? add(d) : gaps.push('raita or salad'); }
    return { items, gaps };
  }

  // Lower is better: distance from the targets, then repeats.
  function cost(d, day, used, yesterday) {
    const items = dayItems(day), t = totals(items, byId), T = dayTarget(courses[d], day);
    if (!items.length) return 0;
    const short = (have, want) => Math.max(0, 1 - have / want);
    let c = 6 * Math.abs(t.kcal / T.kcal - 1) + 5 * short(t.protein, T.protein) + 2 * short(t.iron, T.iron) + short(t.fibre, 30 * T.kcal / TARGET.kcal);
    const seen = new Set(); let meat = 0;
    for (const { id } of items) {
      const d = byId.get(id);
      if (!d || d.roles.includes('staple')) continue;
      if (seen.has(id)) c += 3;
      seen.add(id);
      c += 0.35 * (used.get(id) ?? 0);
      if (yesterday.has(id)) c += 0.5;
      if (d.diet === 'nonveg') meat++;
    }
    return c + 1.5 * Math.max(0, meat - 1) + 0.1 * meals(day).reduce((n, [, m]) => n + (m.gaps?.length ?? 0), 0);
  }

  const count = (used, items) => items.forEach(i => used.set(i.id, (used.get(i.id) ?? 0) + 1));
  const allowed = (meal, day) => meal.items.length > 0 && meal.items.every(i => byId.has(i.id) && !whyNot(byId.get(i.id), rules, day));

  return {
    /** New week. Locked meals stay, unless they break a rule: then they are replaced and counted in `unlocked`. */
    week(old = emptyWeek(courses), tries = 250, before = []) {
      // Dishes eaten the week before count a little, so two weeks in a row do not look the same.
      const used = new Map(before.map(id => [id, 0.6])), plan = []; let unlocked = 0;
      const keep = old.map((day, d) => Object.fromEntries(meals(day).filter(([s, m]) => {
        if (!slotsFor(courses[d]).includes(s)) return false;
        if (!m.locked) return false;
        if (allowed(m, d) || m.items.length === 0) return true;
        unlocked++; return false;
      })));
      keep.forEach(day => count(used, dayItems(day)));
      let yesterday = new Set();
      for (let d = 0; d < DAYS.length; d++) {
        let best = null, bestCost = Infinity;
        const others = new Map(used); dayItems(keep[d]).forEach(i => others.set(i.id, others.get(i.id) - 1));
        for (let i = 0; i < tries; i++) {
          const day = {};
          for (const s of slotsFor(courses[d])) day[s] = keep[d][s] ?? { ...makeMeal(d, s, used), locked: false };
          const c = cost(d, day, others, yesterday);
          if (c < bestCost) { best = day; bestCost = c; }
        }
        for (const s of slotsFor(courses[d])) if (!keep[d][s]) count(used, best[s].items);
        yesterday = new Set(dayItems(best).map(i => i.id));
        plan.push(best);
      }
      return { plan, unlocked };
    },
    /** A different meal for one slot, chosen to suit the rest of that day. */
    meal(plan, d, slot, tries = 60) {
      const used = new Map(); plan.forEach((day, i) => meals(day).forEach(([s, m]) => { if (i !== d || s !== slot) count(used, m.items); }));
      const now = plan[d][slot]?.items.map(i => i.id).join();
      const near = new Set([d - 1, d + 1].filter(i => plan[i]).flatMap(i => dayItems(plan[i]).map(x => x.id)));
      let best = null, bestCost = Infinity;
      for (let i = 0; i < tries; i++) {
        const m = { ...makeMeal(d, slot, used), locked: false };
        const c = cost(d, { ...plan[d], [slot]: m }, used, near) + (m.items.map(i => i.id).join() === now ? 100 : 0) + rng() * 0.5;
        if (c < bestCost) { best = m; bestCost = c; }
      }
      return best;
    },
  };
}
