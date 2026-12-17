// The Incredi-Kids · version 1
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY, APP_NAME, TIME_ZONE, LOCK_MINUTES } from './config.js';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});
const $app = document.getElementById('app');
const $toast = document.getElementById('toast');

// ---------------------------------------------------------------- state
const S = {
  session: null, me: null, parents: [], kids: [], chores: [], specials: [],
  mode: localStorage.getItem('ik-mode'),      // 'parent' | 'family'
  route: 'loading',
  unlocked: null,                              // { id, name } while a parent is unlocked
  lastActive: Date.now(),
  email: '', authError: '',
  pin: { buf: '', stage: null, first: '', who: null, error: '' },
  pics: { buf: [], stage: null, first: null, kidId: null, error: '' },
  kidId: null, kv: null,                       // kid view data
  tab: null,                                   // parent's selected kid
  so: null,                                    // sign-off view data
  pv: null,                                    // points view data
  st: { special: { kind: 'no_school', who: 'both', start: '', end: '', note: '' } },
  busy: false,
};

// ---------------------------------------------------------------- helpers
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const addDays = (d, n) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const weekday = (d) => { const w = new Date(d + 'T12:00:00Z').getUTCDay(); return w === 0 ? 7 : w; };
const fmtDay = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
const fmtShort = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const fmtTime = (ts) => new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: TIME_ZONE });
const fmtStamp = (ts) => new Date(ts).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: TIME_ZONE });
const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
const greeting = () => { const h = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: TIME_ZONE }).format(new Date())); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

async function sha(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
const parentPinHash = (uid, pin) => sha(`incredi-kids|parent|${uid}|${pin}`);
const kidPicHash = (kidId, seq) => sha(`incredi-kids|kid|${kidId}|${seq.join('-')}`);

async function q(p) { const { data, error } = await p; if (error) throw error; return data; }

let toastTimer;
function toast(msg) { $toast.textContent = msg; $toast.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $toast.classList.remove('show'), 3200); }
function fail(e) { console.error(e); toast(e?.message ? `Something went wrong: ${e.message}` : 'Something went wrong. Try again.'); }

// ---------------------------------------------------------------- icons
const ICONS = {
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19',
  moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
  rocket: 'M12 3c3 2 5 6 4 11l-4 2-4-2C7 9 9 5 12 3zM8 14l-3 3 1 3 3-2M16 14l3 3-1 3-3-2M12 9.5v.5',
  ball: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  fish: 'M3 12c3-4 8-5 12-3l4-3v12l-4-3c-4 2-9 1-12-3zM8 11v.5',
  flower: 'M12 9.5a3 3 0 1 1 0-6 3 3 0 0 1 0 6zM12 20.5a3 3 0 1 1 0-6 3 3 0 0 1 0 6zM9.5 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20.5 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  tree: 'M12 3l6 8h-3l4 6H5l4-6H6zM12 17v4',
  soccer: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM12 8l3.4 2.5-1.3 4h-4.2l-1.3-4zM12 8V3.2M15.4 10.5l4.3-1.4M14.1 14.5l2.7 3.6M9.9 14.5l-2.7 3.6M8.6 10.5L4.3 9.1',
  trex: 'M2 15c3 0 5-1 7-3 1-1 2-3 4-3h1l1-3h5a2 2 0 0 1 2 2v2h-2.5l-.5 1h-2l-1 2c0 2-1 4-3 5v3h-2v-2h-2v2H7v-3c-2-.5-4-1.5-5-3zM18.5 7.5v.01M14 13.5l1.5 1',
  bed: 'M3 18V8M3 14h18v4M21 18v-4a3 3 0 0 0-3-3h-8v3M7 11.5a1.5 1.5 0 1 0 0-.01',
  dishes: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0zM16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
  table: 'M3 9h18M5 9v10M19 9v10M7 13h10',
  stretch: 'M12 5a1.5 1.5 0 1 0 0-.01M4 9l8 2 8-2M12 11v4l-4 5M12 15l4 5',
  book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21V5M8 7h7',
  drop: 'M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z',
  lunch: 'M4 14l8-8 8 8zM4 14h16v3H4zM5 17l1 3h12l1-3',
  lunchbox: 'M4 9h16v10H4zM9 9V6h6v3M4 13h16',
  pencil: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  grades: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  backpack: 'M6 9a6 6 0 0 1 12 0v11H6zM9 3h6M9 14h6v6H9z',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  shirt: 'M8 4l4 2 4-2 5 4-3 3-2-1v10H8V10l-2 1-3-3z',
  vitamins: 'M8 8h8v12a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1zM7 3h10v5H7zM10 14h4M12 12v4',
  box: 'M3 8l9-4 9 4v9l-9 4-9-4zM3 8l9 4 9-4M12 12v9',
  tooth: 'M7 4c2 0 3 1 5 1s3-1 5-1 3 2 3 5-2 4-2 7-1 4-2 4-1-4-2-4-1 4-2 4-2-1-2-4-2-4-2-7 1-5 3-5z',
  paw: 'M12 13c-3 0-5 3-5 5a2 2 0 0 0 2 2c1 0 2-.7 3-.7s2 .7 3 .7a2 2 0 0 0 2-2c0-2-2-5-5-5zM5 10.5a1.5 2 0 1 0 3 0 1.5 2 0 1 0-3 0zM16 10.5a1.5 2 0 1 0 3 0 1.5 2 0 1 0-3 0zM8 6.5a1.5 2 0 1 0 3 0 1.5 2 0 1 0-3 0zM13 6.5a1.5 2 0 1 0 3 0 1.5 2 0 1 0-3 0z',
  home: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  x: 'M6 6l12 12M18 6L6 18',
  skip: 'M5 12h11M12 7l5 5-5 5M19 6v12',
  lock: 'M5 11h14v10H5zM8 11V8a4 4 0 0 1 8 0v3',
  clock: 'M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9',
};
const svg = (name, size = 24, color = 'currentColor', width = 2) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[name] || ICONS.star}"/></svg>`;
const PIN_PICS = ['star', 'heart', 'sun', 'moon', 'rocket', 'ball', 'fish', 'flower', 'tree'];
const RAINBOW_TILES = [['#FEE2E2', '#B91C1C'], ['#FFEDD5', '#C2410C'], ['#FEF9C3', '#854D0E'], ['#DCFCE7', '#15803D'], ['#DBEAFE', '#1D4ED8'], ['#EDE9FE', '#6D28D9']];
const RAINBOW = ['#EF4444', '#F97316', '#EAB308', '#22C55E', '#3B82F6', '#8B5CF6'];

// ---------------------------------------------------------------- data
async function loadBase() {
  const [parents, kids, chores, specials] = await Promise.all([
    q(sb.from('parents').select('user_id,email,display_name,pin_hash')),
    q(sb.from('kids').select('*').order('sort')),
    q(sb.from('chores').select('*').eq('active', true).order('sort')),
    q(sb.from('special_days').select('*').order('start_date')),
  ]);
  Object.assign(S, { parents, kids, chores, specials });
  S.me = parents.find((p) => p.user_id === S.session.user.id) || null;
  if (!S.tab && kids.length) S.tab = kids[0].id;
}
const kidById = (id) => S.kids.find((k) => k.id === id);
const parentName = (id) => S.parents.find((p) => p.user_id === id)?.display_name || 'A parent';
const actorName = () => S.unlocked?.name || S.me?.display_name || 'Parent';

function trackStart(kidId) {
  const d = S.chores.filter((c) => c.kid_id === kidId).map((c) => c.starts_on).sort();
  return d[0] || today();
}
function specialsFor(kidId, day) {
  return S.specials.filter((s) => (!s.kid_id || s.kid_id === kidId) && s.start_date <= day && day <= s.end_date);
}
function dueChores(kidId, day) {
  const sp = specialsFor(kidId, day);
  const excused = sp.some((s) => s.kind === 'excused');
  const noSchool = sp.some((s) => s.kind === 'no_school');
  const wd = weekday(day);
  const list = S.chores.filter((c) => c.kid_id === kidId && c.starts_on <= day && (
    c.frequency === 'daily' ||
    (c.frequency === 'school' && wd <= 5 && !noSchool) ||
    (c.frequency === 'days' && (c.weekdays || []).includes(wd)) ||
    (c.frequency === 'once' && c.once_date === day)));
  return { list: excused ? [] : list, excused, noSchool, note: sp.map((s) => s.note).filter(Boolean)[0] || '' };
}

// The most recent earlier day that had chores, and whether it is confirmed.
async function previousDay(kidId) {
  const t = today(); const start = trackStart(kidId);
  for (let d = addDays(t, -1), i = 0; d >= start && i < 21; d = addDays(d, -1), i++) {
    if (dueChores(kidId, d).list.length) {
      const rows = await q(sb.from('days').select('*').eq('kid_id', kidId).eq('day', d));
      return { day: d, confirmed: rows[0]?.status === 'confirmed' };
    }
  }
  return null;
}
async function unconfirmedDays(kidId) {
  const t = today(); const start = trackStart(kidId);
  const from = addDays(t, -14) > start ? addDays(t, -14) : start;
  const to = addDays(t, -1);
  if (from > to) return [];
  const rows = await q(sb.from('days').select('day,status').eq('kid_id', kidId).gte('day', from).lte('day', to));
  const done = new Set(rows.filter((r) => r.status === 'confirmed').map((r) => r.day));
  const out = [];
  for (let d = to; d >= from; d = addDays(d, -1)) if (dueChores(kidId, d).list.length && !done.has(d)) out.push(d);
  return out;
}
async function balanceOf(kidId) {
  const rows = await q(sb.from('points').select('amount,kind,day').eq('kid_id', kidId));
  const month = today().slice(0, 7);
  const m = rows.filter((r) => r.day.slice(0, 7) === month);
  const sum = (a) => a.reduce((t, r) => t + r.amount, 0);
  return {
    balance: sum(rows),
    month: {
      earned: sum(m.filter((r) => r.amount > 0)),
      lost: sum(m.filter((r) => r.amount < 0)),
      net: sum(m),
    },
  };
}
async function log(kidId, action, details = {}) {
  await q(sb.from('activity_log').insert({ kid_id: kidId, actor: S.session.user.id, action, details: { ...details, by: actorName() } }));
}

// status of a chore on a day: approved | rejected | missed | skipped | checked (open day, not decided yet)
const PTS = { approved: 1, rejected: -2, missed: -2, skipped: 0 };
function statusOf(e) {
  if (e?.skipped_reason) return 'skipped';
  if (e?.decision) return e.decision;
  if (e?.checked_at) return 'checked';
  return 'missed';
}

// ---------------------------------------------------------------- routing
function go(route) {
  if (['picker', 'kidpin', 'kid'].includes(route)) $toast.classList.remove('show');
  S.route = route; render(); window.scrollTo(0, 0);
}
function needsParent(route) { return ['signoff', 'points', 'settings'].includes(route); }
function parentHome() { S.unlocked ? openSignoff() : go('unlock'); }

function touch() { S.lastActive = Date.now(); }
['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, touch, { passive: true }));
setInterval(() => {
  if (S.unlocked && Date.now() - S.lastActive > LOCK_MINUTES * 60000) {
    S.unlocked = null;
    if (needsParent(S.route)) {
      if (S.mode === 'family') { toast('Parent screens locked.'); go('picker'); }
      else { S.pin = { buf: '', stage: 'unlock', first: '', who: S.me?.user_id, error: '' }; go('unlock'); }
    }
  }
}, 20000);

// ---------------------------------------------------------------- render
function render() {
  const kid = S.kidId ? kidById(S.kidId) : null;
  const kidRoute = ['kid', 'kidpin'].includes(S.route) && kid;
  document.body.className = kidRoute ? (kid.theme === 'rainbow' ? 'theme-ezra' : 'theme-kyra') : 'theme-parent';
  const views = { loading, signin, notparent, mode, pinset, unlock, picker, kidpin, kid: kidView, signoff, points, settings };
  $app.innerHTML = (views[S.route] || loading)();
  document.querySelector('.nav')?.remove();
  const nav = navBar();
  if (nav) document.body.insertAdjacentHTML('beforeend', nav);
}

function brand() {
  return `<div class="brand"><div class="brand-icon"><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l9-7 9 7M5 10v10h14V10"/><path d="M9 15l2 2 4-4" stroke="#A3E635" stroke-width="2.4"/></svg></div>
  <div class="brand-name">${esc(APP_NAME)}</div><div class="stripe3" aria-hidden="true"><span></span><span></span><span></span></div></div>`;
}
function navBar() {
  if (needsParent(S.route) && S.unlocked) {
    const b = (r, l) => `<button class="${S.route === r ? 'on' : ''}" data-a="nav" data-r="${r}">${l}</button>`;
    const back = S.mode === 'family' ? `<button data-a="to-kids">Kids</button>` : '';
    return `<nav class="nav" aria-label="Parent menu"><div>${back}${b('signoff', 'Sign-off')}${b('points', 'Points')}${b('settings', 'Settings')}</div></nav>`;
  }
  if (S.route === 'kid') {
    return `<nav class="nav" aria-label="Kid menu"><div><button class="on" data-a="kid-refresh">Today</button><button data-a="to-kids">Switch kid</button><button data-a="parent-unlock">${svg('lock', 16)} Parent</button></div></nav>`;
  }
  return '';
}
const loading = () => `<p class="loading">Loading…</p>`;

// ---- sign in
function signin() {
  return `${brand()}<section class="card">
    <h1>Parent sign-in</h1>
    <p class="muted">You only do this once on each device. After that, you'll use your 4-digit PIN.</p>
      <label for="email">Email</label>
      <input id="email" type="email" autocomplete="username" value="${esc(S.email)}" placeholder="you@example.com">
      <label for="password">Password</label>
      <input id="password" type="password" autocomplete="current-password">
      <button class="btn-primary" data-a="sign-in" ${S.busy ? 'disabled' : ''}>Sign in</button>
    ${S.authError ? `<p class="error">${esc(S.authError)}</p>` : ''}
  </section>
  <p class="muted center">Only the two approved parent emails can sign in.</p>`;
}
function notparent() {
  return `${brand()}<section class="card warn"><h1>This email isn't on the family list</h1>
    <p>You're signed in as <b>${esc(S.session?.user?.email)}</b>, but it isn't one of the approved parent emails.</p>
    <button class="btn-outline" data-a="signout">Sign out</button></section>`;
}
function mode() {
  return `${brand()}<section class="card"><h1>What is this device?</h1>
    <p class="muted">You can change this later in Settings.</p>
    <button class="btn-primary" data-a="set-mode" data-m="parent">My phone (parent)</button>
    <button class="btn-lime" data-a="set-mode" data-m="family">The family iPad (kids check in here)</button></section>`;
}

// ---- PIN keypad
function keypad() {
  const dots = [0, 1, 2, 3].map((i) => `<span class="${i < S.pin.buf.length ? 'on' : ''}"></span>`).join('');
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k) =>
    k === '' ? '<button class="blank" tabindex="-1" aria-hidden="true"></button>'
      : `<button data-a="${k === '⌫' ? 'pin-back' : 'pin-key'}" data-k="${k}" aria-label="${k === '⌫' ? 'Delete' : k}">${k}</button>`).join('');
  return `<div class="dots" aria-label="${S.pin.buf.length} of 4 digits entered">${dots}</div>
    ${S.pin.error ? `<p class="error center">${esc(S.pin.error)}</p>` : ''}
    <div class="keypad ${S.pin.error ? 'shake' : ''}">${keys}</div>`;
}
function pinset() {
  const titles = { set1: 'Create your 4-digit parent PIN', set2: 'Enter the same PIN again', 'chg-cur': 'Enter your current PIN', 'chg-new': 'Choose a new 4-digit PIN', 'chg-conf': 'Enter the new PIN again' };
  const cancel = S.pin.stage.startsWith('chg') ? '<button class="btn-ghost" data-a="nav" data-r="settings">Cancel</button>' : '';
  return `${brand()}<section class="stack center"><h1>${titles[S.pin.stage]}</h1>
    <p class="muted">${S.pin.stage.startsWith('set') ? 'You will use it to open the parent screens.' : ''}</p>
    ${keypad()}${cancel}</section>`;
}
function unlock() {
  if (S.mode === 'family' && !S.pin.who) {
    const btns = S.parents.map((p) => `<button class="btn-outline" data-a="unlock-who" data-id="${p.user_id}">${esc(p.display_name)}</button>`).join('');
    return `${brand()}<section class="card"><h1>Who's unlocking?</h1><div class="grid2">${btns}</div>
      <button class="btn-ghost" data-a="to-kids">Back to kids</button></section>`;
  }
  const who = S.parents.find((p) => p.user_id === S.pin.who);
  if (!who?.pin_hash) {
    return `${brand()}<section class="card warn"><h1>${esc(who?.display_name || 'This parent')} hasn't set a PIN yet</h1>
      <p>Open the app on that parent's phone and create a PIN there first.</p><button class="btn-ghost" data-a="to-kids">Back</button></section>`;
  }
  return `${brand()}<section class="stack center"><h1>Welcome back, ${esc(who.display_name)}</h1>
    <p class="muted">Enter your parent PIN</p>${keypad()}
    ${S.mode === 'family' ? '<button class="btn-ghost" data-a="to-kids">Back to kids</button>' : '<button class="btn-ghost" data-a="signout">Forgot PIN? Sign out and sign in again</button>'}</section>`;
}

// ---- kid picker + picture PIN
function avatar(kid, big = false) {
  const color = kid.avatar === 'trex' ? '#2E1065' : '#1F2937';
  return `<span class="avatar ${kid.avatar} ${big ? 'big' : ''}">${svg(kid.avatar, big ? 56 : 40, color, 1.6)}</span>`;
}
function picker() {
  const kids = S.kids.map((k) => `<button data-a="pick-kid" data-id="${k.id}">${avatar(k, true)}<span>${esc(k.name)}</span></button>`).join('');
  return `${brand()}<h1 class="center">Who's checking in?</h1><div class="kidpick">${kids}</div>
    <button class="btn-ghost" data-a="parent-unlock">${svg('lock', 16)} Parent</button>`;
}
function picGrid() {
  return `<div class="pics ${S.pics.error ? 'shake' : ''}">${PIN_PICS.map((p, i) =>
    `<button class="t${i % 3}" data-a="pic" data-i="${i}" aria-label="${p}">${svg(p, 48, ['#3F6212', '#9D174D', '#5B21B6'][i % 3], 1.8)}</button>`).join('')}</div>`;
}
function picDots() { return `<div class="dots">${[0, 1, 2].map((i) => `<span class="${i < S.pics.buf.length ? 'on' : ''}"></span>`).join('')}</div>`; }
function kidpin() {
  const kid = kidById(S.kidId);
  if (!kid.picture_pin_hash) {
    return `<section class="card center">${avatar(kid, true)}<h1>Hi, ${esc(kid.name)}!</h1>
      <p>Your picture PIN isn't set up yet. Ask Mom or Dad to set it in Settings.</p>
      <button class="btn-ghost" data-a="to-kids">Back</button></section>`;
  }
  return `<section class="stack center"><div class="row" style="justify-content:center">${avatar(kid)}</div>
    <h1>Tap your 3 secret pictures, ${esc(kid.name)}</h1>${picDots()}
    ${S.pics.error ? `<p class="error">${esc(S.pics.error)}</p>` : ''}${picGrid()}
    <button class="btn-ghost" data-a="to-kids">Back</button></section>`;
}

// ---- kid today
function kidView() {
  const v = S.kv; const kid = kidById(S.kidId);
  if (!v) return loading();
  const isEzra = kid.theme === 'rainbow';
  const neg = v.balance < 0;
  const head = `<div class="kidhead"><div class="row">${avatar(kid)}<div><h1>${greeting()}, ${esc(kid.name)}!</h1>
    <p class="muted">${fmtDay(v.day)}${v.due.noSchool ? ' · No school' : (weekday(v.day) <= 5 ? ' · School day' : '')}</p></div></div>
    <div class="points-badge ${neg ? 'neg' : ''}"><b>${signed(v.balance).replace('+', '')}</b><small>${neg ? 'points' : 'points saved'}</small></div></div>
    ${isEzra ? '<div class="rainbow" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span><span></span></div>' : ''}`;

  const negCard = neg ? `<section class="card warn"><h2>Your balance is below zero</h2>
    <p>It happens. Each approved chore adds 1 point. <b>${Math.abs(v.balance)} approved chores</b> gets you back to zero.</p></section>` : '';

  if (v.blocked) {
    return `${head}<section class="card center" style="border-color:var(--purple-bd);padding:28px">
      <div class="row" style="justify-content:center">${svg('clock', 64, '#5B21B6', 1.6)}</div>
      <h2 style="font-size:28px">Almost time to start!</h2>
      <p style="font-size:19px;font-weight:700">Mom or Dad needs to check yesterday first. Your jobs will open as soon as they do.</p>
      <p class="muted">You don't need to do anything.</p>
      <button class="btn-outline" data-a="kid-refresh">Check again</button></section>${negCard}`;
  }
  if (v.due.excused) {
    return `${head}<section class="card ok center"><h2>No jobs today</h2><p>${esc(v.due.note || 'Today is an excused day.')}</p></section>${negCard}`;
  }
  const active = v.due.list.filter((c) => statusOf(v.entries[c.id]) !== 'skipped');
  const doneN = active.filter((c) => v.entries[c.id]?.checked_at).length;
  const skippedN = v.due.list.length - active.length;
  const locked = v.confirmed;
  const pct = active.length ? Math.round((doneN / active.length) * 100) : 0;
  const progress = `<section class="card"><div class="between"><h2>${doneN} of ${active.length} done${isEzra ? '!' : ' today'}</h2></div>
    ${isEzra ? `<div class="stars" aria-hidden="true">${active.map((c, i) => `<svg width="34" height="34" viewBox="0 0 24 24" fill="${i < doneN ? RAINBOW[i % 6] : 'none'}" stroke="#7C3AED" stroke-width="1.6" stroke-linejoin="round"><path d="${ICONS.star}"/></svg>`).join('')}</div>`
      : `<div class="progress"><div style="width:${pct}%"></div></div>`}
    <p class="muted">${locked ? `${esc(parentName(v.confirmedBy))} signed off today. Great work!` : 'Tap each job when it\'s done. A parent signs off tonight.'}${skippedN ? ` ${skippedN} job${skippedN > 1 ? 's are' : ' is'} skipped today.` : ''}</p></section>`;

  const groups = [['Every day', (c) => c.frequency === 'daily'], ['School day', (c) => c.frequency === 'school'], [isEzra ? 'Extra jobs' : 'Extras today', (c) => ['days', 'once'].includes(c.frequency)]];
  let tileI = 0;
  const sections = groups.map(([title, test]) => {
    const items = v.due.list.filter(test);
    if (!items.length) return '';
    const rows = items.map((c) => {
      const e = v.entries[c.id]; const st = statusOf(e);
      const pic = isEzra ? (() => { const t = RAINBOW_TILES[tileI++ % 6]; return `<span class="pic" style="background:${t[0]}">${svg(c.icon, 40, t[1], 1.8)}</span>`; })() : '';
      if (st === 'skipped') return `<div class="chore skipped">${pic || `<span class="box" style="border-color:#C9C2D6">${svg('skip', 16, '#5B4A86', 2.4)}</span>`}<span class="label">${esc(c.name)}<span class="sub">Skipped today · ${esc(e.skipped_reason)}</span></span></div>`;
      const done = !!e?.checked_at;
      return `<button class="chore ${done ? 'done' : ''} ${locked ? 'locked' : ''}" data-a="toggle" data-id="${c.id}" aria-pressed="${done}" ${locked ? 'disabled' : ''}>
        ${pic}<span class="box">${done ? svg('check', 18, '#1A2E05', 3.5) : ''}</span><span class="label">${esc(c.name)}</span></button>`;
    }).join('');
    return `<section class="stack"><h2>${title}</h2><div class="chores">${rows}</div></section>`;
  }).join('');
  return `${head}${progress}${negCard}${sections}`;
}

// ---- parent: sign-off
function kidTabs(action) {
  return `<div class="tabs" role="tablist">${S.kids.map((k) => `<button role="tab" aria-selected="${S.tab === k.id}" class="${S.tab === k.id ? 'on' : ''}" data-a="${action}" data-id="${k.id}">${esc(k.name)}</button>`).join('')}</div>`;
}
function signoff() {
  const v = S.so; if (!v) return loading();
  const kid = kidById(S.tab);
  const dayChips = v.pending.length ? `<section class="card warn"><h3>Days waiting for sign-off</h3>
    <p class="muted">${esc(kid.name)} can't start a new day until the most recent one is confirmed.</p>
    <div class="chips">${v.pending.map((d) => `<button class="chip ${d === v.day ? 'on' : ''}" data-a="so-day" data-d="${d}">${fmtShort(d)}</button>`).join('')}
    <button class="chip ${v.day === today() ? 'on' : ''}" data-a="so-day" data-d="${today()}">Today</button></div></section>` : '';
  const title = v.day === today() ? "Tonight's sign-off" : `Sign-off for ${fmtShort(v.day)}`;
  let body;
  if (v.due.excused) {
    body = `<section class="card ok"><h2>Excused day</h2><p>Nothing is scored. ${esc(v.due.note)}</p></section>`;
  } else if (!v.due.list.length) {
    body = `<section class="card"><p>No chores on this day.</p></section>`;
  } else {
    const editable = !v.confirmed || v.correcting;
    const rows = v.due.list.map((c) => {
      const st = v.draft[c.id];
      if (v.correcting) {
        const opts = [['approved', 'Approved (+1)'], ['rejected', 'Not approved (−2)'], ['missed', 'Not done (−2)'], ['skipped', 'Skipped (0)']]
          .map(([val, l]) => `<option value="${val}" ${st === val ? 'selected' : ''}>${l}</option>`).join('');
        return `<div class="prow ${st === 'skipped' ? 'skip' : (st === 'approved' ? '' : 'bad')}"><span class="name">${esc(c.name)}</span>
          <select data-a="fix" data-id="${c.id}" aria-label="${esc(c.name)} result" style="width:auto;min-width:150px">${opts}</select></div>`;
      }
      if (st === 'skipped') {
        return `<div class="prow skip"><span class="name">${esc(c.name)}<span class="sub">Skipped · ${esc(v.entries[c.id]?.skipped_reason || '')}</span></span>
          ${editable ? `<button class="btn-outline" style="min-height:44px;font-size:13px" data-a="unskip" data-id="${c.id}">Undo</button>` : ''}</div>`;
      }
      const skipBtn = editable ? `<button class="sq" data-a="skip-open" data-id="${c.id}" aria-label="Skip ${esc(c.name)} today">${svg('skip', 18, '#5B4A86', 2.4)}</button>` : '';
      let mid;
      if (st === 'missed') mid = `<span class="tag bad">Not done −2</span>${editable ? `<button class="sq" data-a="decide" data-id="${c.id}" data-v="approved" aria-label="Mark ${esc(c.name)} as done">${svg('check', 20, '#1A2E05', 3)}</button>` : ''}`;
      else if (!editable) mid = st === 'approved' ? `<span class="tag good">+1</span>` : `<span class="tag bad">Not approved −2</span>`;
      else mid = `<button class="sq ${st === 'approved' ? 'yes' : ''}" data-a="decide" data-id="${c.id}" data-v="approved" aria-label="Approve ${esc(c.name)}" aria-pressed="${st === 'approved'}">${svg('check', 20, '#1A2E05', 3)}</button>
        <button class="sq ${st === 'rejected' ? 'no' : ''}" data-a="decide" data-id="${c.id}" data-v="rejected" aria-label="Not done: ${esc(c.name)}" aria-pressed="${st === 'rejected'}">${svg('x', 18, st === 'rejected' ? '#fff' : '#9D174D', 3)}</button>`;
      const panel = v.skipOpen === c.id ? `<div class="card" style="border-color:var(--purple-bd)"><b>Skip "${esc(c.name)}" today?</b>
        <p class="muted">No points either way. Pick the reason ${esc(kid.name)} will see:</p>
        <div class="grid2">${['Practice canceled', 'Sick today', 'Not home', 'Other'].map((r) => `<button class="chip" data-a="skip" data-id="${c.id}" data-r="${r}">${r}</button>`).join('')}</div>
        <button class="btn-ghost" data-a="skip-close">Cancel</button></div>` : '';
      return `<div class="prow ${st === 'approved' ? '' : 'bad'}"><span class="name">${esc(c.name)}</span>${mid}${skipBtn}</div>${panel}`;
    }).join('');
    const t = tally(v.due.list, v.draft);
    const tallyHtml = `<section class="card tally"><h3>${v.confirmed && !v.correcting ? 'Points for this day' : 'Points if you sign off now'}</h3>
      <div><span>Approved (${t.approved})</span><span style="color:#3F6212">+${t.approved}</span></div>
      <div><span>Not approved (${t.rejected})</span><span style="color:#9D174D">−${t.rejected * 2}</span></div>
      <div><span>Not done (${t.missed})</span><span style="color:#9D174D">−${t.missed * 2}</span></div>
      ${t.skipped ? `<div><span>Skipped (${t.skipped})</span><span>0</span></div>` : ''}
      <div class="total"><span>Total</span><span>${signed(t.total)}</span></div></section>`;
    let actions;
    if (v.correcting) actions = `<button class="btn-pink" data-a="save-fix" ${S.busy ? 'disabled' : ''}>Save correction</button><button class="btn-ghost" data-a="cancel-fix">Cancel</button>`;
    else if (v.confirmed) actions = `<section class="card ok"><b>Signed off by ${esc(parentName(v.confirmedBy))} at ${fmtTime(v.confirmedAt)}</b><p class="muted">This day is locked. Made a mistake? Correct it; the change is logged.</p>
        <button class="btn-outline" data-a="start-fix">Correct this day</button></section>`;
    else actions = `<button class="btn-pink" data-a="sign-off" ${S.busy ? 'disabled' : ''}>Sign off ${v.day === today() ? 'for tonight' : fmtShort(v.day)} as ${esc(actorName())}</button>`;
    body = `<section class="stack">${rows}</section>${tallyHtml}${actions}`;
  }
  return `<h1>${title}</h1><p class="muted">${fmtDay(v.day)}</p>${kidTabs('so-tab')}${dayChips}${body}`;
}
function tally(list, draft) {
  const t = { approved: 0, rejected: 0, missed: 0, skipped: 0, total: 0 };
  list.forEach((c) => { const st = draft[c.id] === 'checked' ? 'approved' : draft[c.id]; t[st]++; t.total += PTS[st]; });
  return t;
}

// ---- parent: points + activity
const ACTIONS = {
  signed_off: (d) => `Signed off ${d.day ? fmtShort(d.day) : 'the day'} (${signed(d.total ?? 0)})`,
  corrected_day: (d) => `Corrected ${d.day ? fmtShort(d.day) : 'a day'} (${signed(d.delta ?? 0)})`,
  skipped_chore: (d) => `Skipped "${d.chore}" · ${d.reason}`,
  unskipped_chore: (d) => `Undid skip of "${d.chore}"`,
  set_picture_pin: () => 'Set a new picture PIN',
  changed_parent_pin: () => 'Changed their parent PIN',
  changed_password: () => 'Changed their sign-in password',
  added_special_day: (d) => `Added ${d.kind === 'excused' ? 'excused' : 'no-school'} day(s) ${fmtShort(d.start)}${d.end !== d.start ? ` to ${fmtShort(d.end)}` : ''}`,
  removed_special_day: (d) => `Removed special day(s) ${fmtShort(d.start)}`,
  set_tracking_start: (d) => `Points start counting on ${d.date ? fmtShort(d.date) : ''}`,
};
function points() {
  const v = S.pv; if (!v) return loading();
  const kid = kidById(S.tab);
  const logRows = v.log.length ? v.log.map((l) => `<div class="logrow"><span class="who">${esc(l.details?.by || parentName(l.actor))}</span>
    <div style="flex:1"><b style="font-size:14px">${esc((ACTIONS[l.action] || (() => l.action))(l.details || {}))}</b><div class="muted" style="font-size:12px">${fmtStamp(l.created_at)}</div></div></div>`).join('')
    : '<p class="muted">Nothing logged yet.</p>';
  return `<h1>Points</h1>${kidTabs('pts-tab')}
    <section class="card"><div class="between"><h2>${esc(kid.name)}'s balance</h2><span style="font:600 32px Fredoka,sans-serif;color:var(--purple-deep)">${signed(v.bal.balance)}</span></div>
    <div class="grid2"><div class="card ok" style="padding:12px"><b style="font-size:22px">+${v.bal.month.earned}</b><span class="muted">Earned this month</span></div>
    <div class="card warn" style="padding:12px"><b style="font-size:22px">${signed(v.bal.month.lost)}</b><span class="muted">Deductions this month</span></div></div>
    <div class="between"><b>Net this month</b><b>${signed(v.bal.month.net)}</b></div></section>
    <section class="card"><h2>Activity log</h2>${logRows}<p class="muted">Every sign-off, correction and change is recorded with the parent who made it.</p></section>`;
}

// ---- parent: settings
function settings() {
  const sp = S.st.special;
  const kidPins = S.kids.map((k) => `<div class="between">${avatar(k)}<b style="flex:1">${esc(k.name)}</b>
    <span class="muted">${k.picture_pin_hash ? 'PIN set' : 'No PIN yet'}</span><button class="btn-outline" style="min-height:44px" data-a="kidpin-set" data-id="${k.id}">${k.picture_pin_hash ? 'Reset' : 'Set'}</button></div>`).join('');
  const upcoming = S.specials.filter((s) => s.end_date >= today()).map((s) =>
    `<div class="between" style="border-bottom:2px solid #F3EEFF;padding:6px 0"><span><b>${fmtShort(s.start_date)}${s.end_date !== s.start_date ? ` – ${fmtShort(s.end_date)}` : ''}</b>
    <span class="muted"> · ${s.kind === 'excused' ? 'Excused' : 'No school'} · ${s.kid_id ? esc(kidById(s.kid_id)?.name) : 'Both kids'}${s.note ? ` · ${esc(s.note)}` : ''}</span></span>
    <button class="btn-ghost" data-a="special-del" data-id="${s.id}" aria-label="Remove">Remove</button></div>`).join('') || '<p class="muted">None coming up.</p>';
  const startVal = S.kids.length ? trackStart(S.kids[0].id) : today();
  return `<h1>Settings</h1>
    <section class="card"><h2>Kids' picture PINs</h2>${kidPins}</section>
    <section class="card"><h2>Special days</h2>${upcoming}
      <div class="grid2"><div class="stack"><label for="sp-kind">Type</label><select id="sp-kind" data-a="sp-field" data-f="kind">
        <option value="no_school" ${sp.kind === 'no_school' ? 'selected' : ''}>No school (school chores off)</option>
        <option value="excused" ${sp.kind === 'excused' ? 'selected' : ''}>Excused (nothing scored)</option></select></div>
      <div class="stack"><label for="sp-who">For</label><select id="sp-who" data-a="sp-field" data-f="who">
        <option value="both">Both kids</option>${S.kids.map((k) => `<option value="${k.id}" ${sp.who === k.id ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}</select></div>
      <div class="stack"><label for="sp-start">First day</label><input id="sp-start" type="date" value="${esc(sp.start)}" data-a="sp-field" data-f="start"></div>
      <div class="stack"><label for="sp-end">Last day</label><input id="sp-end" type="date" value="${esc(sp.end)}" data-a="sp-field" data-f="end"></div></div>
      <label for="sp-note">Note (optional)</label><input id="sp-note" value="${esc(sp.note)}" placeholder="Winter break" data-a="sp-field" data-f="note">
      <button class="btn-primary" data-a="special-add">Add special day(s)</button></section>
    <section class="card"><h2>When points start counting</h2>
      <p class="muted">Days before this date are never scored. Set it to your first real day.</p>
      <input id="start-date" type="date" value="${esc(startVal)}"><button class="btn-outline" data-a="set-start">Save start date</button></section>
    <section class="card"><h2>My parent PIN</h2><button class="btn-outline" data-a="pin-change">Change my PIN</button></section>
    <section class="card"><h2>My sign-in password</h2>
      <p class="muted">Only needed when signing in on a new device. At least 10 characters.</p>
      <input type="text" autocomplete="username" value="${esc(S.me?.email)}" hidden>
      <label for="pw1">New password</label><input id="pw1" type="password" autocomplete="new-password">
      <label for="pw2">New password again</label><input id="pw2" type="password" autocomplete="new-password">
      <button class="btn-outline" data-a="change-password">Change my password</button></section>
    <section class="card"><h2>This device</h2>
      <p class="muted">Signed in as ${esc(S.me?.email)} · ${S.mode === 'family' ? 'Family iPad' : 'Parent phone'}</p>
      <button class="btn-outline" data-a="set-mode" data-m="${S.mode === 'family' ? 'parent' : 'family'}">Switch to ${S.mode === 'family' ? 'parent phone' : 'family iPad'} mode</button>
      <button class="btn-ghost" data-a="signout">Sign out of this device</button></section>`;
}

// ---------------------------------------------------------------- loaders for views
async function openKid() {
  S.kv = null; go('kid');
  const kidId = S.kidId; const d = today();
  const [prev, ents, rows, bal] = await Promise.all([
    previousDay(kidId),
    q(sb.from('chore_entries').select('*').eq('kid_id', kidId).eq('day', d)),
    q(sb.from('days').select('*').eq('kid_id', kidId).eq('day', d)),
    balanceOf(kidId),
  ]);
  const entries = Object.fromEntries(ents.map((e) => [e.chore_id, e]));
  S.kv = { day: d, due: dueChores(kidId, d), entries, blocked: !!prev && !prev.confirmed,
    confirmed: rows[0]?.status === 'confirmed', confirmedBy: rows[0]?.confirmed_by, balance: bal.balance };
  render();
}
async function openSignoff(day, keepDraft) {
  S.so = null; go('signoff');
  const kidId = S.tab;
  const pending = await unconfirmedDays(kidId);
  const d = day || pending[0] || today();
  const [ents, rows] = await Promise.all([
    q(sb.from('chore_entries').select('*').eq('kid_id', kidId).eq('day', d)),
    q(sb.from('days').select('*').eq('kid_id', kidId).eq('day', d)),
  ]);
  const entries = Object.fromEntries(ents.map((e) => [e.chore_id, e]));
  const due = dueChores(kidId, d);
  const confirmed = rows[0]?.status === 'confirmed';
  const draft = {};
  due.list.forEach((c) => {
    const st = statusOf(entries[c.id]);
    const kept = keepDraft?.[c.id];
    draft[c.id] = st === 'skipped' ? 'skipped' : (kept && kept !== 'skipped' ? kept : (st === 'checked' ? 'approved' : st));
  });
  S.so = { day: d, due, entries, pending, draft, confirmed, confirmedBy: rows[0]?.confirmed_by, confirmedAt: rows[0]?.confirmed_at, correcting: false, skipOpen: null };
  render();
}
async function openPoints() {
  S.pv = null; go('points');
  const [bal, logRows] = await Promise.all([
    balanceOf(S.tab),
    q(sb.from('activity_log').select('*').or(`kid_id.eq.${S.tab},kid_id.is.null`).order('created_at', { ascending: false }).limit(40)),
  ]);
  S.pv = { bal, log: logRows }; render();
}

// ---------------------------------------------------------------- actions
async function signOffDay() {
  const v = S.so; const kidId = S.tab; const uid = S.session.user.id;
  S.busy = true; render();
  try {
    // 1. claim the day (the lock): only one parent can confirm it
    const existing = await q(sb.from('days').select('*').eq('kid_id', kidId).eq('day', v.day));
    if (existing[0]?.status === 'confirmed') { toast(`Already signed off by ${parentName(existing[0].confirmed_by)}.`); return openSignoff(v.day); }
    const now = new Date().toISOString();
    if (existing[0]) {
      const upd = await q(sb.from('days').update({ status: 'confirmed', confirmed_by: uid, confirmed_at: now }).eq('kid_id', kidId).eq('day', v.day).eq('status', 'open').select());
      if (!upd.length) { toast('Someone just signed this day off.'); return openSignoff(v.day); }
    } else {
      const { error } = await sb.from('days').insert({ kid_id: kidId, day: v.day, status: 'confirmed', confirmed_by: uid, confirmed_at: now });
      if (error) { toast('Someone just signed this day off.'); return openSignoff(v.day); }
    }
    // 2. save each decision
    const ups = v.due.list.filter((c) => ['approved', 'rejected'].includes(v.draft[c.id]))
      .map((c) => ({ chore_id: c.id, day: v.day, kid_id: kidId, decision: v.draft[c.id] }));
    if (ups.length) await q(sb.from('chore_entries').upsert(ups, { onConflict: 'chore_id,day' }));
    // 3. add points to the ledger
    const t = tally(v.due.list, v.draft);
    const rowsToAdd = [];
    if (t.approved) rowsToAdd.push({ kid_id: kidId, day: v.day, amount: t.approved, kind: 'chore_approved', note: `${t.approved} approved`, created_by: uid });
    if (t.rejected) rowsToAdd.push({ kid_id: kidId, day: v.day, amount: -2 * t.rejected, kind: 'chore_rejected', note: `${t.rejected} not approved`, created_by: uid });
    if (t.missed) rowsToAdd.push({ kid_id: kidId, day: v.day, amount: -2 * t.missed, kind: 'chore_missed', note: `${t.missed} not done`, created_by: uid });
    if (rowsToAdd.length) await q(sb.from('points').insert(rowsToAdd));
    // 4. log it
    await log(kidId, 'signed_off', { day: v.day, total: t.total, approved: t.approved, rejected: t.rejected, missed: t.missed, skipped: t.skipped });
    toast(`${kidById(kidId).name}'s day is signed off (${signed(t.total)}).`);
    S.busy = false;
    await openSignoff();
  } catch (e) { fail(e); } finally { S.busy = false; render(); }
}
async function saveCorrection() {
  const v = S.so; const kidId = S.tab; const uid = S.session.user.id;
  S.busy = true; render();
  try {
    const before = {}; const after = {};
    v.due.list.forEach((c) => { const st = statusOf(v.entries[c.id]); before[c.name] = st === 'checked' ? 'approved' : st; after[c.name] = v.draft[c.id]; });
    const ledger = await q(sb.from('points').select('amount,kind').eq('kid_id', kidId).eq('day', v.day));
    const oldTotal = ledger.filter((r) => r.kind.startsWith('chore_') || r.kind === 'correction').reduce((t, r) => t + r.amount, 0);
    const newTotal = tally(v.due.list, v.draft).total;
    const delta = newTotal - oldTotal;
    const ups = v.due.list.map((c) => {
      const st = v.draft[c.id]; const e = v.entries[c.id] || {};
      return { chore_id: c.id, day: v.day, kid_id: kidId,
        decision: ['approved', 'rejected'].includes(st) ? st : null,
        checked_at: st === 'missed' ? null : (e.checked_at || (st === 'skipped' ? null : new Date().toISOString())),
        skipped_reason: st === 'skipped' ? (e.skipped_reason || 'Changed by a parent') : null,
        skipped_by: st === 'skipped' ? (e.skipped_by || uid) : null };
    });
    await q(sb.from('chore_entries').upsert(ups, { onConflict: 'chore_id,day' }));
    if (delta) await q(sb.from('points').insert({ kid_id: kidId, day: v.day, amount: delta, kind: 'correction', note: 'Corrected sign-off', created_by: uid }));
    const changed = Object.keys(after).filter((k) => after[k] !== before[k]);
    await log(kidId, 'corrected_day', { day: v.day, delta, before: Object.fromEntries(changed.map((k) => [k, before[k]])), after: Object.fromEntries(changed.map((k) => [k, after[k]])) });
    toast(delta ? `Correction saved (${signed(delta)}).` : 'Correction saved. Points unchanged.');
    S.busy = false;
    await openSignoff(v.day);
  } catch (e) { fail(e); } finally { S.busy = false; render(); }
}
async function setSkip(choreId, reason) {
  const v = S.so; const kidId = S.tab; const chore = S.chores.find((c) => c.id === choreId);
  await q(sb.from('chore_entries').upsert({ chore_id: choreId, day: v.day, kid_id: kidId, skipped_reason: reason, skipped_by: reason ? S.session.user.id : null }, { onConflict: 'chore_id,day' }));
  await log(kidId, reason ? 'skipped_chore' : 'unskipped_chore', { day: v.day, chore: chore.name, reason });
  const keep = { ...v.draft }; if (!reason) delete keep[choreId];
  await openSignoff(v.day, keep);
}
async function handlePin() {
  const p = S.pin; const pin = p.buf;
  if (p.stage === 'set1') { S.pin = { ...p, first: pin, buf: '', stage: 'set2', error: '' }; return render(); }
  if (p.stage === 'set2' || p.stage === 'chg-conf') {
    if (pin !== p.first) { S.pin = { ...p, buf: '', stage: p.stage === 'set2' ? 'set1' : 'chg-new', first: '', error: "Those didn't match. Try again." }; return render(); }
    const hash = await parentPinHash(S.me.user_id, pin);
    await q(sb.from('parents').update({ pin_hash: hash }).eq('user_id', S.me.user_id));
    S.me.pin_hash = hash; S.parents.find((x) => x.user_id === S.me.user_id).pin_hash = hash;
    if (p.stage === 'chg-conf') { await log(null, 'changed_parent_pin', {}); toast('PIN updated.'); }
    S.pin = { buf: '', stage: null, first: '', who: null, error: '' };
    if (S.mode === 'family' && p.stage === 'set2') { S.unlocked = null; return go('picker'); }
    S.unlocked = { id: S.me.user_id, name: S.me.display_name }; touch();
    return S.mode === 'family' && p.stage === 'set2' ? go('picker') : (p.stage === 'chg-conf' ? go('settings') : openSignoff());
  }
  if (p.stage === 'chg-cur') {
    const ok = (await parentPinHash(S.me.user_id, pin)) === S.me.pin_hash;
    S.pin = ok ? { ...p, buf: '', stage: 'chg-new', error: '' } : { ...p, buf: '', error: 'That PIN is not right.' };
    return render();
  }
  if (p.stage === 'chg-new') { S.pin = { ...p, first: pin, buf: '', stage: 'chg-conf', error: '' }; return render(); }
  if (p.stage === 'unlock') {
    const who = S.parents.find((x) => x.user_id === p.who);
    const ok = (await parentPinHash(who.user_id, pin)) === who.pin_hash;
    if (!ok) { S.pin = { ...p, buf: '', error: 'That PIN is not right.' }; return render(); }
    S.unlocked = { id: who.user_id, name: who.display_name }; touch();
    S.pin = { buf: '', stage: null, first: '', who: null, error: '' };
    return openSignoff();
  }
}
async function handlePics() {
  const p = S.pics;
  if (p.stage === 'enter') {
    const kid = kidById(p.kidId);
    if ((await kidPicHash(kid.id, p.buf)) === kid.picture_pin_hash) { S.pics = { buf: [], stage: null }; return openKid(); }
    S.pics = { ...p, buf: [], error: 'Not quite. Try again!' }; return render();
  }
  if (p.stage === 'set1') { S.pics = { ...p, first: p.buf, buf: [], stage: 'set2', error: '' }; return renderPicSetup(); }
  if (p.stage === 'set2') {
    if (p.buf.join() !== p.first.join()) { S.pics = { ...p, buf: [], stage: 'set1', first: null, error: "Those didn't match. Start again." }; return renderPicSetup(); }
    const hash = await kidPicHash(p.kidId, p.buf);
    await q(sb.from('kids').update({ picture_pin_hash: hash }).eq('id', p.kidId));
    kidById(p.kidId).picture_pin_hash = hash;
    await log(p.kidId, 'set_picture_pin', {});
    toast(`${kidById(p.kidId).name}'s picture PIN is saved.`);
    S.pics = { buf: [], stage: null }; return go('settings');
  }
}
function renderPicSetup() {
  const kid = kidById(S.pics.kidId);
  $app.innerHTML = `<h1>${S.pics.stage === 'set1' ? `Choose 3 pictures for ${esc(kid.name)}` : 'Tap the same 3 pictures again'}</h1>
    <p class="muted">Tap them in order. ${esc(kid.name)} will use them to open their screen.</p>${picDots()}
    ${S.pics.error ? `<p class="error center">${esc(S.pics.error)}</p>` : ''}${picGrid()}
    <button class="btn-ghost" data-a="nav" data-r="settings">Cancel</button>`;
}

const handlers = {
  async 'sign-in'() {
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    if (!email || !password) { S.authError = 'Enter your email and password.'; return render(); }
    S.email = email; S.busy = true; S.authError = ''; render();
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    S.busy = false;
    if (error) { S.authError = /rate|too many/i.test(error.message) ? 'Too many tries. Wait a few minutes and try again.' : "That email and password don't match."; return render(); }
    S.session = data.session; await start();
  },
  async 'change-password'() {
    const a = document.getElementById('pw1').value; const b = document.getElementById('pw2').value;
    if (a.length < 10) return toast('Use at least 10 characters.');
    if (a !== b) return toast("The two passwords don't match.");
    const { error } = await sb.auth.updateUser({ password: a });
    if (error) return toast(`Couldn't change it: ${error.message}`);
    await log(null, 'changed_password', {});
    document.getElementById('pw1').value = ''; document.getElementById('pw2').value = '';
    toast('Sign-in password changed.');
  },
  async signout() { await sb.auth.signOut(); localStorage.removeItem('ik-mode'); Object.assign(S, { session: null, me: null, unlocked: null, mode: null }); go('signin'); },
  'set-mode'(el) { S.mode = el.dataset.m; localStorage.setItem('ik-mode', S.mode); start(); },
  async 'pin-key'(el) {
    if (S.pin.buf.length >= 4) return;
    S.pin.buf += el.dataset.k; S.pin.error = ''; render();
    if (S.pin.buf.length === 4) { try { await handlePin(); } catch (e) { fail(e); } }
  },
  'pin-back'() { S.pin.buf = S.pin.buf.slice(0, -1); render(); },
  'unlock-who'(el) { S.pin = { buf: '', stage: 'unlock', first: '', who: el.dataset.id, error: '' }; render(); },
  'parent-unlock'() {
    if (S.unlocked) return openSignoff();
    S.pin = { buf: '', stage: 'unlock', first: '', who: S.mode === 'family' ? null : S.me.user_id, error: '' }; go('unlock');
  },
  'to-kids'() {
    S.kidId = null;
    if (S.mode === 'family') { S.unlocked = null; S.pin = { buf: '', stage: null, who: null, error: '' }; return go('picker'); }
    S.pin = { buf: '', stage: 'unlock', first: '', who: S.me.user_id, error: '' }; go('unlock');
  },
  'pick-kid'(el) { S.kidId = el.dataset.id; S.pics = { buf: [], stage: 'enter', kidId: el.dataset.id, error: '' }; go('kidpin'); },
  async pic(el) {
    if (S.pics.buf.length >= 3) return;
    S.pics.buf.push(Number(el.dataset.i)); S.pics.error = '';
    S.pics.stage === 'enter' ? render() : renderPicSetup();
    if (S.pics.buf.length === 3) { try { await handlePics(); } catch (e) { fail(e); } }
  },
  async toggle(el) {
    const v = S.kv; if (!v || v.confirmed || v.blocked) return;
    const id = el.dataset.id; const e = v.entries[id]; const checked = !e?.checked_at;
    const row = { chore_id: id, day: v.day, kid_id: S.kidId, checked_at: checked ? new Date().toISOString() : null };
    v.entries[id] = { ...(e || {}), ...row }; render();
    try {
      const existing = await q(sb.from('days').select('status').eq('kid_id', S.kidId).eq('day', v.day));
      if (existing[0]?.status === 'confirmed') { toast('Today was already signed off.'); return openKid(); }
      await q(sb.from('chore_entries').upsert(row, { onConflict: 'chore_id,day' }));
    } catch (err) { fail(err); openKid(); }
  },
  'kid-refresh'() { openKid(); },
  nav(el) { const r = el.dataset.r; if (r === 'signoff') return openSignoff(); if (r === 'points') return openPoints(); S.pics = { buf: [], stage: null }; go(r); },
  'so-tab'(el) { S.tab = el.dataset.id; openSignoff(); },
  'pts-tab'(el) { S.tab = el.dataset.id; openPoints(); },
  'so-day'(el) { openSignoff(el.dataset.d); },
  decide(el) { S.so.draft[el.dataset.id] = el.dataset.v; render(); },
  'skip-open'(el) { S.so.skipOpen = el.dataset.id; render(); },
  'skip-close'() { S.so.skipOpen = null; render(); },
  async skip(el) { try { await setSkip(el.dataset.id, el.dataset.r); } catch (e) { fail(e); } },
  async unskip(el) { try { await setSkip(el.dataset.id, null); } catch (e) { fail(e); } },
  'sign-off'() { signOffDay(); },
  'start-fix'() { S.so.correcting = true; render(); },
  'cancel-fix'() { openSignoff(S.so.day); },
  'save-fix'() { saveCorrection(); },
  'kidpin-set'(el) { S.pics = { buf: [], stage: 'set1', kidId: el.dataset.id, first: null, error: '' }; renderPicSetup(); },
  'pin-change'() { S.pin = { buf: '', stage: 'chg-cur', first: '', who: S.me.user_id, error: '' }; go('pinset'); },
  async 'special-add'() {
    const sp = S.st.special;
    if (!sp.start) return toast('Pick the first day.');
    const end = sp.end || sp.start;
    if (end < sp.start) return toast('The last day is before the first day.');
    try {
      const row = await q(sb.from('special_days').insert({ kid_id: sp.who === 'both' ? null : sp.who, kind: sp.kind, start_date: sp.start, end_date: end, note: sp.note || null, created_by: S.session.user.id }).select());
      S.specials.push(row[0]); S.specials.sort((a, b) => a.start_date.localeCompare(b.start_date));
      await log(sp.who === 'both' ? null : sp.who, 'added_special_day', { kind: sp.kind, start: sp.start, end, note: sp.note });
      S.st.special = { kind: 'no_school', who: 'both', start: '', end: '', note: '' };
      toast('Special day added.'); render();
    } catch (e) { fail(e); }
  },
  async 'special-del'(el) {
    const s = S.specials.find((x) => x.id === el.dataset.id);
    if (!confirmInline(el, 'Tap again to remove')) return;
    try {
      await q(sb.from('special_days').delete().eq('id', s.id));
      S.specials = S.specials.filter((x) => x.id !== s.id);
      await log(s.kid_id, 'removed_special_day', { start: s.start_date, end: s.end_date }); render();
    } catch (e) { fail(e); }
  },
  async 'set-start'() {
    const d = document.getElementById('start-date').value;
    if (!d) return;
    try {
      await q(sb.from('chores').update({ starts_on: d }).eq('active', true));
      S.chores.forEach((c) => { c.starts_on = d; });
      await log(null, 'set_tracking_start', { date: d });
      toast(`Points start counting on ${fmtShort(d)}.`); render();
    } catch (e) { fail(e); }
  },
};
function confirmInline(el, msg) {
  if (el.dataset.armed) return true;
  el.dataset.armed = '1'; el.textContent = msg; setTimeout(() => { delete el.dataset.armed; el.textContent = 'Remove'; }, 3000);
  return false;
}

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-a]'); if (!el || el.tagName === 'SELECT' || el.tagName === 'INPUT') return;
  const h = handlers[el.dataset.a]; if (!h) return;
  ev.preventDefault();
  Promise.resolve(h(el)).catch(fail);
});
document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.dataset.a === 'fix') { S.so.draft[el.dataset.id] = el.value; render(); }
  if (el.dataset.a === 'sp-field') { S.st.special[el.dataset.f] = el.value; }
});
document.addEventListener('input', (ev) => { const el = ev.target; if (el.dataset.a === 'sp-field') S.st.special[el.dataset.f] = el.value; });
document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Enter') return;
  if (ev.target.id === 'email' || ev.target.id === 'password') handlers['sign-in']();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.route === 'kid') openKid(); });

// ---------------------------------------------------------------- start
async function start() {
  try {
    if (!S.session) { const { data } = await sb.auth.getSession(); S.session = data.session; }
    if (!S.session) return go('signin');
    await loadBase();
    if (!S.me) return go('notparent');
    if (!S.mode) return go('mode');
    if (!S.me.pin_hash) { S.pin = { buf: '', stage: 'set1', first: '', who: S.me.user_id, error: '' }; return go('pinset'); }
    if (S.mode === 'family') return go('picker');
    S.pin = { buf: '', stage: 'unlock', first: '', who: S.me.user_id, error: '' }; return go('unlock');
  } catch (e) { fail(e); $app.innerHTML = `${brand()}<section class="card warn"><h1>Can't connect right now</h1><p>Check the internet connection, then try again.</p><button class="btn-primary" onclick="location.reload()">Try again</button></section>`; }
}
sb.auth.onAuthStateChange((event, session) => { S.session = session; if (event === 'SIGNED_OUT') { S.me = null; } });
start();
