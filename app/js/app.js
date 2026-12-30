import { tag, whyNot, byHandOnly, search, mentions, ALLERGENS, DIETS, CUISINES, RULED_OUT, KINDS, norm, alsoIn, notJain } from './rules.js';
import { DAYS, SLOTS, COURSES, SMALL, BRUNCH, usualBrunch, slotsFor, isOff, dayTarget, makePlanner, totals, dayItems, violations, emptyWeek, toBrunch, fromBrunch } from './planner.js';
import { BACK, AHEAD, weekKey, weekRange, weekName, dayDate, prune } from './weeks.js';
import { load, save, backup, fromBackup, webLink, cleanTags, cleanExtra, stored, MAX_STEPS, MAX_TAG, MAX_TAGS, MAX_OWN } from './store.js';

const $ = s => document.querySelector(s);
const main = $('#main'), sheet = $('#sheet'), toastEl = $('#toast');
const cuisines = i => Object.fromEntries(Object.entries(CUISINES).map(([k, v]) => [k, v[i]]));
const ROLES = { breakfast: 'Breakfast', staple: 'Roti or rice', onepot: 'One-pot meal', protein: 'Dal or curry', sabzi: 'Sabzi', side: 'Raita or salad', ...KINDS, extra: 'Chutney or pickle' };

/** Build an element. Text is always set as text, so dish names can never inject HTML. */
function h(name, props = {}, ...kids) {
  const el = document.createElement(name);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter(k => k != null && k !== false));
  return el;
}
function svg(inner, cls) {
  const t = document.createElement('template');
  t.innerHTML = `<svg viewBox="0 0 24 24" class="${cls ?? ''}" aria-hidden="true">${inner}</svg>`; // fixed strings only
  return t.content.firstChild;
}
const ICON = {
  shuffle: '<path d="M3 7h3c5 0 7 10 12 10h3M3 17h3c2 0 3.300-1.600 4.500-3.500M14 9c1.200-1.300 2.400-2 4-2h3M18 4l3 3-3 3M18 14l3 3-3 3"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  unlock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.500-2"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  bin: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
};
const mark = diet => {
  const s = svg(`<rect x="2" y="2" width="20" height="20" rx="2" fill="none" stroke="currentColor" stroke-width="2"/>${diet === 'veg' ? '<circle cx="12" cy="12" r="5" fill="currentColor"/>' : diet === 'egg' ? '<ellipse cx="12" cy="12" rx="4.500" ry="6" fill="currentColor"/>' : '<path d="M12 6l6 11H6z" fill="currentColor"/>'}`, `mark ${diet}`);
  s.removeAttribute('aria-hidden'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', DIETS[diet]); return s;
};
const iconBtn = (icon, label, onclick, pressed) => h('button', { type: 'button', class: 'icon', 'aria-label': label, title: label, onclick, 'aria-pressed': pressed == null ? null : String(pressed) }, svg(ICON[icon]));
const num = n => Math.round(n).toLocaleString('en-IN');
const amount = n => String(Math.round(n * 100) / 100).replace(/^0?\.5$/, '½').replace(/\.5$/, '½');
const many = u => /(li|dosa|chapati|pesarattu|uttapam)$/.test(u) ? u : /half$/.test(u) ? u.replace(/f$/, 'ves') : /(s|sh|ch)$/.test(u) ? u + 'es' : u + 's';
const qty = (d, n) => `${amount(n)} ${n > 1 ? many(d.unit) : d.unit}`;

let toastTimer;
function toast(text, undo) {
  clearTimeout(toastTimer);
  toastEl.replaceChildren(text, ...(undo ? [' ', h('button', { type: 'button', class: 'link', style: 'color:inherit;text-decoration:underline', onclick: () => { toastEl.replaceChildren(); undo(); } }, 'Undo')] : []));
  const hide = () => { toastTimer = setTimeout(() => toastEl.matches(':focus-within, :hover') ? hide() : toastEl.replaceChildren(), undo ? 8000 : 4000); }; // stays while someone is reaching for Undo
  hide();
}

// ---- state ----
const byName = new Intl.Collator('en');
let builtIn = [], credits = [], state = load(), dishes = [], byId = new Map();
const ui = { tab: 'week', day: (new Date().getDay() + 6) % 7, week: 0, q: '', diet: '', role: '', region: '', tag: '', people: 4 };
let warnedSave = false, shown = new Date(), lastStored = stored();
function commit() {
  toastEl.replaceChildren(); // an older Undo would also take back this change
  refreshDishes();
  if (!save(state) && !warnedSave) { warnedSave = true; toast('This browser would not save your changes. They will be lost when you close the page.'); }
  lastStored = stored();
  render();
}
function refreshDishes() {
  const hidden = new Set(state.hidden);
  // The built-in dishes are tagged once, when they load; only the user's own can change.
  dishes = [...builtIn.filter(d => !state.mine[d.id]), ...Object.values(state.mine).map(tag)].map(d => { const tags = state.extras[d.id]?.tags ?? []; return { ...d, hidden: hidden.has(d.id), tags, hay: tags.length ? d.hay + ',' + norm(tags.join(' , ')) : d.hay }; }).sort((a, b) => byName.compare(a.name, b.name));
  byId = new Map(dishes.map(d => [d.id, d]));
}
/** Change the state, with a one-tap way back. */
function change(text, fn) {
  const before = structuredClone(state);
  fn(); commit();
  toast(typeof text === 'function' ? text() : text, () => { state = before; commit(); });
}
/** When the page comes back into view: take in what another tab saved, and move on if a new week has begun. */
function catchUp() {
  const other = stored() !== lastStored, newWeek = weekKey(new Date()) !== weekKey(shown);
  if (!other && !newWeek) return;
  sheet.close(); toastEl.replaceChildren();
  if (other) { lastStored = stored(); state = load(); refreshDishes(); }
  if (newWeek) { ui.week = 0; ui.day = (new Date().getDay() + 6) % 7; }
  render();
}
/** Counted from the day the screen was drawn, so a tap just after Sunday midnight still changes the week on screen. */
const keyNow = (offset = ui.week) => weekKey(shown, offset);
/** The week on screen: { plan, courses, from } or undefined if nothing is planned. */
const week = () => state.weeks[keyNow()];
const planner = (courses = week().courses) => makePlanner(dishes, state.rules, Math.random, courses);

// ---- week ----
function planWeek() {
  const w = week(); let unlocked = 0;
  change(() => !unlocked ? 'Week planned.' : unlocked === 1 ? 'One locked meal broke your rules, so it was replaced.' : `${unlocked} locked meals broke your rules, so they were replaced.`, () => {
    const courses = w?.courses ?? structuredClone(state.courses), last = state.weeks[keyNow(ui.week - 1)];
    const r = planner(courses).week(w?.plan, 250, last ? last.plan.flatMap(dayItems).map(i => i.id) : []);
    state.weeks[keyNow()] = { plan: r.plan, courses, from: w?.from }; unlocked = r.unlocked;
  });
  if (!w) toast('Your week is ready. Tap a dish to change it.');
}
function rulesSummary() {
  const r = state.rules, out = [r.jain ? 'Jain' : { veg: 'Veg only', egg: 'Veg and egg', nonveg: 'Veg, egg and non-veg' }[r.diet]];
  out.push(r.regions.length === Object.keys(CUISINES).length ? 'all cuisines' : r.regions.length ? r.regions.map(k => CUISINES[k][1]).join(' + ') : 'no cuisine chosen');
  const allergens = r.allergens.filter(a => !RULED_OUT[r.diet].includes(a)); // the diet already says the rest
  if (allergens.length) out.push('no ' + allergens.map(a => ALLERGENS[a][0].toLowerCase()).join(', '));
  if (r.avoid.length) out.push('avoid ' + r.avoid.join(', '));
  if (r.treats) out.push('sweets and fried dishes too');
  if (r.vegDays.length && r.diet !== 'veg') out.push('veg-only on ' + r.vegDays.map(d => DAYS[d].slice(0, 3)).join(', '));
  return out.join('; ');
}
const courseKeys = [...Object.keys(SLOTS)];
/** Merge a day's breakfast and lunch into brunch, or split them again. */
function setBrunch(w, d, on, parts = usualBrunch()) {
  if (on === !!w.courses[d].brunch) return;
  w.plan[d] = on ? toBrunch(w.plan[d]) : fromBrunch(w.plan[d]);
  w.courses[d].brunch = on ? parts : null;
  if (!on) for (const s of ['breakfast', 'lunch']) if (!w.plan[d][s].items.length) w.plan[d][s] = planner(w.courses).meal(w.plan, d, s);
}
function coursesSheet(d) {
  const now = week().courses[d];
  const part = (s, label, options, on) => group(label, checks(s, options, on));
  const brunch = h('input', { type: 'checkbox', name: 'merge', value: 'yes', onchange: () => show() }); brunch.checked = !!now.brunch;
  const apart = ['breakfast', 'lunch'].map(s => part(s, SLOTS[s], s === 'lunch' ? COURSES : SMALL.breakfast, now[s]));
  const merged = part('brunch', 'Brunch', BRUNCH, now.brunch ?? usualBrunch());
  const show = () => { apart.forEach(el => { el.hidden = brunch.checked; }); merged.hidden = !brunch.checked; };
  const form = h('form', { class: 'sheet-body', style: 'padding:0', onsubmit: e => {
    e.preventDefault();
    const f = new FormData(form), on = brunch.checked, all = e.submitter?.value === 'all';
    const next = Object.fromEntries(courseKeys.map(s => [s, f.getAll(s)])); next.brunch = on ? next.brunch : null;
    const days = all ? DAYS.map((_, i) => i) : [d];
    sheet.close();
    change(all ? 'Courses saved for every day.' : `Courses saved for ${DAYS[d]}.`, () => {
      const w = week();
      for (const i of days) {
        const was = structuredClone(w.courses[i]);
        // Merging keeps the dishes you already had, unless the parts of the brunch were changed too.
        setBrunch(w, i, on, usualBrunch());
        const before = { ...was, brunch: w.courses[i].brunch };
        w.courses[i] = structuredClone(next); state.courses[i] = structuredClone(next);
        for (const s of slotsFor(next)) if (String(before[s]) !== String(next[s]) && !w.plan[i][s].locked) w.plan[i][s] = planner(w.courses).meal(w.plan, i, s);
      }
    });
  } },
    h('p', { class: 'small soft' }, 'Untick everything in a meal to leave it out. Changed meals are planned again, unless they are locked. Weeks you plan later start with these courses.'),
    h('div', { class: 'checks' }, h('label', {}, brunch, 'Merge breakfast and lunch into brunch')),
    apart, merged,
    part('snack', 'Snack', SMALL.snack, now.snack), part('dinner', 'Dinner', COURSES, now.dinner),
    h('div', { class: 'row' }, h('button', { class: 'btn main', value: 'day' }, `Save for ${DAYS[d]}`), h('button', { class: 'btn', value: 'all' }, 'Use for every day')));
  show(); openSheet(`Courses for ${DAYS[d]}`, form);
}
function mealCard(w, d, slot, bad, past) {
  const m = w.plan[d][slot], label = SLOTS[slot], on = `${label}, ${DAYS[d]}`, off = isOff(w.courses[d], slot);
  // One tap takes a dish out of this meal; Undo brings it back. A locked meal has to be unlocked first.
  const remove = (it, name) => !past && !m.locked && iconBtn('close', `Remove ${name} from ${on}`, () => change(`${name} removed.`, () => m.items.splice(m.items.indexOf(it), 1)));
  return h('section', { class: 'meal' + (m.locked && !past ? ' locked' : ''), 'aria-label': on },
    h('header', { class: past ? 'plain' : null },
      h('h3', { class: 'grow' }, label),
      !past && iconBtn(m.locked ? 'lock' : 'unlock', m.locked ? `Unlock ${on}` : `Lock ${on}`, () => { m.locked = !m.locked; commit(); }, m.locked),
      !past && !m.locked && !off && iconBtn('shuffle', `Suggest another ${on}`, () => change(`${label} changed.`, () => { const w = week(); w.plan[d][slot] = planner().meal(w.plan, d, slot); })),
      !past && !m.locked && m.items.length > 0 && iconBtn('bin', `Clear ${on}`, () => change(`${label} cleared.`, () => { week().plan[d][slot] = { items: [], locked: false, gaps: [] }; }))),
    h('ul', {}, m.items.map(it => {
      const dish = byId.get(it.id), why = bad.find(v => v.slot === slot && v.id === it.id)?.why;
      if (!dish) return h('li', {}, past ? h('p', { class: 'gap small soft' }, 'A dish you have since deleted.') : h('button', { type: 'button', class: 'dish', onclick: () => swapSheet(d, slot, it) }, h('span', { class: 'bad' }, 'Deleted dish. Tap to replace.')), remove(it, 'Deleted dish'));
      return h('li', {}, h('button', { type: 'button', class: 'dish', onclick: () => past ? dishSheet(dish) : swapSheet(d, slot, it) }, mark(dish.diet),
        h('span', { class: 'grow' }, h('span', { class: 'name' }, dish.name), h('span', { class: 'hi', lang: 'hi' }, dish.hi ?? ''), why && h('span', { class: 'bad small' }, ` ${dish.hi ? ' ' : ''}This dish ${why}`)),
        h('span', { class: 'qty' }, qty(dish, it.n))), remove(it, dish.name));
    })),
    !m.items.length && (off || past) && h('p', { class: 'gap small soft' }, `${label} is not planned on ${DAYS[d]}.`),
    m.gaps?.length > 0 && h('p', { class: 'gap small soft' }, `No ${m.gaps.join(' or ')} fits your rules.`),
    !past && !m.locked && h('button', { type: 'button', class: 'link', onclick: () => pickSheet(d, slot) }, 'Add a dish'));
}
function dayView(w, d, bad, past) {
  const day = w.plan[d], c = w.courses[d], slots = slotsFor(c), t = totals(dayItems(day), byId), T = dayTarget(c, day), mine = bad.filter(v => v.day === d);
  const without = slots.filter(s => isOff(c, s) && !day[s].items.length).map(s => SLOTS[s].toLowerCase());
  const cell = (name, val, of) => h('div', {}, h('dt', {}, name), h('dd', {}, val, h('span', {}, of)));
  return h('section', { class: 'day', hidden: d !== ui.day },
    h('div', { class: 'day-head' }, h('h2', {}, DAYS[d]), !past && h('div', { class: 'day-tools' },
      h('button', { type: 'button', class: 'link', 'aria-label': `${c.brunch ? 'Split' : 'Make'} brunch, ${DAYS[d]}`, onclick: () => change(c.brunch ? 'Breakfast and lunch are separate again.' : 'Breakfast and lunch merged into brunch.', () => setBrunch(week(), d, !c.brunch)) }, c.brunch ? 'Split brunch' : 'Make brunch'),
      h('button', { type: 'button', class: 'link', 'aria-label': `Courses for ${DAYS[d]}`, onclick: () => coursesSheet(d) }, 'Courses'))),
    h('dl', { class: 'nutri' }, cell('Calories', num(t.kcal), `of ${num(T.kcal)}`), cell('Protein', `${num(t.protein)} g`, `of ${num(T.protein)} g`),
      cell('Iron', `${num(t.iron)} mg`, `of ${num(T.iron)} mg`), cell('Fibre', `${num(t.fibre)} g`, '')),
    without.length > 0 && without.length < slots.length && h('p', { class: 'small soft', style: 'margin-bottom:12px' }, `Targets leave out ${without.join(' and ')}.`),
    t.unknown > 0 && h('p', { class: 'small soft', style: 'margin-bottom:12px' }, `${t.unknown === 1 ? 'One dish has' : `${t.unknown} dishes have`} no nutrition numbers, so these totals are too low.`),
    slots.map(s => mealCard(w, d, s, mine, past)));
}
function weekNav() {
  const go = by => () => { ui.week += by; render(); };
  const arrow = (by, label, icon, stop) => { const b = iconBtn(icon, label, go(by)); b.disabled = stop; return b; };
  return h('div', { class: 'week-nav' }, arrow(-1, 'Week before', 'back', ui.week <= -BACK),
    h('p', { 'aria-live': 'polite' }, h('strong', {}, weekName(ui.week)), h('span', { class: 'small soft' }, weekRange(keyNow()))), arrow(1, 'Week after', 'next', ui.week >= AHEAD));
}
const btn = (label, onclick, cls = '') => h('button', { type: 'button', class: `btn ${cls}`, onclick }, label);
function weekScreen() {
  const bar = h('div', { class: 'row rules-bar' }, h('p', { class: 'grow small' }, rulesSummary()), btn('Cuisines', cuisineSheet), btn('Change rules', rulesSheet));
  const w = week(), past = ui.week < 0, nav = weekNav(), savedBtn = state.saved.length > 0 && btn('Saved weeks', savedSheet);
  if (!w && past) return [nav, h('p', { class: 'note' }, 'Nothing was planned for this week.')];
  if (!w) return [nav, bar, h('p', { class: 'note' }, 'Set your food rules, then let the app fill the week. You can change any dish afterwards.'),
    h('div', { class: 'row' }, btn('Plan this week', planWeek, 'main'), savedBtn, btn('Start with an empty week', () => { const courses = structuredClone(state.courses); state.weeks[keyNow()] = { plan: emptyWeek(courses), courses }; commit(); }))];
  const bad = past ? [] : violations(w.plan, state.rules, byId), from = state.saved.find(s => s.id === w.from);
  return [nav, past ? h('p', { class: 'small soft' }, 'This week is over, so it can only be viewed.') : bar,
    bad.length > 0 && h('div', { class: 'warn' }, h('p', {}, bad.length === 1 ? 'One dish in this week breaks your rules.' : `${bad.length} dishes in this week break your rules.`),
      h('button', { type: 'button', class: 'btn', style: 'margin-top:8px', onclick: fixBad }, 'Replace those meals')),
    h('div', { class: 'days', role: 'group', 'aria-label': 'Day' }, DAYS.map((n, d) => h('button', { type: 'button', 'aria-label': n + (bad.some(v => v.day === d) ? ', breaks a rule' : ''), 'aria-pressed': String(d === ui.day), class: bad.some(v => v.day === d) ? 'has-bad' : null, onclick: () => { ui.day = d; render(); } }, n.slice(0, 3), h('span', {}, String(dayDate(keyNow(), d).getDate()))))),
    h('div', { class: 'week' }, DAYS.map((_, d) => dayView(w, d, bad, past))),
    h('div', { class: 'row', style: 'margin-top:16px' }, past ? btn('Copy to this week', copyToNow, 'main') : btn('Plan again', planWeek, 'main'),
      btn('Print week', printWeek), from && !past && btn(`Save changes to ${from.name}`, () => storeWeek(from.name)), btn(from && !past ? 'Save as new' : 'Save week', saveSheet), savedBtn),
    !past && h('p', { class: 'small soft', style: 'margin-top:16px' }, 'Amounts and totals are for one adult who sits for most of the day. They are estimates, not medical advice. Lock a meal to keep it when you plan again.')];
}
function fixBad() {
  change('Meals replaced.', () => {
    const p = planner(), { plan } = week();
    for (const v of violations(plan, state.rules, byId)) if (plan[v.day][v.slot].items.some(i => i.id === v.id)) plan[v.day][v.slot] = p.meal(plan, v.day, v.slot);
  });
}
function copyToNow() {
  const copy = structuredClone(week());
  ui.week = 0;
  change(state.weeks[keyNow()] ? 'This week was replaced with the copy.' : 'Copied to this week.', () => { state.weeks[keyNow()] = copy; });
}

// ---- print ----
const paper = $('#print');
/** The week on screen as one table for paper: a row for each day, with the dishes in English and Hindi. */
function fillPaper() {
  const w = ui.tab === 'week' && week();
  document.body.classList.toggle('has-paper', !!w);
  if (!w) return paper.replaceChildren();
  const cell = (w, d, s, span) => h('td', { colspan: span }, span && h('strong', {}, 'Brunch'), h('ul', {}, w.plan[d][s].items.map(it => {
    const dish = byId.get(it.id);
    return dish && h('li', {}, dish.name, dish.hi && h('span', { lang: 'hi' }, ` ${dish.hi}`), `, ${qty(dish, it.n)}`);
  })));
  const row = (_, d) => {
    const day = w.plan[d], t = totals(dayItems(day), byId);
    return h('tr', {}, h('th', { scope: 'row' }, DAYS[d], h('span', {}, dayDate(keyNow(), d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })), t.kcal > 0 && h('span', {}, `${num(t.kcal)} kcal`), t.kcal > 0 && h('span', {}, `${num(t.protein)} g protein`)),
      day.brunch ? cell(w, d, 'brunch', 2) : [cell(w, d, 'breakfast'), cell(w, d, 'lunch')], cell(w, d, 'snack'), cell(w, d, 'dinner'));
  };
  paper.replaceChildren(h('h2', {}, `Meals for ${weekRange(keyNow())}`), h('table', {}, h('thead', {}, h('tr', {}, ['Day', 'Breakfast', 'Lunch', 'Snack', 'Dinner'].map(x => h('th', { scope: 'col' }, x)))), h('tbody', {}, DAYS.map(row))),
    h('p', {}, 'Amounts and totals are for one adult. They are estimates, not medical advice. Made with D-Weekly Thali.'));
}
function printWeek() {
  fillPaper();
  globalThis.ThaliApp ? globalThis.ThaliApp.print() : print(); // the Android app prints through its own window
}
addEventListener('beforeprint', fillPaper); // so that the browser's own print command works too

// ---- saved weeks ----
const sameName = name => state.saved.find(s => s.name.toLowerCase() === name.toLowerCase());
function storeWeek(name) {
  const old = sameName(name);
  change(old ? `${old.name} updated.` : `${name} saved.`, () => {
    const w = week(), one = { id: old?.id ?? 'w-' + Date.now().toString(36), name: old?.name ?? name, plan: structuredClone(w.plan), courses: structuredClone(w.courses) };
    state.saved = old ? state.saved.map(s => s.id === old.id ? one : s) : [...state.saved, one];
    if (ui.week >= 0) w.from = one.id;
  });
}
function nameSheet(title, value, button, done) {
  const err = h('p', { class: 'small bad', role: 'alert' }), input = h('input', { id: 'week-name', maxlength: 40, autocomplete: 'off', value });
  const form = h('form', { class: 'sheet-body', style: 'padding:0', onsubmit: e => { e.preventDefault(); const name = input.value.trim(); const problem = name ? done(name) : 'Give the week a name.'; if (problem) err.textContent = problem; } },
    h('div', {}, h('label', { for: 'week-name' }, 'Name'), input, err), h('button', { class: 'btn main' }, button));
  openSheet(title, form); input.select();
}
const saveSheet = () => nameSheet('Save this week', `Week of ${weekRange(keyNow()).split(' to ')[0]}`, 'Save', name => {
  if (sameName(name)) return `You already have a week called ${name}. Use another name.`;
  sheet.close(); storeWeek(name);
});
function savedSheet() {
  openSheet('Saved weeks', [h('p', { class: 'small soft' }, `Using a saved week puts a copy in ${ui.week < 0 ? 'this week' : weekName(ui.week).toLowerCase()}. To edit a saved week, use it, change it, then save the changes.`),
    h('ul', { class: 'list' }, state.saved.map(s => h('li', { class: 'saved' }, h('p', { class: 'grow name' }, s.name), h('div', { class: 'row' },
      btn('Use', () => { sheet.close(); if (ui.week < 0) ui.week = 0; change(`${s.name} is now ${weekName(ui.week).toLowerCase()}.`, () => { state.weeks[keyNow()] = { plan: structuredClone(s.plan), courses: structuredClone(s.courses), from: s.id }; }); }, 'main'),
      btn('Rename', () => nameSheet(`Rename ${s.name}`, s.name, 'Save name', name => { const other = sameName(name); if (other && other.id !== s.id) return `You already have a week called ${name}.`; sheet.close(); change('Name saved.', () => { state.saved.find(x => x.id === s.id).name = name; }); })),
      btn('Delete', () => { sheet.close(); change(`${s.name} deleted.`, () => { state.saved = state.saved.filter(x => x.id !== s.id); }); }, 'danger')))))]);
}

// ---- sheets ----
function openSheet(title, body) {
  sheet.replaceChildren(h('div', { class: 'sheet-head' }, h('h2', { id: 'sheet-title' }, title), iconBtn('close', 'Close', () => sheet.close())), h('div', { class: 'sheet-body' }, body));
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
const dishRow = (d, right, onclick, cls) => h('li', { class: cls }, h('button', { type: 'button', class: 'dish', onclick }, mark(d.diet),
  h('span', { class: 'grow' }, h('span', { class: 'name' }, d.name), h('span', { class: 'hi', lang: 'hi' }, d.hi ?? '')), h('span', { class: 'qty' }, right)));
const kcal = d => d.kcal == null ? 'no numbers' : `${num(d.kcal * d.n)} kcal`;
const fitting = d => dishes.filter(x => !x.hidden && !whyNot(x, state.rules, d));
const slotRoles = slot => ({ brunch: ['breakfast', 'staple', 'onepot', 'protein', 'sabzi', 'side', 'extra'], breakfast: ['breakfast', 'staple', 'side', 'protein', 'extra'], snack: ['snack', 'side', 'extra'] })[slot] ?? ['staple', 'onepot', 'protein', 'sabzi', 'side', 'extra'];
/** A long list of dishes, one page at a time. */
const PAGE = 60;
function dishList(found, row) {
  const ul = h('ul', { class: 'list' }), more = h('button', { type: 'button', class: 'btn', style: 'margin-top:12px', onclick: () => { const at = ul.children.length; show(); ul.children[at]?.querySelector('button, input').focus(); } });
  const show = () => {
    ul.append(...found.slice(ul.children.length, ul.children.length + PAGE).map(row));
    const left = found.length - ul.children.length;
    more.hidden = !left; more.textContent = `Show ${Math.min(left, PAGE)} more`;
  };
  show();
  return [ul, more];
}

function swapSheet(d, slot, item) {
  const meal = week().plan[d][slot], i = meal.items.indexOf(item), dish = byId.get(item.id);
  const alt = fitting(d).filter(x => x.id !== item.id && (dish ? x.roles.some(r => dish.roles.includes(r)) : true) && !meal.items.some(m => m.id === x.id));
  const setN = n => { item.n = Math.min(10, Math.max(.5, n)); commit(); out.textContent = qty(dish, item.n); };
  const out = h('span', { 'aria-live': 'polite', style: 'min-width:96px;text-align:center' }, dish ? qty(dish, item.n) : '');
  const list = h('div', {}), draw = region => {
    const found = alt.filter(x => !region || x.region === region);
    list.replaceChildren(...(found.length ? dishList(found, x => dishRow(x, kcal(x), () => { sheet.close(); change(`Swapped for ${x.name}.`, () => meal.items.splice(i, 1, { id: x.id, n: x.n })); }))
      : [h('p', { class: 'soft' }, 'No other dish of this kind fits your rules.')]));
  };
  openSheet(dish?.name ?? 'Deleted dish', [
    dish && h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', 'aria-label': 'Less', onclick: () => setN(item.n - .5) }, '−'), out, h('button', { type: 'button', class: 'btn', 'aria-label': 'More', onclick: () => setN(item.n + .5) }, '+'),
      h('span', { class: 'soft small' }, 'for one adult')),
    dish && h('p', { class: 'small soft' }, dish.ingredients.length ? 'Made with ' + dish.ingredients.map(x => x.name.toLowerCase()).join(', ') : 'No ingredients listed.'),
    dish && h('button', { type: 'button', class: 'btn', onclick: () => dishSheet(dish) }, 'Recipe, video and tags'),
    h('button', { type: 'button', class: 'btn danger', onclick: () => { sheet.close(); change('Dish removed.', () => meal.items.splice(i, 1)); } }, 'Remove from this meal'),
    h('div', {}, h('h3', { style: 'margin-bottom:8px' }, 'Swap for'), cuisineSelect(draw)), list]);
  draw('');
}
function pickSheet(d, slot) {
  const meal = week().plan[d][slot], pick = { q: '', region: '', role: '', tag: '' };
  const list = h('div', {});
  const draw = () => {
    // Without a search or a type, only dishes that suit this meal are listed.
    const found = fitting(d).filter(x => !meal.items.some(m => m.id === x.id) && (!pick.region || x.region === pick.region) && (!pick.tag || x.tags.includes(pick.tag)) && (!pick.role || x.types.includes(pick.role))
      && (pick.q ? search(x, pick.q) : pick.role || pick.tag || x.roles.some(r => slotRoles(slot).includes(r))));
    list.replaceChildren(...(found.length ? dishList(found, x => dishRow(x, kcal(x), () => { sheet.close(); change(`${x.name} added.`, () => { meal.items.push({ id: x.id, n: x.n }); meal.gaps = []; }); }))
      : [h('p', { class: 'soft' }, 'No dish that fits your rules matches this.')]));
  };
  const set = k => v => { pick[k] = v; draw(); };
  openSheet(`Add to ${SLOTS[slot].toLowerCase()}, ${DAYS[d]}`, [h('div', {}, h('label', { for: 'pick-q' }, 'Dish or ingredient'), h('input', { id: 'pick-q', type: 'search', autocomplete: 'off', oninput: e => set('q')(e.target.value) })),
    h('div', { class: 'nums' }, select('pick-role', 'Type', 'Suits this meal', ROLES, set('role')), cuisineSelect(set('region')), allTags().length > 0 && select('pick-tag', 'Tag', 'All', tagOptions(), set('tag'))), list]);
  draw();
}
const select = (id, label, all, options, onpick) => h('div', {}, h('label', { for: id }, label), h('select', { id, onchange: e => onpick(e.target.value) }, h('option', { value: '' }, all), Object.entries(options).map(([k, l]) => h('option', { value: k }, l))));
/** Every tag in use, in order. */
/** Every tag: those made on the Tags screen, which may have no dish yet, and those on a dish. */
const allTags = () => cleanTags([...state.tags, ...Object.values(state.extras).flatMap(e => e.tags)], Infinity).sort(byName.compare);
/** Tick boxes for the tags in use and a box for new ones, for any form about one dish. */
const tagFields = chosen => group('Tags (optional)', allTags().length > 0 && checks('tags', tagOptions(), chosen), h('div', { style: 'margin-top:8px' }, h('label', { for: 'x-new' }, 'New tags, separated by commas'), h('input', { id: 'x-new', name: 'new', autocomplete: 'off', maxlength: 200, placeholder: 'kids like it, quick, tiffin' })));
/** The tags chosen in such a form, or null if there are too many. A new tag that only differs in capitals from one in use becomes that one. */
function readTags(f) {
  const used = allTags(), all = [...f.getAll('tags'), ...splitList(f.get('new'))];
  return new Set(all.map(t => t.toLowerCase())).size > MAX_TAGS ? null : cleanTags(all.map(t => used.find(u => u.toLowerCase() === t.toLowerCase()) ?? t));
}
const NO_EXTRA = { tags: [], steps: '', video: '' };
/** The user's own recipe and link, the same in the dish form and in "Add my recipe". */
const recipeFields = e => [
  h('div', {}, h('label', { for: 'x-steps' }, 'My recipe (optional)'), h('textarea', { id: 'x-steps', name: 'steps', rows: 6, maxlength: MAX_STEPS, placeholder: 'One step on each line' }, e.steps)),
  h('div', {}, h('label', { for: 'x-video' }, 'Link to a video or recipe (optional)'), h('input', { id: 'x-video', name: 'video', type: 'url', inputmode: 'url', autocomplete: 'off', maxlength: 500, placeholder: 'https://', value: e.video }))];
/** Tags, recipe and link from such a form: { extra } or { wrong: what to tell the user }. */
function readExtra(f) {
  const typed = f.get('video').trim(), video = webLink(typed), tags = readTags(f);
  if (typed && !video) return { wrong: 'This link does not look right. It should start with https://' };
  return tags ? { extra: { tags, video, steps: f.get('steps') } } : { wrong: `A dish can have up to ${MAX_TAGS} tags.` };
}
const setExtra = (id, part) => { const next = cleanExtra({ ...NO_EXTRA, ...state.extras[id], ...part }); if (next) state.extras[id] = next; else delete state.extras[id]; };
const tagOptions = () => Object.fromEntries(allTags().map(t => [t, t]));

const checks = (name, options, chosen, type = 'checkbox') => h('div', { class: 'checks' }, Object.entries(options).map(([k, label]) => {
  const i = h('input', { type, name, value: k }); i.checked = chosen.includes(k); return h('label', {}, i, label);
}));
const group = (legend, ...body) => h('fieldset', {}, h('legend', {}, legend), ...body);
const splitList = s => [...new Set(s.split(/[,\n]/).map(x => x.trim()).filter(Boolean))];

/** Tick boxes for the cuisines, with how many dishes of each fit the rules, and buttons to tick all or none. */
function cuisineChecks(chosen) {
  const count = k => dishes.filter(d => d.region === k && !d.hidden && !byHandOnly(d, state.rules) && !whyNot(d, state.rules)).length;
  const box = checks('regions', Object.fromEntries(Object.entries(CUISINES).map(([k, v]) => [k, `${v[0]} (${count(k)})`])), chosen);
  const all = on => () => box.querySelectorAll('input').forEach(i => { i.checked = on; });
  return [box, h('div', { class: 'row' }, h('button', { type: 'button', class: 'link', onclick: all(true) }, 'Tick all'), h('button', { type: 'button', class: 'link', onclick: all(false) }, 'Untick all'))];
}
function cuisineSheet() {
  const err = h('p', { class: 'small bad', role: 'alert' });
  const form = h('form', { class: 'sheet-body', style: 'padding:0', onsubmit: e => {
    e.preventDefault();
    const regions = new FormData(form).getAll('regions'), again = e.submitter?.value === 'plan';
    if (!regions.length) { err.textContent = 'Tick at least one cuisine.'; return; }
    sheet.close(); change('Cuisines saved.', () => { state.rules = { ...state.rules, regions }; });
    if (again) planWeek();
  } }, h('p', { class: 'small soft' }, 'The number is how many dishes the app can plan with your rules.'), ...cuisineChecks(state.rules.regions), err,
    h('div', { class: 'row' }, h('button', { class: 'btn main', value: 'save' }, 'Save cuisines'), h('button', { class: 'btn', value: 'plan' }, week() ? 'Save and plan again' : 'Save and plan')));
  openSheet('Cuisines to plan from', form);
}
/** Cuisine drop-down for the lists of dishes to add or swap in. */
const cuisineSelect = onpick => h('div', {}, h('label', { for: 'pick-region' }, 'Cuisine'), h('select', { id: 'pick-region', onchange: e => onpick(e.target.value) }, h('option', { value: '' }, 'All cuisines'), Object.entries(cuisines(0)).map(([k, l]) => h('option', { value: k }, l))));

function rulesSheet() {
  const r = state.rules, unknown = h('p', { class: 'small bad', role: 'status' });
  const picked = new Set(r.allergens), days = new Set(r.vegDays.map(String)), daysNote = h('p', { class: 'small soft', style: 'margin-bottom:8px' }), locked = h('p', { class: 'small soft', style: 'margin-bottom:8px' });
  // Tick and grey out what the chosen diet already settles: allergens it rules out, and veg-only days for a veg family.
  // The user's own ticks come back if the diet changes.
  const lock = () => {
    const diet = new FormData(form).get('diet'), out = RULED_OUT[diet === 'jain' ? 'veg' : diet];
    form.querySelectorAll('[name=allergens]').forEach(i => { i.disabled = out.includes(i.value); i.checked = i.disabled || picked.has(i.value); });
    const veg = diet === 'veg' || diet === 'jain';
    form.querySelectorAll('[name=vegDays]').forEach(i => { i.disabled = veg; i.checked = veg || days.has(i.value); });
    daysNote.textContent = veg ? 'Every day is already veg with your diet.' : '';
    locked.textContent = (out.length ? `Your diet already rules out ${out.map(a => ALLERGENS[a][0].toLowerCase()).join(out.length > 2 ? ', ' : ' and ')}.` : '') + (diet === 'jain' ? ' Jain also leaves out onion, garlic, potato and other roots, mushroom and honey. They are not allergies, so they are not in this list.' : '');
  };
  const check = () => {
    const none = splitList(form.avoid.value).filter(t => !dishes.some(d => mentions(d, t)));
    unknown.textContent = none.length ? `No dish has "${none.join('", "')}". Check the spelling.` : '';
  };
  const form = h('form', { class: 'sheet-body', style: 'padding:0', onchange: e => {
    if (e.target.name === 'allergens') e.target.checked ? picked.add(e.target.value) : picked.delete(e.target.value);
    if (e.target.name === 'vegDays') e.target.checked ? days.add(e.target.value) : days.delete(e.target.value);
    if (e.target.name === 'diet') lock();
  }, onsubmit: e => {
    e.preventDefault();
    const f = new FormData(form), diet = f.get('diet');
    const next = { diet: diet === 'jain' ? 'veg' : diet, jain: diet === 'jain', allergens: [...picked], avoid: splitList(f.get('avoid')), vegDays: [...days].map(Number).sort(), regions: f.getAll('regions'), treats: f.has('treats') };
    sheet.close(); change('Rules saved.', () => { state.rules = next; });
  } },
    group('What your family eats', checks('diet', { veg: 'Veg only', egg: 'Veg and egg', nonveg: 'Veg, egg and non-veg', jain: 'Jain' }, [r.jain ? 'jain' : r.diet], 'radio'), h('p', { class: 'small soft', style: 'margin-top:4px' }, 'Jain means veg with no onion, garlic, potato or other roots, mushroom or honey.')),
    group('Cuisines to plan from', ...cuisineChecks(r.regions), h('p', { class: 'small soft', style: 'margin-top:4px' }, 'Dishes you add with “Any cuisine” are always included.')),
    group('Sweets and fried dishes', checks('treats', { yes: 'Plan these too' }, r.treats ? ['yes'] : []), h('p', { class: 'small soft', style: 'margin-top:4px' }, 'Kheer, cake, poori, samosa and the like. If this is not ticked, you can still add them to a meal yourself.')),
    group('Veg-only days', daysNote, checks('vegDays', Object.fromEntries(DAYS.map((n, i) => [i, n.slice(0, 3)])), r.vegDays.map(String))),
    group('Allergies', locked, checks('allergens', Object.fromEntries(Object.entries(ALLERGENS).map(([k, v]) => [k, v[0]])), r.allergens), h('p', { class: 'small soft', style: 'margin-top:4px' }, 'Based on the listed ingredients. Always check packets for traces. Dishes that list oil may be cooked in ghee, so use oil if you avoid dairy.')),
    h('div', {}, h('label', { for: 'avoid' }, 'Never plan these dishes or ingredients'), h('input', { id: 'avoid', name: 'avoid', autocomplete: 'off', placeholder: 'baingan, mushroom', value: r.avoid.join(', '), oninput: check }), unknown),
    h('button', { class: 'btn main' }, 'Save rules'));
  openSheet('Food rules', form); check(); lock();
}

// ---- foods ----
let foodList;
function foodsScreen() {
  const sel = (id, label, all, opts) => h('div', {}, h('label', { for: id }, label), h('select', { id, onchange: e => { ui[id] = e.target.value; drawFoods(); } }, h('option', { value: '' }, all), Object.entries(opts).map(([k, v]) => { const o = h('option', { value: k }, v); o.selected = ui[id] === k; return o; })));
  if (!allTags().includes(ui.tag)) ui.tag = ''; // the last dish with this tag may have lost it
  foodList = h('div', {});
  drawFoods();
  return [h('div', { class: 'row', style: 'align-items:end' }, h('div', { class: 'grow' }, h('label', { for: 'q' }, 'Search'), h('input', { id: 'q', type: 'search', placeholder: 'Dish or ingredient', autocomplete: 'off', value: ui.q, oninput: e => { ui.q = e.target.value; drawFoods(); } })),
    btn('Tags', tagsSheet), btn('Add dish', () => editSheet(), 'main')),
    h('div', { class: 'filters' }, sel('diet', 'Diet', 'All', { ...DIETS, jain: 'Jain' }), sel('role', 'Type', 'All', ROLES), sel('region', 'Cuisine', 'All', { ...cuisines(1), mine: 'My dishes' }), allTags().length > 0 && sel('tag', 'Tag', 'All', tagOptions())), foodList];
}
function drawFoods() {
  const found = dishes.filter(d => search(d, ui.q) && (!ui.diet || (ui.diet === 'jain' ? d.jain : d.diet === ui.diet)) && (!ui.role || d.types.includes(ui.role)) && (!ui.tag || d.tags.includes(ui.tag)) && (!ui.region || (ui.region === 'mine' ? d.custom : d.region === ui.region)));
  foodList.replaceChildren(h('p', { class: 'small soft', style: 'margin-bottom:8px', role: 'status' }, found.length === dishes.length ? `${dishes.length} dishes` : `${found.length} of ${dishes.length} dishes`),
    ...(found.length ? dishList(found, d => dishRow(d, d.hidden ? 'hidden' : kcal(d), () => dishSheet(d), d.hidden ? 'hidden-dish' : null))
      : [h('p', { class: 'note' }, 'No dish matches. Try another word, or add the dish yourself.')]));
}
function dishSheet(d) {
  const per = v => v == null ? 'not known' : num(v * d.n), original = builtIn.some(b => b.id === d.id);
  const why = whyNot(d, state.rules), byHand = byHandOnly(d, state.rules);
  openSheet(d.name, [
    h('p', {}, mark(d.diet), ` ${DIETS[d.diet]}${d.jain ? ', Jain' : ''}. ${d.types.map(r => ROLES[r]).join(', ')}. ${CUISINES[d.region]?.[0] ?? 'Any cuisine'}${d.custom && !original ? ', your dish' : ''}.`),
    why ? h('p', { class: 'bad' }, `Not planned, because it ${why}.`) : byHand && h('p', { class: 'small soft' }, byHand === 'treat' ? 'Sweets and fried dishes are planned only if you tick them in the food rules. You can add this to a meal yourself.' : 'Chutneys and pickles are planned only for meals where you tick them under Courses. You can also add this to a meal yourself.'),
    h('dl', { class: 'nutri', style: 'margin:0' }, [['Calories', per(d.kcal)], ['Protein', per(d.protein), 'g'], ['Iron', per(d.iron), 'mg'], ['Fibre', per(d.fibre), 'g']].map(([n, v, u]) => h('div', {}, h('dt', {}, n), h('dd', {}, v === 'not known' || !u ? v : `${v} ${u}`)))),
    h('p', { class: 'small soft' }, `For ${qty(d, d.n)}, one adult's helping.${d.fried ? ' It is deep-fried, and how much oil it takes up is an estimate.' : ''}`),
    amounts(d),
    h('div', {}, h('h3', {}, 'Contains'), h('p', {}, d.allergens.map(a => ALLERGENS[a][0]).join(', ') || 'No common allergen found in the listed ingredients.'), h('p', { class: 'small soft' }, 'An estimate from the ingredients. For an allergy, check every packet yourself.')),
    recipePart(d),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: () => editSheet(d) }, 'Edit dish'),
      h('button', { type: 'button', class: 'btn', onclick: () => { sheet.close(); change(d.hidden ? `${d.name} can be planned again.` : `${d.name} will not be planned.`, () => { state.hidden = d.hidden ? state.hidden.filter(x => x !== d.id) : [...state.hidden, d.id]; }); } }, d.hidden ? 'Plan this again' : 'Never plan this'),
      d.custom && h('button', { type: 'button', class: 'btn danger', onclick: () => { sheet.close(); change(original ? `${d.name} is back to the original.` : `${d.name} deleted.`, () => { delete state.mine[d.id]; if (!original) delete state.extras[d.id]; }); } }, original ? 'Undo my edits' : 'Delete'))]);
}
/** The ingredients, with amounts for as many people as the user cooks for if the recipe has them. */
function amounts(d) {
  if (!d.ingredients.some(i => /^[\d.]+ ?(g|ml)\b/.test(i.qty ?? ''))) return h('div', {}, h('h3', {}, 'Ingredients'), h('p', {}, d.ingredients.map(i => i.name).join(', ') || 'None listed.'));
  const list = h('ul', { class: 'amounts' }), out = h('span', { 'aria-live': 'polite', style: 'min-width:80px;text-align:center' });
  const round = x => x >= 100 ? Math.round(x / 5) * 5 : x >= 10 ? Math.round(x) : Math.round(x * 2) / 2 || .5;
  const draw = () => {
    out.textContent = `${ui.people} ${ui.people > 1 ? 'adults' : 'adult'}`;
    list.replaceChildren(...d.ingredients.map(i => {
      const m = /^([\d.]+) ?(.*)$/.exec(i.qty ?? ''), x = m && Number(m[1]) * d.n / (d.makes || 1) * ui.people;
      return h('li', {}, h('span', { class: 'grow' }, i.name), h('span', { class: 'soft' }, !m ? i.qty ?? '' : /^(g|ml)$/.test(m[2]) ? `${round(x)} ${m[2]}` : `${amount(Math.round(x * 4) / 4 || .25)} ${m[2]}`));
    }));
  };
  const step = by => () => { ui.people = Math.min(20, Math.max(1, ui.people + by)); draw(); };
  draw();
  return h('div', {}, h('h3', {}, 'Ingredients'), h('div', { class: 'row', style: 'margin:8px 0' }, h('button', { type: 'button', class: 'btn', 'aria-label': 'Fewer people', onclick: step(-1) }, '−'), out, h('button', { type: 'button', class: 'btn', 'aria-label': 'More people', onclick: step(1) }, '+')), list,
    h('p', { class: 'small soft', style: 'margin-top:4px' }, 'Raw weights, one helping each. They are estimates, so adjust to your taste.'));
}
const linkOut = (href, label, note) => h('li', {}, h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, label), note && h('span', { class: 'small soft', style: 'display:block' }, note));
/** Free recipe, videos, and what the user added. */
function recipePart(d) {
  const e = state.extras[d.id] ?? { tags: [], steps: '', video: '' }, { how, wiki } = builtIn.find(b => b.id === d.id) ?? {}, more = how ? alsoIn(how.steps, d) : [];
  return h('div', {}, h('h3', {}, 'Recipe and video'),
    how && h('div', { class: 'how' }, h('p', { class: 'small soft' }, `About ${how.time}`), h('ol', {}, how.steps.map(s => h('li', {}, s))),
      more.length > 0 && h('p', { class: 'small bad' }, `These steps also use something with ${more.map(a => ALLERGENS[a][0].toLowerCase()).join(', ')}, which this dish does not list. Leave it out if you need to.`)),
    e.steps && h('h4', {}, 'My recipe'), e.steps && h('p', { style: 'white-space:pre-line;overflow-wrap:anywhere' }, e.steps),
    h('ul', { class: 'links' },
      e.video && linkOut(e.video, 'Your video or recipe link', new URL(e.video).hostname),
      wiki && linkOut('https://en.wikibooks.org/wiki/Cookbook:' + encodeURIComponent(wiki.replace(/ /g, '_')), 'Recipe in the Wikibooks Cookbook', 'Free to share under CC BY-SA 4.0. Its ingredients may differ, so check them for allergies.'),
      linkOut('https://www.youtube.com/results?search_query=' + encodeURIComponent(`${d.name} recipe`), 'Find a video on YouTube'),
      !wiki && linkOut('https://en.wikibooks.org/w/index.php?ns102=1&search=' + encodeURIComponent(d.name.replace(/\(.*?\)/g, '').trim()), 'Search the free Wikibooks Cookbook')),
    e.tags.length > 0 && h('p', { style: 'margin-top:8px' }, h('strong', {}, 'Tags: '), e.tags.join(', ')),
    h('button', { type: 'button', class: 'btn', style: 'margin-top:8px', onclick: () => extraSheet(d) }, e.steps || e.video || e.tags.length ? 'Change my recipe, link and tags' : 'Add my recipe, link or tags'));
}
function extraSheet(d) {
  const e = state.extras[d.id] ?? { tags: [], steps: '', video: '' }, err = h('p', { class: 'small bad', role: 'alert' });
  const form = h('form', { class: 'sheet-body', style: 'padding:0', novalidate: true, onsubmit: ev => {
    ev.preventDefault();
    const { extra, wrong } = readExtra(new FormData(form));
    if (wrong) { err.textContent = wrong; return; }
    change(`${d.name} saved.`, () => setExtra(d.id, extra));
    sheet.close();
  } },
    tagFields(e.tags), ...recipeFields(e),
    err, h('button', { class: 'btn main' }, 'Save'));
  openSheet(d.name, form);
}
/** All tags, and a box to make a new one. */
function tagsSheet() {
  const err = h('p', { class: 'small bad', role: 'alert' }), count = t => dishes.filter(d => d.tags.includes(t)).length;
  const form = h('form', { novalidate: true, onsubmit: ev => {
    ev.preventDefault();
    const [name] = cleanTags([form.elements.tag.value]), had = name && allTags().find(t => t.toLowerCase() === name.toLowerCase());
    if (!name) { err.textContent = 'Type a name for the tag.'; return; }
    if (!had && state.tags.length >= MAX_OWN) { err.textContent = `You can make up to ${MAX_OWN} tags.`; return; }
    if (!had) change(`Tag ${name} created.`, () => { state.tags.push(name); });
    tagSheet(had ?? name);
  } }, h('label', { for: 't-new' }, 'New tag'), h('div', { class: 'row' }, h('input', { id: 't-new', name: 'tag', class: 'grow', autocomplete: 'off', maxlength: MAX_TAG, placeholder: 'tiffin' }), h('button', { class: 'btn main' }, 'Create tag')), err);
  openSheet('Tags', [h('p', { class: 'small soft' }, 'Use tags to group dishes of any type your own way, then filter by them.'), form,
    allTags().length ? h('ul', { class: 'list' }, allTags().map(t => h('li', {}, h('button', { type: 'button', class: 'dish', onclick: () => tagSheet(t) }, h('span', { class: 'grow name' }, t), h('span', { class: 'qty' }, count(t) === 1 ? '1 dish' : `${count(t)} dishes`)))))
      : h('p', { class: 'soft' }, 'No tags yet.')]);
}
/** One tag: tick the dishes that have it, from any type. */
function tagSheet(t) {
  const on = new Set(dishes.filter(d => d.tags.includes(t)).map(d => d.id)), had = new Set(on), pick = { q: '', role: on.size ? 'on' : '' };
  const list = h('div', {}), err = h('p', { class: 'small bad', role: 'alert' });
  const draw = () => {
    const found = dishes.filter(d => search(d, pick.q) && (!pick.role || (pick.role === 'on' ? had.has(d.id) || on.has(d.id) : d.types.includes(pick.role))));
    list.replaceChildren(...(found.length ? dishList(found, d => { const box = h('input', { type: 'checkbox', onchange: () => { box.checked ? on.add(d.id) : on.delete(d.id); err.textContent = ''; } }); box.checked = on.has(d.id); return h('li', {}, h('label', { class: 'dish' }, box, mark(d.diet), h('span', { class: 'grow name' }, d.name))); })
      : [h('p', { class: 'soft' }, 'No dish matches.')]));
  };
  const role = h('select', { id: 't-role', onchange: e => { pick.role = e.target.value; draw(); } }, Object.entries({ '': 'All types', ...(had.size ? { on: 'Dishes with this tag' } : {}), ...ROLES }).map(([k, l]) => { const o = h('option', { value: k }, l); o.selected = k === pick.role; return o; }));
  openSheet(`Tag: ${t}`, [h('div', {}, h('label', { for: 't-q' }, 'Find dishes to tag'), h('input', { id: 't-q', type: 'search', autocomplete: 'off', oninput: e => { pick.q = e.target.value; if (pick.role === 'on') { pick.role = role.value = ''; } draw(); } })),
    h('div', {}, h('label', { for: 't-role' }, 'Type'), role), list, err,
    h('div', { class: 'row tag-save' }, btn('Save', () => {
      const full = [...on].find(id => !had.has(id) && (state.extras[id]?.tags.length ?? 0) >= MAX_TAGS);
      if (full) { err.textContent = `${byId.get(full).name} already has ${MAX_TAGS} tags.`; err.scrollIntoView({ block: 'nearest' }); return; }
      sheet.close(); change(`Tag ${t} saved.`, () => { for (const d of dishes) if (on.has(d.id) !== had.has(d.id)) setExtra(d.id, { tags: on.has(d.id) ? [...d.tags, t] : d.tags.filter(x => x !== t) }); if (!state.tags.includes(t) && !on.size) state.tags.push(t); });
    }, 'main'), btn('Delete tag', () => { sheet.close(); change(`Tag ${t} deleted.`, () => { state.tags = state.tags.filter(x => x !== t); for (const d of dishes) if (d.tags.includes(t)) setExtra(d.id, { tags: d.tags.filter(x => x !== t) }); }); }, 'danger'))]);
  draw();
}
function editSheet(d) {
  const err = h('p', { class: 'bad', role: 'alert' }), v = d ?? { name: '', hi: '', roles: [], ingredients: [], n: 1, unit: 'bowl', diet: 'veg', jain: state.rules.jain, allergens: [], tags: [] };
  const number = (name, label) => h('div', {}, h('label', { for: 'e-' + name }, label), h('input', { id: 'e-' + name, name, type: 'number', inputmode: 'decimal', min: 0, max: 5000, step: 'any', value: v[name] ?? '' }));
  const form = h('form', { class: 'sheet-body', style: 'padding:0', novalidate: true, onsubmit: e => {
    e.preventDefault();
    const f = new FormData(form), name = f.get('name').trim(), types = f.getAll('roles'), kinds = types.filter(t => KINDS[t]), roles = [...types.filter(t => !KINDS[t]), ...(kinds.length ? ['snack'] : [])], n = Number(f.get('n'));
    const numbers = {}; let badNumber = false;
    for (const k of ['kcal', 'protein', 'iron', 'fibre']) { const raw = f.get(k).trim(); numbers[k] = raw === '' ? null : Number(raw); if (form.elements[k].validity.badInput || (raw !== '' && !(numbers[k] >= 0 && numbers[k] <= 5000))) badNumber = true; }
    if (!name) err.textContent = 'Give the dish a name.';
    else if (dishes.some(x => x.id !== d?.id && x.name.toLowerCase() === name.toLowerCase())) err.textContent = `You already have a dish called ${name}.`;
    else if (!roles.length) err.textContent = 'Choose at least one meal type.';
    else if (!splitList(f.get('ingredients')).length) err.textContent = 'List the ingredients, so diet and allergy rules can work.';
    else if (f.get('diet') === 'jain' && notJain([...splitList(f.get('ingredients')), name]).length) err.textContent = `This is not Jain, because of ${notJain([...splitList(f.get('ingredients')), name]).join(', ')}. Change it, or choose another diet.`;
    else if (f.get('diet') === 'jain' && f.getAll('contains').some(a => RULED_OUT.veg.includes(a))) err.textContent = 'A Jain dish cannot contain egg, fish or shellfish.';
    else if (readExtra(f).wrong) err.textContent = readExtra(f).wrong;
    else if (!(n > 0 && n <= 20)) err.textContent = 'One helping must be more than 0 and at most 20.';
    else if (badNumber) err.textContent = 'Nutrition must be numbers from 0 to 5,000, or left empty.';
    else {
      const id = d?.id ?? 'my-' + Date.now().toString(36);
      const kept = Object.fromEntries((d?.ingredients ?? []).map(i => [i.name, i]));
      const dish = { id, custom: true, name, hi: f.get('hi').trim(), alt: d?.alt ?? '', region: f.get('region'), roles, n, unit: f.get('unit').trim() || 'serving', kinds, diet: f.get('diet') === 'jain' ? 'veg' : f.get('diet'), jain: f.get('diet') === 'jain', contains: f.getAll('contains'), ingredients: splitList(f.get('ingredients')).map(x => kept[x] ?? { name: x }), ...numbers };
      if (d) for (const k of ['kind', 'goes', 'with', 'code', 'makes', 'alone', 'treat', 'fried']) if (d[k] !== undefined) dish[k] = d[k];
      if (roles.includes('staple') && !dish.kind) dish.kind = mentions(tag(dish), 'rice') ? 'rice' : 'roti';
      sheet.close(); const { extra } = readExtra(f); change(`${name} saved.`, () => { state.mine[id] = dish; setExtra(id, extra); });
      const got = byId.get(id).diet;
      if (got !== dish.diet) toast(`${name} saved as ${DIETS[got].toLowerCase()}, because of its ingredients.`);
      return;
    }
    err.scrollIntoView({ block: 'nearest' });
  } },
    h('div', {}, h('label', { for: 'e-name' }, 'Name'), h('input', { id: 'e-name', name: 'name', maxlength: 60, autocomplete: 'off', value: v.name })),
    h('div', {}, h('label', { for: 'e-hi' }, 'Hindi name (optional)'), h('input', { id: 'e-hi', name: 'hi', lang: 'hi', maxlength: 60, autocomplete: 'off', value: v.hi ?? '' })),
    h('div', {}, h('label', { for: 'e-ing' }, 'Ingredients, separated by commas'), h('textarea', { id: 'e-ing', name: 'ingredients', maxlength: 1500, placeholder: 'moong dal, onion, tomato, ghee' }, v.ingredients.map(i => i.name).join(', '))),
    group('Diet', checks('diet', { ...DIETS, jain: 'Jain' }, [v.jain ? 'jain' : v.diet], 'radio'), h('p', { class: 'small soft', style: 'margin-top:4px' }, 'Jain means veg with no onion, garlic, potato or other roots, mushroom or honey.')),
    h('div', {}, h('label', { for: 'e-region' }, 'Cuisine'), h('select', { id: 'e-region', name: 'region' }, Object.entries({ mine: 'Any cuisine (always planned)', ...cuisines(0) }).map(([k, l]) => { const o = h('option', { value: k }, l); o.selected = k === (CUISINES[d?.region] ? d.region : 'mine'); return o; }))),
    group('Used as', checks('roles', ROLES, v.types ?? v.roles)),
    tagFields(v.tags), ...recipeFields(state.extras[d?.id] ?? NO_EXTRA),
    group('Also contains (common ones are found from the ingredients)', checks('contains', Object.fromEntries(Object.entries(ALLERGENS).map(([k, a]) => [k, a[0]])), d?.contains ?? [])),
    h('div', { class: 'nums' }, number('n', 'One helping'), h('div', {}, h('label', { for: 'e-unit' }, 'Unit'), h('input', { id: 'e-unit', name: 'unit', maxlength: 20, value: v.unit }))),
    group('Nutrition per unit (optional)', h('div', { class: 'nums' }, number('kcal', 'Calories'), number('protein', 'Protein, g'), number('iron', 'Iron, mg'), number('fibre', 'Fibre, g'))),
    err, h('button', { class: 'btn main' }, 'Save dish'));
  openSheet(d ? `Edit ${d.name}` : 'Add a dish', form);
}

// ---- about, backup ----
const backupName = () => `weekly-thali-backup-${new Date().toLocaleDateString('sv')}.json`;
function saveBackup(err) {
  if (globalThis.ThaliApp) { // the Android app asks where to save, then answers here
    globalThis.thaliSaved = ok => { if (ok) { sheet.close(); toast('Backup saved.'); } else err.textContent = 'The backup could not be saved. Try another folder.'; };
    err.textContent = ''; globalThis.ThaliApp.saveBackup(backupName(), backup(state)); return;
  }
  const url = URL.createObjectURL(new Blob([backup(state)], { type: 'application/json' })), a = h('a', { href: url, download: backupName() });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function restoreBackup(input, err) {
  const file = input.files[0]; input.value = '';
  if (!file) return;
  const next = file.size < 5e6 ? fromBackup(await file.text().catch(() => '')) : null;
  if (!next) { err.textContent = 'This file is not a D-Weekly Thali backup, or it is damaged. Nothing was changed.'; return; }
  sheet.close(); change('Backup restored.', () => { state = next; });
}
function aboutSheet() {
  const err = h('p', { class: 'small bad', role: 'alert' }), pick = h('input', { type: 'file', id: 'backup-file', accept: '.json,application/json', hidden: true, onchange: () => restoreBackup(pick, err) });
  openSheet('About and backup', [
    h('p', {}, 'D-Weekly Thali plans a week of family meals, based on Indian food. It is free.'),
    h('div', {}, h('h3', {}, 'Backup'), h('p', { class: 'small soft' }, `${globalThis.ThaliApp ? 'Your weeks, rules and dishes are kept in this app. Removing the app deletes them.' : 'Your weeks, rules and dishes are kept only in this browser. Clearing its data deletes them, and Safari may do that after a week without a visit.'} Save a file to keep them safe or to move them to another device.`),
      h('div', { class: 'row', style: 'margin-top:8px' }, btn('Save a backup', () => saveBackup(err), 'main'), btn('Restore a backup', () => pick.click())), pick, h('p', { class: 'small soft', style: 'margin-top:8px' }, 'Restoring replaces what is here now.'), err),
    h('div', {}, h('h3', {}, 'Privacy'), h('p', {}, `What you enter stays on this device. There is no account, no advertising and no tracking. Recipe and video links open other websites, which have their own rules. A search link sends them the dish\'s name. ${globalThis.ThaliApp ? 'If Google backup is on in your phone\'s settings, it may include this app.' : 'If you opened this from a website, its host may keep the usual visit records, such as your internet address.'}`)),
    h('div', {}, h('h3', {}, 'Please note'), h('p', {}, 'Calories, helpings and allergy labels are estimates for typical recipes, not medical advice. Allergy labels can be wrong or incomplete. If someone has an allergy, check every ingredient, packet and recipe yourself.')),
    h('div', {}, h('h3', {}, 'Contact'), h('p', { style: 'overflow-wrap:anywhere' }, 'Found a mistake or have a question? Write to devinchdr@gmail.com.')),
    credits.length > 0 && h('div', {}, h('h3', {}, 'Food data'), credits.map(c => h('p', { class: 'small', style: 'overflow-wrap:anywhere' }, c)), h('p', { class: 'small' }, 'Recipe links go to the Wikibooks Cookbook, whose text is free to share under CC BY-SA 4.0. No text from there is copied: the cooking steps in this app were written for it.'), h('p', { class: 'small soft' }, 'The makers of this data have not checked or approved this app.')),
  ].filter(Boolean));
}

// ---- home screen ----
let installer = null; // Chrome's own install question, kept until the user asks for it
const canInstall = () => !globalThis.THALI_DATA && !matchMedia('(display-mode: standalone)').matches && !navigator.standalone;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; });
addEventListener('appinstalled', () => { installer = null; if (sheet.open) sheet.close(); toast('Added. Look for Weekly Thali on your home screen.'); });
function installSheet() {
  const way = (name, ...steps) => h('div', {}, h('h3', {}, name), h('ol', { style: 'margin:8px 0;padding-left:24px' }, steps.map(s => h('li', { style: 'padding:4px 0' }, s))));
  openSheet('Add to home screen', installer ? [
    h('p', {}, 'Opens like an app, and works without internet.'), btn('Install', async () => { const ask = installer; installer = null; sheet.close(); await ask.prompt(); }, 'main')]
    : [way('Android, in Chrome', 'Tap the three-dot menu.', 'Tap Add to home screen or Install app. The name differs between phones.'),
      way('iPhone, in Safari', 'Tap Share. It may be inside the three-dot button.', 'Scroll down and tap Add to Home Screen.'),
      way('Computer, in Chrome', 'Click the install icon at the right end of the address bar.'),
      h('p', { class: 'small soft' }, 'If you opened the link inside a chat app, open it in Chrome or Safari first. If the option is missing, the planner may already be installed.')]);
}

// ---- start ----
/** Drawing replaces every button, so put the keyboard back on the same one, or on the one now in its place. */
function keepFocus(draw) {
  const all = () => [...main.querySelectorAll('button, input, select')], name = b => b.id || b.getAttribute('aria-label') || b.textContent;
  const old = all(), at = old.indexOf(document.activeElement), was = at < 0 ? null : name(old[at]), nth = at < 0 ? 0 : old.slice(0, at).filter(b => name(b) === was).length;
  draw();
  if (at < 0 || sheet.open) return;
  const now = all(); (now.filter(b => name(b) === was)[nth] ?? now[Math.min(at, now.length - 1)])?.focus({ preventScroll: true });
}
function render() { shown = new Date(); keepFocus(draw); }
function draw() {
  state.weeks = prune(state.weeks);
  document.querySelectorAll('[data-tab]').forEach(b => b.dataset.tab === ui.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  main.classList.toggle('wide', ui.tab === 'week');
  main.replaceChildren(...(ui.tab === 'week' ? weekScreen() : foodsScreen()).filter(Boolean), h('p', { style: 'margin-top:16px' }, h('button', { type: 'button', class: 'link', onclick: aboutSheet }, 'About and backup'), canInstall() && h('button', { type: 'button', class: 'link', onclick: installSheet }, 'Add to home screen')));
}
document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { ui.tab = b.dataset.tab; render(); scrollTo(0, 0); }));
try {
  let data = globalThis.THALI_DATA; // the one-file copy carries its dishes inside the page
  if (!data) {
    const res = await fetch('data/dishes.json');
    if (!res.ok) throw new Error(res.status);
    data = await res.json();
  }
  builtIn = data.dishes.map(tag); credits = data.credits ?? [];
  refreshDishes(); render();
} catch {
  main.replaceChildren(h('p', { class: 'note' }, 'The dish list did not load. Check your connection and try again.'), h('button', { type: 'button', class: 'btn', onclick: () => location.reload() }, 'Try again'));
}
addEventListener('storage', catchUp); addEventListener('focus', catchUp); addEventListener('pageshow', catchUp);
document.addEventListener('visibilitychange', () => { if (!document.hidden) catchUp(); });
if ('serviceWorker' in navigator && !globalThis.THALI_DATA) navigator.serviceWorker.register('sw.js').catch(() => {});
