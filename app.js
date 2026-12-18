// The Incredi-Kids · releases 1 + 2
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY, APP_NAME, TIME_ZONE, LOCK_MINUTES } from './config.js';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});
const $app = document.getElementById('app');
const $toast = document.getElementById('toast');

// ---------------------------------------------------------------- state
const emptyPin = () => ({ buf: '', stage: null, first: '', who: null, error: '' });
const S = {
  session: null, me: null, parents: [], kids: [], chores: [], specials: [],
  rewards: [], requests: [], cons: [], devices: [],
  mode: localStorage.getItem('ik-mode'),            // 'parent' | 'family'
  deviceId: localStorage.getItem('ik-device'),
  lockMin: Number(localStorage.getItem('ik-lock')) || LOCK_MINUTES,
  route: 'loading',
  unlocked: null,                                    // { id, name } while a parent is unlocked
  lastActive: Date.now(),
  email: '', authError: '', freshSignIn: false, signedOutBy: '',
  pin: emptyPin(),
  pics: { buf: [], kidId: null, error: '' },        // kid entering their picture PIN
  kidId: null, kv: null, kr: { confirm: null },     // kid today / kid rewards
  tab: null,                                         // parent's selected kid
  so: null,                                          // sign-off view data
  tools: { bonus: 2, what: 'No TV', custom: '', dur: 2, special: { kind: 'no_school', who: 'kid', start: '', end: '', note: '' } },
  ce: null,                                          // chore editor
  re: null,                                          // reward editor (id) ; add form state below
  ra: { name: '', cost: '', frequency: 'anytime' },
  fam: { pinStage: null, pinBuf: '', pinFirst: '', pinErr: '', pinDone: false, picKid: null, picBuf: [] },
  dash: null,
  rem: [], appset: {}, push: 'checking',
  busy: false,
};
if (!S.deviceId) { S.deviceId = crypto.randomUUID(); localStorage.setItem('ik-device', S.deviceId); }

// ---------------------------------------------------------------- helpers
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const dayOf = (ts) => new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ts));
const addDays = (d, n) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const weekday = (d) => { const w = new Date(d + 'T12:00:00Z').getUTCDay(); return w === 0 ? 7 : w; };
const fmtDay = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
const fmtShort = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const fmtTime = (ts) => new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: TIME_ZONE });
const fmtStamp = (ts) => new Date(ts).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: TIME_ZONE }) + ' · ' + fmtTime(ts);
const fmtEnds = (ts) => new Date(ts).toLocaleString('en-US', { weekday: 'long', timeZone: TIME_ZONE }) + ' at ' + fmtTime(ts);
const fmtEndsShort = (ts) => new Date(ts).toLocaleString('en-US', { weekday: 'short', timeZone: TIME_ZONE }) + ' ' + fmtTime(ts).replace(':00', '');
const kidDay = (d) => {
  const diff = Math.round((new Date(today() + 'T12:00:00Z') - new Date(d + 'T12:00:00Z')) / 86400000);
  const name = new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  if (diff === 0) return 'Today'; if (diff === 1) return 'Yesterday'; if (diff < 7) return name; if (diff < 14) return `Last ${name}`;
  return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
};
const monthName = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });
const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
const greeting = () => { const h = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: TIME_ZONE }).format(new Date())); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
const isEzraTheme = (kid) => kid?.theme === 'rainbow';
const pron = (kid) => (isEzraTheme(kid) ? { he: 'he', his: 'his', He: 'He', His: 'His' } : { he: 'she', his: 'her', He: 'She', His: 'Her' });
const timeLeft = (ts) => {
  const ms = Math.max(0, new Date(ts) - Date.now()); const m = Math.floor(ms / 60000);
  return { d: Math.floor(m / 1440), h: Math.floor((m % 1440) / 60), m: m % 60 };
};
const leftText = (ts) => { const t = timeLeft(ts); return t.d ? `${t.d} day${t.d > 1 ? 's' : ''} ${t.h} hr${t.h === 1 ? '' : 's'} left` : t.h ? `${t.h} hr${t.h === 1 ? '' : 's'} ${t.m} min left` : `${t.m} min left`; };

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
  movie: 'M3 6h18v13H3zM3 10h18M7 6l2 4M12 6l2 4M17 6l2 4',
  dinner: 'M7 3v8M5 3v4a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 0-3 2-3 5s1 4 3 4M17 3v18',
  ice: 'M8 10a4 4 0 1 1 8 0M8 10h8l-4 11z',
  gift: 'M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-2-4-6-3-5 0M12 7c2-4 6-3 5 0',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  x: 'M6 6l12 12M18 6L6 18',
  skip: 'M5 12h11M12 7l5 5-5 5M19 6v12',
  lock: 'M5 11h14v10H5zM8 11V8a4 4 0 0 1 8 0v3',
  clock: 'M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9',
  pause: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM10 9v6M14 9v6',
  phone: 'M7 3h10v18H7zM11 18h2',
  tablet: 'M5 3h14v18H5zM11 18h2',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21a2 2 0 0 0 4 0',
  minus: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM8 12h8',
  xcircle: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM9 9l6 6M15 9l-6 6',
  oops: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM8 16c1.2-1.3 2.5-2 4-2s2.8.7 4 2M9 9.5h.01M15 9.5h.01',
};
const svg = (name, size = 24, color = 'currentColor', width = 2) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[name] || ICONS.star}"/></svg>`;
const PIN_PICS = ['star', 'heart', 'sun', 'moon', 'rocket', 'ball', 'fish', 'flower', 'tree'];
const RAINBOW_TILES = [['#FEE2E2', '#B91C1C'], ['#FFEDD5', '#C2410C'], ['#FEF9C3', '#854D0E'], ['#DCFCE7', '#15803D'], ['#DBEAFE', '#1D4ED8'], ['#EDE9FE', '#6D28D9']];
const RAINBOW = ['#EF4444', '#F97316', '#EAB308', '#22C55E', '#3B82F6', '#8B5CF6'];
const CHORE_PICS = ['bed', 'dishes', 'table', 'soccer', 'stretch', 'book', 'drop', 'lunch', 'lunchbox', 'pencil', 'grades', 'backpack', 'trash', 'shirt', 'vitamins', 'box', 'tooth', 'paw', 'home', 'star', 'heart', 'sun', 'moon', 'rocket', 'ball', 'fish', 'flower', 'tree'];
const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAY_FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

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
  if (S.me) await loadExtras();
}
async function loadExtras() {
  const since = new Date(Date.now() - 62 * 86400000).toISOString();
  const [rewards, requests, cons, devices] = await Promise.all([
    q(sb.from('rewards').select('*').eq('active', true).order('sort')),
    q(sb.from('reward_requests').select('*').or(`status.eq.pending,requested_at.gte.${since}`).order('requested_at', { ascending: false })),
    q(sb.from('consequences').select('*').gte('ends_at', since).order('ends_at')),
    q(sb.from('devices').select('*').order('last_active', { ascending: false })),
  ]);
  Object.assign(S, { rewards, requests, cons, devices });
  const safe = (p) => q(p).catch(() => null);
  const [rem, appset] = await Promise.all([
    safe(sb.from('reminder_settings').select('*')),
    safe(sb.from('app_settings').select('*')),
  ]);
  S.remReady = Array.isArray(rem) && rem.length > 0;
  S.rem = rem || [];
  S.appset = Object.fromEntries((appset || []).map((r) => [r.key, r]));
}
// ---- reminders helpers
const nowMins = () => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date()).map((x) => [x.type, x.value])); return (Number(p.hour) % 24) * 60 + Number(p.minute); };
const toMins = (t) => { if (!t) return null; const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const remRow = (kind, kidId) => S.rem.find((r) => r.kind === kind && (kidId ? r.kid_id === kidId : !r.kid_id));
const remActive = (kind, kidId) => { const r = remRow(kind, kidId); const t = toMins(r?.at_time); return !!r?.enabled && t !== null && nowMins() >= t; };
const fmtClock = (t) => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s) => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
const kidById = (id) => S.kids.find((k) => k.id === id);
const parentName = (id) => S.parents.find((p) => p.user_id === id)?.display_name || 'A parent';
const actorName = () => S.unlocked?.name || S.me?.display_name || 'Parent';

function trackStart(kidId) {
  const d = S.chores.filter((c) => !kidId || c.kid_id === kidId).map((c) => c.starts_on).sort();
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
  const list = S.chores.filter((c) => c.kid_id === kidId && c.starts_on <= day && (!c.ends_on || day <= c.ends_on) && (
    c.frequency === 'daily' ||
    (c.frequency === 'school' && wd <= 5 && !noSchool) ||
    (c.frequency === 'days' && (c.weekdays || []).includes(wd)) ||
    (c.frequency === 'once' && c.once_date === day))).sort((a, b) => a.sort - b.sort);
  return { list: excused ? [] : list, excused, noSchool, note: sp.map((s) => s.note).filter(Boolean)[0] || '' };
}
function groupChores(list, day) {
  const extraTitle = `${DAY_FULL[weekday(day) - 1]} extras`;
  return [['Every day', (c) => c.frequency === 'daily'], ['School day', (c) => c.frequency === 'school'], [extraTitle, (c) => ['days', 'once'].includes(c.frequency)]]
    .map(([title, test]) => ({ title, items: list.filter(test) })).filter((g) => g.items.length);
}

async function previousDay(kidId) {
  const t = today(); const start = trackStart(kidId);
  for (let d = addDays(t, -1), i = 0; d >= start && i < 21; d = addDays(d, -1), i++) {
    if (dueChores(kidId, d).list.length) {
      const rows = await q(sb.from('days').select('*').eq('kid_id', kidId).eq('day', d));
      return { day: d, confirmed: rows[0]?.status === 'confirmed', row: rows[0] };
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
async function ledger(kidId) {
  return q(sb.from('points').select('amount,kind,day,note,created_at').eq('kid_id', kidId).order('created_at'));
}
const sum = (a) => a.reduce((t, r) => t + r.amount, 0);
const held = (kidId) => S.requests.filter((r) => r.kid_id === kidId && r.status === 'pending').reduce((t, r) => t + r.cost, 0);
const activeCons = (kidId) => S.cons.filter((c) => c.kid_id === kidId && !c.ended_early_at && new Date(c.ends_at) > new Date());
const usedThisMonth = (reward) => S.requests.some((r) => r.reward_id === reward.id && r.status !== 'declined' && dayOf(r.requested_at).slice(0, 7) === today().slice(0, 7));

async function log(kidId, action, details = {}, by) {
  await q(sb.from('activity_log').insert({ kid_id: kidId, actor: S.session.user.id, action, details: { ...details, by: by || actorName() } }));
}

const PTS = { approved: 1, rejected: -2, missed: -2, skipped: 0 };
function statusOf(e) {
  if (e?.skipped_reason) return 'skipped';
  if (e?.decision) return e.decision;
  if (e?.checked_at) return 'checked';
  return 'missed';
}

// ---------------------------------------------------------------- devices
async function registerDevice() {
  const label = S.mode === 'family' ? 'Family iPad' : `${S.me.display_name}'s phone`;
  const existing = S.devices.find((d) => d.id === S.deviceId);
  if (existing?.signed_out_at && !S.freshSignIn) {
    S.signedOutBy = parentName(existing.signed_out_by);
    await sb.auth.signOut({ scope: 'local' });
    S.session = null; S.me = null; S.unlocked = null;
    return false;
  }
  const row = { id: S.deviceId, label, mode: S.mode, last_active: new Date().toISOString() };
  if (S.freshSignIn || !existing) Object.assign(row, { signed_out_at: null, signed_out_by: null });
  const { error } = await sb.from('devices').upsert(row, { onConflict: 'id' });
  if (error) console.warn('device not registered', error.message);
  S.freshSignIn = false;
  return true;
}

// ---------------------------------------------------------------- routing
const PARENT_ROUTES = ['signoff', 'tools', 'chores', 'rewards', 'family', 'dashboard'];
const TOOL_PAGES = ['tools', 'chores', 'rewards', 'family'];
function go(route) {
  if (['picker', 'kid', 'kidrewards'].includes(route)) $toast.classList.remove('show');
  S.route = route; render(); window.scrollTo(0, 0);
}
const needsParent = (route) => PARENT_ROUTES.includes(route);
function touch() { S.lastActive = Date.now(); }
['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, touch, { passive: true }));
let tick = 0;
setInterval(() => {
  if (S.unlocked && Date.now() - S.lastActive > S.lockMin * 60000) {
    S.unlocked = null;
    if (needsParent(S.route)) {
      if (S.mode === 'family') { toast('Parent screens locked.'); S.pics = { buf: [], kidId: null, error: '' }; go('picker'); }
      else { S.pin = { ...emptyPin(), stage: 'unlock', who: S.me?.user_id }; go('unlock'); }
    }
  }
  if (['kid', 'kidrewards'].includes(S.route)) { tick = (tick + 1) % 3; if (tick === 0 || document.querySelector('[data-live]')) render(); } // countdowns and reminder banners
}, 20000);

// ---------------------------------------------------------------- render
function render() {
  const kid = S.kidId ? kidById(S.kidId) : null;
  const kidRoute = ['kid', 'kidrewards'].includes(S.route) && kid;
  document.body.className = kidRoute ? (isEzraTheme(kid) ? 'theme-ezra' : 'theme-kyra') : 'theme-parent';
  const views = { loading, signin, notparent, mode, pinset, unlock, picker, kid: kidView, kidrewards: kidRewards, signoff, tools, chores: choresView, rewards: rewardsView, family, dashboard };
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
    const cur = TOOL_PAGES.includes(S.route) ? 'tools' : S.route;
    const b = (r, l) => `<button class="${cur === r ? 'on' : ''}" data-a="nav" data-r="${r}">${l}</button>`;
    const back = S.mode === 'family' ? `<button data-a="to-kids">Kids</button>` : '';
    return `<nav class="nav" aria-label="Parent menu"><div>${back}${b('signoff', 'Sign-off')}${b('tools', 'Tools')}${b('dashboard', 'Dashboard')}</div></nav>`;
  }
  if (['kid', 'kidrewards'].includes(S.route)) {
    const b = (r, l) => `<button class="${S.route === r ? 'on' : ''}" data-a="kid-nav" data-r="${r}">${l}</button>`;
    return `<nav class="nav" aria-label="Kid menu"><div>${b('kid', 'Today')}${b('kidrewards', 'Rewards')}<button data-a="to-kids">Switch kid</button></div></nav>`;
  }
  return '';
}
const loading = () => `<p class="loading">Loading…</p>`;
const pinChip = () => `<span class="okchip">${svg('lock', 14, '#3F6212', 2.4)}PIN verified</span>`;
function parentTop(backLabel, backAction) {
  const left = backLabel ? `<button class="backlink" data-a="${backAction}">‹ ${backLabel}</button>` : (S.mode === 'family' ? '<button class="backlink" data-a="to-kids">‹ Kids</button>' : `<span class="muted">${esc(actorName())}</span>`);
  return `<div class="between">${left}${pinChip()}</div>`;
}
function kidTabs(action) {
  return `<div class="tabs" role="tablist">${S.kids.map((k) => `<button role="tab" aria-selected="${S.tab === k.id}" class="${S.tab === k.id ? 'on' : ''}" data-a="${action}" data-id="${k.id}">${esc(k.name)}</button>`).join('')}</div>`;
}

// ---- sign in
function signin() {
  return `${brand()}<section class="card">
    <h1>Parent sign-in</h1>
    <p class="muted">You only do this once on each device. After that, you'll use your 4-digit PIN.</p>
    ${S.signedOutBy ? `<p class="error">${esc(S.signedOutBy)} signed this device out. Sign in again to keep using it here.</p>` : ''}
    <label for="email">Email</label>
    <input id="email" type="email" autocomplete="username" value="${esc(S.email)}" placeholder="you@example.com">
    <label for="password">Password</label>
    <input id="password" type="password" autocomplete="current-password">
    <button class="btn-primary" data-a="sign-in" ${S.busy ? 'disabled' : ''}>Sign in</button>
    ${S.authError ? `<p class="error">${esc(S.authError)}</p>` : ''}
  </section>
  <p class="muted center">Only the 2 parent emails you approve can sign in.</p>`;
}
function notparent() {
  return `${brand()}<section class="card warn"><h1>This email isn't on the family list</h1>
    <p>You're signed in as <b>${esc(S.session?.user?.email)}</b>, but it isn't one of the approved parent emails.</p>
    <button class="btn-outline" data-a="signout">Sign out</button></section>`;
}
function mode() {
  return `${brand()}<section class="card"><h1>What is this device?</h1>
    <p class="muted">You can change this later in Tools → Family &amp; access.</p>
    <button class="btn-primary" data-a="set-mode" data-m="parent">My phone (parent)</button>
    <button class="btn-lime" data-a="set-mode" data-m="family">The family iPad (kids check in here)</button></section>`;
}

// ---- PIN keypad (shared)
function keypad(buf, err, keyAction = 'pin-key', backAction = 'pin-back') {
  const dots = [0, 1, 2, 3].map((i) => `<span class="${i < buf.length ? 'on' : ''}"></span>`).join('');
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k) =>
    k === '' ? '<button class="blank" tabindex="-1" aria-hidden="true"></button>'
      : `<button data-a="${k === '⌫' ? backAction : keyAction}" data-k="${k}" aria-label="${k === '⌫' ? 'Delete' : k}">${k}</button>`).join('');
  return `<div class="dots" aria-label="${buf.length} of 4 digits entered">${dots}</div>
    ${err ? `<p class="error center">${esc(err)}</p>` : ''}
    <div class="keypad ${err ? 'shake' : ''}">${keys}</div>`;
}
function pinset() {
  const titles = { set1: 'Create your 4-digit parent PIN', set2: 'Enter the same PIN again' };
  return `${brand()}<section class="stack center"><h1>${titles[S.pin.stage]}</h1>
    <p class="muted">You'll use it to open the parent screens.</p>${keypad(S.pin.buf, S.pin.error)}</section>`;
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
    <p class="muted">Enter your 4-digit parent PIN</p>${keypad(S.pin.buf, S.pin.error)}
    ${S.mode === 'family' ? '<button class="btn-ghost" data-a="to-kids">Back to kids</button>' : '<button class="btn-ghost" data-a="signout">Forgot PIN? Sign out and sign in again</button>'}</section>
    <p class="muted center">The app locks after ${S.lockMin} minute${S.lockMin > 1 ? 's' : ''} without use. Your PIN unlocks it again.</p>`;
}

// ---- kid picker + picture PIN (one screen, like the design)
function avatar(kid, big = false) {
  const color = kid.avatar === 'trex' ? '#2E1065' : '#1F2937';
  return `<span class="avatar ${kid.avatar} ${big ? 'big' : ''}">${svg(kid.avatar, big ? 56 : 40, color, 1.6)}</span>`;
}
function picGrid(action = 'pic', err = '') {
  return `<div class="pics ${err ? 'shake' : ''}">${PIN_PICS.map((p, i) =>
    `<button class="t${i % 3}" data-a="${action}" data-i="${i}" aria-label="${p}">${svg(p, 48, ['#3F6212', '#9D174D', '#5B21B6'][i % 3], 1.8)}</button>`).join('')}</div>`;
}
const picDots = (n) => `<div class="dots">${[0, 1, 2].map((i) => `<span class="${i < n ? 'on' : ''}"></span>`).join('')}</div>`;
function picker() {
  const kids = S.kids.map((k) => `<button class="${S.pics.kidId === k.id ? 'on' : ''}" data-a="pick-kid" data-id="${k.id}" aria-pressed="${S.pics.kidId === k.id}">${avatar(k, true)}<span>${esc(k.name)}</span></button>`).join('');
  const kid = S.pics.kidId && kidById(S.pics.kidId);
  let pad = '';
  if (kid && !kid.picture_pin_hash) {
    pad = `<section class="card center"><h2>Hi, ${esc(kid.name)}!</h2><p>Your picture PIN isn't set up yet. Ask Mom or Dad to set it in Tools → Family &amp; access.</p></section>`;
  } else if (kid) {
    pad = `<section class="card stack center"><h2>Tap your 3 secret pictures, ${esc(kid.name)}</h2>${picDots(S.pics.buf.length)}
      ${S.pics.error ? `<p class="error">${esc(S.pics.error)}</p>` : ''}${picGrid('pic', S.pics.error)}
      <button class="btn-ghost" data-a="pics-reset">Start over</button></section>`;
  }
  return `<div class="brandrow"><span class="brand-name">${esc(APP_NAME)}</span><span class="stripe3" aria-hidden="true"><span></span><span></span><span></span></span></div>
    <h1 class="center">Who's checking in?</h1><div class="kidpick">${kids}</div>${pad}
    <button class="btn-ghost" data-a="parent-unlock">${svg('lock', 16)} Parent</button>`;
}

// ---- kid header + banners
function kidHeader(kid, title, subtitle, bal, held = 0) {
  const neg = bal < 0;
  const free = bal - held;
  const badge = held ? `<b>${free}</b><small>points free · ${held} saved</small>` : `<b>${neg ? signed(bal) : bal}</b><small>${neg ? 'points' : 'points saved'}</small>`;
  return `<div class="kidhead"><div class="row">${title ? '' : avatar(kid)}<div><h1>${title || ''}</h1><p class="muted">${subtitle}</p></div></div>
    <div class="points-badge ${neg ? 'neg' : ''}">${badge}</div></div>
    ${isEzraTheme(kid) ? '<div class="rainbow" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span><span></span></div>' : ''}`;
}
function kidBanner(kid, v, active) {
  if (!S.remReady || v.confirmed) return '';
  const ez = isEzraTheme(kid);
  const left = active.filter((c) => !v.entries[c.id]?.checked_at);
  if (remActive('lastcall', kid.id)) {
    if (!left.length) {
      return ez ? `<div class="rbanner ez done">${svgFill('star', 48, '#FACC15', '#7C3AED')}<div><b>All done! Great job!</b><span>Mom or Dad will check tonight.</span></div></div>`
        : `<div class="rbanner ky done">${svg('check', 40, '#3F6212', 2.6)}<div><b>All done for today!</b><span>Mom or Dad will check your list tonight.</span></div></div>`;
    }
    if (ez) {
      const tiles = left.map((c, i) => { const t = RAINBOW_TILES[i % 6]; return `<span class="rtile"><span style="background:${t[0]}">${svg(c.icon, 38, t[1], 1.8)}</span>${esc(c.name)}</span>`; }).join('');
      return `<div class="rbanner ez"><div class="row">${avatar(kid)}<div><b>Almost bedtime!</b><span>${left.length} job${left.length > 1 ? 's' : ''} left. Tap them when you finish.</span></div></div><div class="rtiles">${tiles}</div></div>`;
    }
    return `<div class="rbanner ky"><span class="bell">${svg('bell', 30, '#FFFFFF')}</span><div class="grow"><b>Last call! ${left.length} job${left.length > 1 ? 's' : ''} left</b><span>Finish these before bedtime so they count tonight.</span>
      <div class="rchips">${left.map((c) => `<span>${esc(c.name)}</span>`).join('')}</div></div></div>`;
  }
  if (remActive('morning', kid.id) && nowMins() < 12 * 60) {
    const n = active.length;
    return ez ? `<div class="rbanner ez"><div class="row">${avatar(kid)}<div><b>Good morning, ${esc(kid.name)}!</b><span>You have ${n} job${n === 1 ? '' : 's'} today. Let’s go!</span></div></div></div>`
      : `<div class="rbanner ky"><span class="bell">${svg('bell', 30, '#FFFFFF')}</span><div class="grow"><b>Morning check-in</b><span>${n} job${n === 1 ? '' : 's'} today. Start strong this morning!</span></div></div>`;
  }
  return '';
}
const svgFill = (name, size, fill, stroke) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
function consBanner(kidId) {
  const c = activeCons(kidId)[0]; if (!c) return '';
  return `<div class="consbar" data-live>${svg('pause', 26, '#4C1D95')}<div><b>${esc(c.what)} · ${leftText(c.ends_at)}</b>
    <span>Ends ${fmtEnds(c.ends_at)}. Rewards unlock when it ends.</span></div></div>`;
}

// ---- kid today
function kidView() {
  const v = S.kv; const kid = kidById(S.kidId);
  if (!v) return loading();
  const ez = isEzraTheme(kid);
  const sub = `${ez ? DAY_FULL[weekday(v.day) - 1] : fmtDay(v.day)}${v.due.noSchool ? ' · No school' : (weekday(v.day) <= 5 ? ' · School day' : '')}`;
  const head = kidHeader(kid, null, sub, v.balance, held(kid.id)).replace('<h1></h1>', `<h1>${ez ? 'Hi' : greeting()}, ${esc(kid.name)}!</h1>`);
  if (v.blocked) {
    const prev = v.due.list.slice(0, 4).map((c, i) => { const t = RAINBOW_TILES[i % 6];
      return `<div class="chore locked">${ez ? `<span class="pic" style="background:${t[0]}">${svg(c.icon, 34, t[1], 1.8)}</span>` : '<span class="box"></span>'}<span class="label">${esc(c.name)}</span>${svg('lock', 20, '#5B4A86')}</div>`; }).join('');
    const more = v.due.list.length - 4;
    return `${head}<section class="card center blocked">
      <div class="row" style="justify-content:center">${svg('clock', 64, '#5B21B6', 1.6)}</div>
      <h2 style="font-size:28px">Almost time to start!</h2>
      <p style="font-size:19px;font-weight:700">Mom or Dad needs to check yesterday first. Your jobs will open as soon as they do.</p>
      <p class="muted">${remActive('unconfirmed') && S.appset.vapid_public_key ? 'Mom and Dad already got a reminder. ' : ''}You don't need to do anything.</p>
      <button class="btn-outline" data-a="kid-refresh">Check again</button></section>
      ${v.due.list.length ? `<div class="between"><h2>Today's jobs (opening soon)</h2><span class="muted">${v.due.list.length} jobs</span></div>
      <div class="chores">${prev}</div>${more > 0 ? `<p class="muted center">+ ${more} more job${more > 1 ? 's' : ''}</p>` : ''}` : ''}`;
  }
  if (v.due.excused || !v.due.list.length) {
    return `${head}${consBanner(kid.id)}<section class="card ok center"><h2>No jobs today</h2><p>${esc(v.due.excused ? (v.due.note || 'Today is an excused day.') : 'Enjoy your day!')}</p></section>`;
  }
  const isSkipped = (c) => statusOf(v.entries[c.id]) === 'skipped';
  const active = v.due.list.filter((c) => !isSkipped(c));
  const doneN = active.filter((c) => v.entries[c.id]?.checked_at).length;
  const skippedN = v.due.list.length - active.length;
  const locked = v.confirmed;
  const pct = active.length ? Math.round((doneN / active.length) * 100) : 0;
  const skipLine = skippedN ? ` ${skippedN} job${skippedN > 1 ? 's are' : ' is'} skipped today, so your list is ${active.length} instead of ${v.due.list.length}.` : '';
  const progress = ez
    ? `<section class="card"><h2>${doneN} of ${active.length} done!</h2>
      <div class="stars" aria-hidden="true">${active.map((c, i) => `<svg width="34" height="34" viewBox="0 0 24 24" fill="${i < doneN ? RAINBOW[i % 6] : 'none'}" stroke="#7C3AED" stroke-width="1.6" stroke-linejoin="round"><path d="${ICONS.star}"/></svg>`).join('')}</div>
      <p class="muted">${locked ? `${esc(parentName(v.confirmedBy))} signed off today. Great work!` : 'Tap a picture when you finish it. Mom or Dad checks tonight.'}${skipLine}</p></section>`
    : `<section class="card"><div class="between"><h2>${doneN} of ${active.length} done today</h2>${!locked && doneN ? `<span class="pendchip">+${doneN} pending sign-off</span>` : ''}</div>
      <div class="progress"><div style="width:${pct}%"></div></div>
      <p class="muted">${locked ? `${esc(parentName(v.confirmedBy))} signed off today. Great work!` : "Tap each chore when it's done. A parent signs off tonight."}${skipLine}</p></section>`;
  let tileI = 0;
  const sections = groupChores(v.due.list, v.day).map((g) => {
    const act = g.items.filter((c) => !isSkipped(c));
    const dn = act.filter((c) => v.entries[c.id]?.checked_at).length;
    const rows = g.items.map((c) => {
      const e = v.entries[c.id];
      const t = RAINBOW_TILES[tileI++ % 6];
      const pic = ez ? `<span class="pic" style="background:${t[0]}">${svg(c.icon, 40, t[1], 1.8)}</span>` : '';
      if (isSkipped(c)) return `<div class="chore skipped">${pic || `<span class="box" style="border-color:#C9C2D6">${svg('skip', 16, '#5B4A86', 2.4)}</span>`}<span class="label">${esc(c.name)}<span class="sub">Skipped today · ${esc(e.skipped_reason)}</span></span></div>`;
      const done = !!e?.checked_at;
      if (ez) return `<button class="chore ${done ? 'done' : ''} ${locked ? 'locked' : ''}" data-a="toggle" data-id="${c.id}" aria-pressed="${done}" ${locked ? 'disabled' : ''}>${pic}<span class="label">${esc(c.name)}</span>${done ? `<span class="tick">${svg('check', 22, '#1A2E05', 3.5)}</span>` : ''}</button>`;
      return `<button class="chore ${done ? 'done' : ''} ${locked ? 'locked' : ''}" data-a="toggle" data-id="${c.id}" aria-pressed="${done}" ${locked ? 'disabled' : ''}><span class="box">${done ? svg('check', 18, '#1A2E05', 3.5) : ''}</span><span class="label">${esc(c.name)}</span></button>`;
    }).join('');
    return `<section class="stack"><h${ez ? 2 : 3}>${g.title}${ez ? '' : ` <span class="count">${dn}/${act.length}</span>`}</h${ez ? 2 : 3}><div class="chores">${rows}</div></section>`;
  }).join('');
  const skipNote = skippedN ? `<p class="muted">A skipped job isn't worth points and doesn't cost points. Mom or Dad skips a job when it can't happen.</p>` : '';
  return `${head}${kidBanner(kid, v, active)}${progress}${consBanner(kid.id)}${sections}${skipNote}`;
}

// ---- kid rewards (Kyra: Rewards design · Ezra: My rewards design · both: negative balance design)
function kidRewards() {
  const r = S.kr; const kid = kidById(S.kidId);
  if (!r.data) return loading();
  const ez = isEzraTheme(kid);
  const d = r.data; const bal = d.balance; const h = held(kid.id); const avail = bal - h;
  const cons = activeCons(kid.id)[0];
  const list = S.rewards.filter((w) => w.kid_id === kid.id);
  const pend = S.requests.filter((x) => x.kid_id === kid.id && x.status === 'pending');
  let html = kidHeader(kid, ez ? 'My rewards' : 'Rewards', ez ? 'Save points, then ask for a reward.' : 'Save points, then pick a reward.', bal, h);

  if (bal < 0) {
    const total = Math.max(1, d.backTotal); const filled = Math.min(total, d.backFilled);
    const boxes = Array.from({ length: Math.min(total, 40) }, (_, i) => `<span class="${i < filled ? 'on' : ''}"></span>`).join('');
    html += `<section class="card"><h2>Your balance is below zero</h2>
      <p>It happens. Each approved chore adds 1 point. <strong>${Math.abs(bal)} approved chore${Math.abs(bal) > 1 ? 's' : ''}</strong> gets you back to zero.</p>
      <div class="backzero"><div class="between"><b>Back to zero</b><span class="muted">${filled} of ${total}</span></div><div class="boxes">${boxes}</div>
      <p class="muted">Each box fills in when a chore is approved.</p></div></section>
      <section class="card"><h2>How you got here this week</h2>${d.why.map((w) => `<div class="between why"><span>${esc(w[0])}</span><b class="${w[1] >= 0 ? 'pos' : 'neg'}">${signed(w[1])}</b></div>`).join('')}
      <p class="muted">Want to know more? Ask Mom or Dad to look at it with you.</p></section>`;
  }
  if (cons) {
    const t = timeLeft(cons.ends_at);
    html += `<section class="card paused" data-live><div class="row">${svg('pause', 30, '#4C1D95')}<h2>Rewards are paused while a consequence is active</h2></div>
      <div class="between wrap"><div><b class="big">${esc(cons.what)}</b><div class="muted">${cons.reason ? `Reason: ${esc(cons.reason)} · ` : ''}Started ${new Date(cons.starts_at).toLocaleDateString('en-US', { weekday: 'long', timeZone: TIME_ZONE })}</div><div class="muted">Ends ${fmtEnds(cons.ends_at)}</div></div>
      <div class="countdown"><div><b>${t.d}</b><span>day${t.d === 1 ? '' : 's'}</span></div><div><b>${t.h}</b><span>hours</span></div><div><b>${t.m}</b><span>min</span></div></div></div>
      <p>You can still earn points. Your rewards unlock as soon as the countdown ends.</p></section>`;
  }
  if (r.confirm) {
    const w = list.find((x) => x.id === r.confirm);
    if (w) html += `<section class="card confirm center"><h2>Use ${w.cost} of your ${avail} points on ${esc(w.name)}?</h2>
      <div class="grid2"><button class="btn-lime" data-a="kr-yes" data-id="${w.id}" ${S.busy ? 'disabled' : ''}>Yes!</button><button class="btn-outline" data-a="kr-no">Not yet</button></div></section>`;
  }
  pend.forEach((p) => {
    html += `<section class="card waiting"><div class="row">${svg('clock', 28, '#4C1D95', 1.8)}<div><b>Waiting for Mom or Dad</b>
      <div class="muted">Your ${p.cost} points are saved for ${esc(p.reward_name)}. If they say not now, you get them back.</div></div></div></section>`;
  });

  const cards = list.map((w, i) => {
    const isW = pend.some((p) => p.reward_id === w.id);
    const used = !isW && w.frequency === 'monthly' && usedThisMonth(w);
    const enough = avail >= w.cost;
    const pct = Math.max(0, Math.min(100, Math.round((avail / w.cost) * 100)));
    const t = RAINBOW_TILES[i % 6];
    let status; let btn;
    if (isW) { status = 'Waiting for Mom or Dad'; btn = '<span class="waitchip">Waiting…</span>'; }
    else if (used) { status = 'Used this month'; btn = '<span class="waitchip">Next month</span>'; }
    else if (enough && cons) { status = 'You have enough!'; btn = `<button class="btn-outline" disabled>Locked until ${fmtEndsShort(cons.ends_at)}</button>`; }
    else if (enough) { status = 'You have enough!'; btn = `<button class="btn-lime" data-a="kr-ask" data-id="${w.id}">Request this</button>`; }
    else { status = `${w.cost - avail} more points`; btn = ez ? '' : '<button class="btn-outline" disabled>Keep going</button>'; }
    if (ez) {
      return `<div class="rrow ${enough && !isW && !used && !cons ? 'can' : ''}"><span class="pic" style="background:${t[0]}">${svg(w.icon || 'gift', 40, t[1], 1.8)}</span>
        <div class="grow"><b>${esc(w.name)}</b><div class="muted">${w.cost} points${w.frequency === 'monthly' ? ' · once a month' : ''}</div><div class="bar"><div style="width:${pct}%"></div></div></div>
        ${btn || `<span class="needchip">${w.cost - avail} more</span>`}</div>`;
    }
    return `<div class="rcard ${enough ? 'can' : ''}"><div class="ricon">${svg(w.icon || 'gift', 30, '#BE185D', 1.8)}</div><b>${esc(w.name)}</b>
      <div class="muted">${w.cost} points${w.frequency === 'monthly' ? ' · once a month' : ''}</div><div class="bar"><div style="width:${pct}%"></div></div>
      <div class="rstatus ${enough ? 'ok' : ''}">${status}</div>${btn}</div>`;
  }).join('') || '<p class="muted">No rewards yet. Mom or Dad adds them.</p>';
  html += `<div class="between"><h2>Reward levels</h2><span class="muted">${bal < 0 ? 'Points from zero' : 'Mom and Dad set these.'}</span></div>`;
  html += ez ? `<div class="stack">${cards}</div>` : `<div class="rgrid">${cards}</div>`;
  const m = d.month; const mon = monthName(today());
  if (!ez) {
    html += `<section class="card"><h2>${mon} so far</h2><div class="stat6">
      <div class="ok"><b>${signed(m.approved) || '0'}</b><span>Chores approved</span></div>
      <div class="bad"><b>${signed(m.lost) || '0'}</b><span>Missed or not approved</span></div>
      <div class="bad"><b>${signed(m.behavior) || '0'}</b><span>Behavior</span></div>
      <div class="ok"><b>${signed(m.bonus) || '0'}</b><span>Good behavior</span></div>
      <div class="gray"><b>${signed(m.rewards) || '0'}</b><span>Rewards used</span></div>
      <div class="total"><b>${signed(m.net) || '0'}</b><span>This month</span></div></div>
      <p class="muted">${m.earlier} saved from earlier months ${m.net >= 0 ? '+' : '−'} ${Math.abs(m.net)} this month = ${bal} points.</p></section>`;
    const rows = d.notes.map((n) => `<div class="whyrow"><span class="wicon ${n.good ? 'good' : 'bad'}">${svg(n.good ? 'heart' : 'minus', 24, n.good ? '#3F6212' : '#9D174D')}</span>
      <div class="grow"><b>${esc(n.note)}</b><span>${n.good ? 'Good behavior' : 'Behavior'} · ${fmtShort(n.day)}</span></div><span class="wpts ${n.good ? 'pos' : 'neg'}">${signed(n.amount)}</span></div>`).join('');
    html += `<section class="card whycard"><h2>Why your points changed</h2><p class="muted">Notes from Mom and Dad this month. Chores are added up at sign-off each night.</p>
      ${rows || '<div class="emptyrow">No notes yet this month.</div>'}</section>`;
  } else {
    const t = (icon, n, label, cls) => `<div class="etile ${cls}">${svg(icon, 40, 'currentColor', 1.8)}<div><b>${n}</b><span>${label}</span></div></div>`;
    const before = m.earlier; const up = bal > before;
    html += `<section class="card emonth"><h2>My ${mon}</h2><div class="egrid">
      ${t('star', signed(m.approved) || '0', 'Jobs done', 'good')}${t('xcircle', signed(m.lost) || '0', 'Jobs missed', 'bad')}
      ${t('heart', signed(m.bonus) || '0', 'Good choices', 'good')}${t('oops', signed(m.behavior) || '0', 'Tough choices', 'bad')}
      ${t('gift', signed(m.rewards) || '0', 'Rewards used', 'gray')}
      <div class="etile total"><svg width="40" height="40" viewBox="0 0 24 24" fill="#fff" stroke="#fff" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS.star}"/></svg><div><b>${signed(m.net) || '0'}</b><span>This month</span></div></div></div>
      <p class="esay">You had ${before} points before ${mon}. Now you have ${bal}${up ? '!' : '.'}</p></section>`;
    const rows = d.notes.map((n) => `<div class="ewhy ${n.good ? 'good' : 'bad'}"><span class="eicon">${svg(n.good ? 'heart' : 'oops', 40, 'currentColor', 1.8)}</span>
      <div class="grow"><b>${esc(n.note)}</b><span>${n.good ? 'Good choice' : 'Tough choice'} · ${kidDay(n.day)}</span></div><span class="epts">${signed(n.amount)}</span></div>`).join('');
    html += `<section class="stack"><h2 class="ewhyh">Why my points changed</h2><p class="muted big">Notes from Mom and Dad this month.</p>
      ${rows || '<div class="emptyrow">No notes yet this month.</div>'}</section>`;
  }
  return html;
}

// ---- parent: sign-off
function signoff() {
  const v = S.so; if (!v) return loading();
  const kid = kidById(S.tab); const P = pron(kid);
  const dayChips = v.pending.length ? `<section class="card warn"><h3>Days waiting for sign-off</h3>
    <p class="muted">${esc(kid.name)} can't start a new day until the most recent one is confirmed.</p>
    <div class="chips">${v.pending.map((d) => `<button class="chip ${d === v.day ? 'on' : ''}" data-a="so-day" data-d="${d}">${fmtShort(d)}</button>`).join('')}
    <button class="chip ${v.day === today() ? 'on' : ''}" data-a="so-day" data-d="${today()}">Today</button></div></section>` : '';
  const title = v.day === today() ? "Tonight's sign-off" : `Sign-off for ${fmtShort(v.day)}`;
  const top = `${parentTop()}<div><h1>${title}</h1><p class="muted">${fmtDay(v.day)}${v.due.noSchool ? ' · No school' : (weekday(v.day) <= 5 ? ' · School day' : '')}</p></div>${kidTabs('so-tab')}${dayChips}`;
  if (v.due.excused) return `${top}<section class="card ok"><h2>Excused day</h2><p>Nothing is scored. ${esc(v.due.note)}</p></section>`;
  if (!v.due.list.length) return `${top}<section class="card"><p>No chores on this day.</p></section>`;
  const editable = !v.confirmed || v.correcting;
  const checkedN = v.due.list.filter((c) => v.entries[c.id]?.checked_at && !v.entries[c.id]?.skipped_reason).length;
  const activeN = v.due.list.filter((c) => v.draft[c.id] !== 'skipped').length;
  const info = v.confirmed && !v.correcting ? '' : `<div class="infobar">${P.He} checked off ${checkedN} of ${activeN}. Approve what's done, mark the rest not done.</div>`;
  const row = (c) => {
    const st = v.draft[c.id];
    if (v.correcting) {
      const opts = [['approved', 'Approved (+1)'], ['rejected', 'Not approved (−2)'], ['missed', 'Not done (−2)'], ['skipped', 'Skipped (0)']]
        .map(([val, l]) => `<option value="${val}" ${st === val ? 'selected' : ''}>${l}</option>`).join('');
      return `<div class="prow ${st === 'skipped' ? 'skip' : (st === 'approved' ? '' : 'bad')}"><span class="name">${esc(c.name)}</span>
        <select data-a="fix" data-id="${c.id}" aria-label="${esc(c.name)} result" style="width:auto;min-width:150px">${opts}</select></div>`;
    }
    if (st === 'skipped') {
      return `<div class="prow skip"><span class="name">${esc(c.name)}<span class="sub">Skipped · ${esc(v.entries[c.id]?.skipped_reason || '')}</span></span>
        ${editable ? `<button class="btn-outline small" data-a="unskip" data-id="${c.id}">Undo</button>` : ''}</div>`;
    }
    const skipBtn = editable ? `<button class="sq" data-a="skip-open" data-id="${c.id}" aria-label="Skip ${esc(c.name)} today">${svg('skip', 18, '#5B4A86', 2.4)}</button>` : '';
    let mid;
    if (st === 'missed') mid = `<span class="tag bad">Not done −2</span>${editable ? `<button class="sq" data-a="decide" data-id="${c.id}" data-v="approved" aria-label="Mark ${esc(c.name)} as done">${svg('check', 20, '#1A2E05', 3)}</button>` : ''}`;
    else if (!editable) mid = st === 'approved' ? `<span class="tag good">+1</span>` : `<span class="tag bad">Not approved −2</span>`;
    else mid = `<button class="sq ${st === 'approved' ? 'yes' : ''}" data-a="decide" data-id="${c.id}" data-v="approved" aria-label="Approve ${esc(c.name)}" aria-pressed="${st === 'approved'}">${svg('check', 20, '#1A2E05', 3)}</button>
      <button class="sq ${st === 'rejected' ? 'no' : ''}" data-a="decide" data-id="${c.id}" data-v="rejected" aria-label="Not done: ${esc(c.name)}" aria-pressed="${st === 'rejected'}">${svg('x', 18, st === 'rejected' ? '#fff' : '#9D174D', 3)}</button>`;
    const panel = v.skipOpen === c.id ? `<div class="card skippanel"><b>Skip "${esc(c.name)}" today?</b>
      <p class="muted">No points either way. Pick a reason ${P.he}'ll see:</p>
      <div class="grid2">${['Practice canceled', 'Sick today', 'Not home', 'Other'].map((r) => `<button class="chip" data-a="skip" data-id="${c.id}" data-r="${r}">${r}</button>`).join('')}</div>
      <button class="btn-ghost" data-a="skip-close">Cancel</button></div>` : '';
    return `<div class="prow ${st === 'approved' ? '' : 'bad'}"><span class="name">${esc(c.name)}</span>${mid}${skipBtn}</div>${panel}`;
  };
  const lists = groupChores(v.due.list, v.day).map((g) => `<h2>${g.title}</h2><div class="stack tight">${g.items.map(row).join('')}</div>`).join('');
  const t = tally(v.due.list, v.draft);
  const tallyHtml = `<section class="card tally"><h2>${v.confirmed && !v.correcting ? 'Points for this day' : (v.day === today() ? "Tonight's points" : 'Points for this day')}</h2>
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
  const last = v.lastNight ? `<p class="muted center">Last night: signed off by ${esc(parentName(v.lastNight.confirmed_by))} at ${fmtTime(v.lastNight.confirmed_at)}</p>` : '';
  return `${top}${info}${lists}${tallyHtml}${actions}${last}`;
}
function tally(list, draft) {
  const t = { approved: 0, rejected: 0, missed: 0, skipped: 0, total: 0 };
  list.forEach((c) => { const st = draft[c.id] === 'checked' ? 'approved' : draft[c.id]; t[st]++; t.total += PTS[st]; });
  return t;
}

// ---- parent: tools (Parent tools design)
function tools() {
  const kid = kidById(S.tab); const P = pron(kid); const T = S.tools; const sp = T.special;
  const sel = (on) => (on ? 'seg on' : 'seg');
  const bonus = [1, 2, 3, 5].map((n) => `<button class="${sel(T.bonus === n)}" data-a="t-bonus" data-n="${n}" aria-pressed="${T.bonus === n}">+${n}</button>`).join('');
  const whats = ['No TV', 'No stuffed animals', 'No tablet games', 'Add your own…'].map((w) => `<option ${T.what === w ? 'selected' : ''}>${w}</option>`).join('');
  const durs = [[1, '1 day'], [2, '2 days'], [3, '3 days'], [7, '1 week']].map(([n, l]) => `<button class="${sel(T.dur === n)}" data-a="t-dur" data-n="${n}" aria-pressed="${T.dur === n}">${l}</button>`).join('');
  const act = activeCons(kid.id);
  const actHtml = act.length ? act.map((c) => `<div class="actrow"><div class="grow"><b>${esc(c.what)}</b><div class="muted">${leftText(c.ends_at)} · ends ${fmtEndsShort(c.ends_at)}</div></div>
    <button class="btn-outline small" data-a="t-end" data-id="${c.id}">End early</button></div>`).join('')
    : `<div class="emptyrow">Nothing active for ${esc(kid.name)} right now.</div>`;
  const upcoming = S.specials.filter((s) => s.end_date >= today() && (!s.kid_id || s.kid_id === kid.id)).map((s) =>
    `<div class="between line"><span><b>${fmtShort(s.start_date)}${s.end_date !== s.start_date ? ` – ${fmtShort(s.end_date)}` : ''}</b>${s.note ? ` · ${esc(s.note)}` : ''}<br><span class="muted">${s.kid_id ? esc(kidById(s.kid_id)?.name) + ' only' : 'Both kids'}</span></span>
    <span class="${s.kind === 'excused' ? 'pinkink' : 'limeink'}"><b>${s.kind === 'excused' ? 'Excused' : 'No school'}</b></span>
    <button class="btn-ghost small" data-a="special-del" data-id="${s.id}">Remove</button></div>`).join('') || `<p class="muted">Nothing coming up for ${esc(kid.name)}.</p>`;
  const pendingN = S.requests.filter((r) => r.status === 'pending').length;
  return `${parentTop()}<h1>Parent tools</h1>${kidTabs('t-tab')}
  <section class="card"><h2>Log behavior · ${esc(kid.name)}</h2>
    <label for="t-bad">What happened</label><input id="t-bad" placeholder="Short, neutral description" maxlength="120" data-a="tf" data-f="bad" value="${esc(T.bad || '')}"><span class="seenote">${esc(kid.name)} will see this note on the Rewards screen. Keep it short and neutral.</span>
    <button class="btn-pink" data-a="t-behavior">Log it (−3 points)</button></section>
  <section class="card"><h2>Good behavior · ${esc(kid.name)}</h2>
    <label for="t-good">What ${P.he} did</label><input id="t-good" placeholder="Cleaned up after Nala without being asked" maxlength="120" data-a="tf" data-f="good" value="${esc(T.good || '')}"><span class="seenote">${esc(kid.name)} will see this note on the Rewards screen. Keep it short and neutral.</span>
    <label>Bonus points</label><div class="seg4">${bonus}</div>
    <button class="btn-lime" data-a="t-give">Give +${T.bonus} points</button></section>
  <section class="card"><h2>Start a consequence · ${esc(kid.name)}</h2>
    <label for="t-what">What's paused</label><select id="t-what" data-a="t-what">${whats}</select>
    ${T.what === 'Add your own…' ? `<input id="t-custom" placeholder="For example: No video games" maxlength="60" value="${esc(T.custom)}" data-a="t-custom">` : ''}
    <label>For how long</label><div class="seg4">${durs}</div>
    <label for="t-why">Reason ${P.he}'ll see</label><input id="t-why" maxlength="120" placeholder="Short and neutral" data-a="tf" data-f="why" value="${esc(T.why || '')}">
    <button class="btn-primary" data-a="t-cons">Start countdown</button>
    <p class="muted">Rewards stay locked until every countdown ends.</p></section>
  <section class="card"><h2>Active now</h2>${actHtml}</section>
  <section class="card"><h2>Special days</h2>
    <div class="grid2"><button class="kindbtn lime ${sp.kind === 'no_school' ? 'on' : ''}" data-a="sp-kind" data-k="no_school">No-school day<span>School chores off</span></button>
    <button class="kindbtn pink ${sp.kind === 'excused' ? 'on' : ''}" data-a="sp-kind" data-k="excused">Excused day<span>Nothing scored</span></button></div>
    <label>Apply to</label><div class="grid2"><button class="${sel(sp.who === 'kid')}" data-a="sp-who" data-w="kid">${esc(kid.name)} only</button><button class="${sel(sp.who === 'both')}" data-a="sp-who" data-w="both">Both kids</button></div>
    <div class="grid2"><div class="stack"><label for="sp-start">First day</label><input id="sp-start" type="date" value="${esc(sp.start)}" data-a="sp-field" data-f="start"></div>
    <div class="stack"><label for="sp-end">Last day</label><input id="sp-end" type="date" value="${esc(sp.end)}" data-a="sp-field" data-f="end"></div></div>
    <label for="sp-note">Note (optional)</label><input id="sp-note" value="${esc(sp.note)}" placeholder="Winter break" data-a="sp-field" data-f="note">
    <button class="btn-primary" data-a="special-add">Add ${sp.kind === 'excused' ? 'excused' : 'no-school'} day(s)</button>
    <label>Coming up for ${esc(kid.name)}</label>${upcoming}
    <details class="startdate"><summary>When points start counting: <b>${fmtShort(trackStart())}</b></summary>
      <p class="muted">Days before this date are never scored and never block the kids.</p>
      <input id="start-date" type="date" value="${esc(trackStart())}"><button class="btn-outline" data-a="set-start">Save start date</button></details></section>
  ${remindersCard(kid)}
  <div class="grid2"><button class="btn-outline" data-a="nav" data-r="chores">Edit chores</button><button class="btn-outline" data-a="nav" data-r="rewards">Reward levels${pendingN ? ` <span class="badge">${pendingN}</span>` : ''}</button></div>
  <button class="btn-outline" data-a="nav" data-r="family">${svg('lock', 18, '#4C1D95', 2.2)} Family &amp; access</button>`;
}

// ---- parent: reminders (Parent tools design · Reminders)
function remRowHtml(r, label, note) {
  if (!r) return '';
  const on = r.enabled;
  const timeEl = r.at_time
    ? `<input type="time" value="${esc(r.at_time.slice(0, 5))}" aria-label="${esc(label)} time" data-a="rem-time" data-k="${esc(r.key)}" class="remtime" ${on ? '' : 'disabled'}>`
    : `<span class="remnow">Right away</span>`;
  return `<div class="remrow ${on ? '' : 'off'}"><div class="grow"><b>${esc(label)}</b><span>${esc(note)}</span></div>${timeEl}
    <button role="switch" aria-checked="${on}" aria-label="${esc(label)}" class="switch ${on ? 'on' : ''}" data-a="rem-toggle" data-k="${esc(r.key)}"><span></span></button></div>`;
}
function remindersCard(kid) {
  if (!S.remReady) return `<section class="card"><h2>Reminders</h2><div class="soonbar">Run the release 3 database step to turn on reminders.</div></section>`;
  const P = pron(kid);
  const kidRows = remRowHtml(remRow('morning', kid.id), 'Morning reminder', `Banner on ${P.his} Today screen until noon`) + remRowHtml(remRow('lastcall', kid.id), 'Last call', 'Banner if any jobs are left');
  const famRows = remRowHtml(remRow('signoff'), 'Sign-off reminder', "If a kid still needs tonight's sign-off") + remRowHtml(remRow('unconfirmed'), 'Yesterday not confirmed', 'Only if a day is still waiting')
    + remRowHtml(remRow('requests'), 'New reward requests', `When ${S.kids.map((k) => k.name).join(' or ')} taps Request this`);
  let push;
  if (S.mode === 'family') push = `<div class="pushbox note">Phone notifications are turned on from each parent's own phone, not the family iPad.</div>`;
  else if (!S.appset.vapid_public_key) push = `<div class="pushbox note">Phone notifications aren't connected yet. Finish the one-time setup in <b>Family &amp; access</b> first.</div>`;
  else if (S.push === 'on') push = `<div class="pushbox on">${svg('check', 22, '#3F6212', 2.4)}<b class="grow">Notifications are on for this phone</b><button class="linkbtn" data-a="push-test">Send a test</button><button class="linkbtn" data-a="push-off">Turn off</button></div>`;
  else if (S.push === 'denied') push = `<div class="pushbox note">Notifications are blocked for this app. In Chrome: ⋮ → Settings → Site settings → Notifications, allow ${esc(location.host)}, then come back.</div>`;
  else if (S.push === 'unsupported') push = `<div class="pushbox note">This browser can't get notifications. Open the app from the home-screen icon in Chrome.</div>`;
  else if (S.push === 'checking') push = `<div class="pushbox note">Checking this phone…</div>`;
  else push = `<div class="pushbox off"><b>This phone isn't getting notifications yet</b><span>Each parent turns them on once on their own phone.</span><button class="btn-primary" data-a="push-on" ${S.busy ? 'disabled' : ''}>Turn on notifications</button></div>`;
  return `<section class="card"><h2>Reminders</h2><p class="muted">Tap a time to change it. Use the switch to turn a reminder off.</p>
    <h3 class="remh">On the iPad · ${esc(kid.name)}</h3>${kidRows}
    <h3 class="remh">To parent phones · whole family</h3>${famRows}${push}</section>`;
}
async function checkPush() {
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) { S.push = 'unsupported'; return; }
    if (Notification.permission === 'denied') { S.push = 'denied'; return; }
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 4000))]);
    if (!reg) { S.push = 'unsupported'; return; }
    const sub = await reg.pushManager.getSubscription();
    S.push = sub && Notification.permission === 'granted' ? 'on' : 'off';
  } catch { S.push = 'off'; }
}

// ---- parent: one-time notification setup (Family & access)
function setupCard() {
  if (S.appset.vapid_public_key) {
    return `<section class="card"><h2>Phone notifications</h2><div class="okrow">${svg('check', 22, '#3F6212', 3)}<div class="grow"><b>Connected</b><div class="muted">Each parent turns notifications on in Tools → Reminders, on their own phone.</div></div></div></section>`;
  }
  return `<section class="card"><h2>Phone notifications (one-time setup)</h2><p class="muted">Not connected yet. On a computer, follow the setup guide. It starts with the setup page, which makes the keys on that computer.</p>
    <a class="btn-outline" href="setup.html" target="_blank" rel="noopener">Open the setup page</a></section>`;
}

// ---- parent: edit chores (Edit chores design)
function scheduleDays(c) { return (c.weekdays || []).slice().sort().map((d) => DAY_NAMES[d - 1]).join(', '); }
function scheduleText(c) {
  if (c.frequency === 'daily') return 'Every day';
  if (c.frequency === 'school') return 'School days (Mon–Fri)';
  if (c.frequency === 'once') return c.once_date ? `Just once · ${fmtShort(c.once_date)}` : 'Just once';
  return scheduleDays(c) || 'No days picked';
}
function choreForm(ce, kid, isNew) {
  const fq = [['daily', 'Every day'], ['school', 'School days'], ['days', 'Pick days'], ['once', 'Just once']]
    .map(([v, l]) => `<button class="seg ${ce.frequency === v ? 'on' : ''}" data-a="ce-freq" data-v="${v}" aria-pressed="${ce.frequency === v}">${l}</button>`).join('');
  const days = ce.frequency === 'days' ? `<div class="seg7">${DAY_LETTERS.map((l, i) =>
    `<button class="seg ${ce.weekdays.includes(i + 1) ? 'on' : ''}" data-a="ce-day" data-d="${i + 1}" aria-label="${DAY_FULL[i]}" aria-pressed="${ce.weekdays.includes(i + 1)}">${l}</button>`).join('')}</div>` : '';
  const once = ce.frequency === 'once' ? `<label for="ce-once">Date</label><input id="ce-once" type="date" data-a="ce-field" data-f="once_date" value="${esc(ce.once_date || '')}">` : '';
  const pics = isEzraTheme(kid) ? `<label>Picture on his screen</label><div class="picks">${CHORE_PICS.map((p) =>
    `<button class="${ce.icon === p ? 'on' : ''}" data-a="ce-icon" data-v="${p}" aria-label="${p}" aria-pressed="${ce.icon === p}">${svg(p, 22, '#5B21B6', 1.8)}</button>`).join('')}</div>` : '';
  return `<label for="ce-name-${isNew ? 'new' : 'edit'}">Chore name</label><input id="ce-name-${isNew ? 'new' : 'edit'}" maxlength="60" data-a="ce-field" data-f="name" value="${esc(ce.name)}" placeholder="For example: Water the plants">
    <label>How often</label><div class="seg4">${fq}</div>${days}${once}${pics}`;
}
function choresView() {
  const kid = kidById(S.tab); const t = today();
  const visible = S.chores.filter((c) => c.kid_id === S.tab && !c.replaced_by && (!c.ends_on || c.ends_on >= t)).sort((a, b) => a.sort - b.sort);
  const ce = S.ce;
  const groups = [['Every day', 'daily'], ['School days (Mon–Fri)', 'school'], ['Specific days', 'days'], ['Just once', 'once']].map(([title, fq]) => {
    const items = visible.filter((c) => c.frequency === fq);
    if (!items.length) return '';
    return `<section class="card tightcard"><h2>${title} <span class="count">${items.length}</span></h2>${items.map((c) => {
      const label = c.frequency === 'days' ? `${esc(c.name)} · ${scheduleDays(c)}` : c.frequency === 'once' && c.once_date ? `${esc(c.name)} · ${fmtShort(c.once_date)}` : esc(c.name);
      const note = c.starts_on > t ? `Starts ${fmtShort(c.starts_on)}` : (c.ends_on === t ? 'Stops after today' : '');
      const open = ce && ce.id === c.id;
      const rowHtml = `<div class="crow">${isEzraTheme(kid) ? svg(c.icon || 'star', 22, '#5B21B6', 1.8) : ''}<span class="grow"><b>${label}</b>${note ? `<span class="sub">${note}</span>` : ''}</span>
        ${c.ends_on === t ? '' : `<button class="sq" data-a="${open ? 'ce-cancel' : 'ce-edit'}" data-id="${c.id}" aria-label="Edit ${esc(c.name)}">${svg('edit', 18, '#4C1D95')}</button>
        <button class="sq" data-a="ce-remove" data-id="${c.id}" aria-label="Remove ${esc(c.name)}">${svg('trash', 18, '#9D174D')}</button>`}</div>`;
      return open ? rowHtml + `<div class="editbox">${choreForm(ce, kid, false)}<div class="grid2"><button class="btn-primary" data-a="ce-save" ${S.busy ? 'disabled' : ''}>Save</button><button class="btn-outline" data-a="ce-cancel">Cancel</button></div>
        <span class="muted">Saved changes start tomorrow.</span></div>` : rowHtml;
    }).join('')}</section>`;
  }).join('');
  if (!S.ceAdd) S.ceAdd = { name: '', frequency: 'daily', weekdays: [], once_date: '', icon: 'star' };
  return `${parentTop('Tools', 'back-tools')}<div><h1>Edit chores</h1><p class="muted">Changes start tomorrow. Each chore is +1 done, −2 missed.</p></div>${kidTabs('ch-tab')}
    <section class="card"><h2>Add a chore for ${esc(kid.name)}</h2>${choreForm(S.ceAdd, kid, true)}
    <button class="btn-primary" data-a="ce-add" ${S.busy ? 'disabled' : ''}>Add chore</button><span class="muted">New chores start tomorrow.</span></section>
    ${groups || '<p class="muted">No chores yet.</p>'}`;
}

// ---- parent: reward levels (Reward levels design)
function rewardsView() {
  const kid = kidById(S.tab); const P = pron(kid);
  const bal = S.rv?.balances?.[kid.id] ?? 0;
  const pend = S.requests.filter((r) => r.kid_id === kid.id && r.status === 'pending');
  const cons = activeCons(kid.id)[0];
  const reqHtml = pend.length ? pend.map((r) => {
    const short = bal - (held(kid.id) - r.cost) < r.cost;
    return `<div class="reqcard"><b>${esc(kid.name)} wants: ${esc(r.reward_name)}</b><div class="muted">Costs ${r.cost} points · ${P.he} has ${bal} saved</div>
      ${cons ? `<div class="locknote">Locked: ${esc(cons.what)} is active until ${fmtEndsShort(cons.ends_at)}</div>` : ''}
      ${!cons && short ? `<div class="locknote">Not enough points right now.</div>` : ''}
      <div class="grid2"><button class="btn-lime" data-a="rq-ok" data-id="${r.id}" ${cons || short ? 'disabled' : ''}>Approve</button><button class="btn-outline" data-a="rq-no" data-id="${r.id}">Not now</button></div></div>`;
  }).join('') : `<div class="emptyrow">Nothing waiting from ${esc(kid.name)}.</div>`;
  const list = S.rewards.filter((w) => w.kid_id === kid.id);
  const often = (f) => (f === 'monthly' ? 'Once a month' : 'Anytime');
  const rows = list.map((w) => {
    if (S.re?.id === w.id) {
      const e = S.re;
      return `<div class="editbox"><label for="re-name">Reward</label><input id="re-name" data-a="re-field" data-f="name" value="${esc(e.name)}" maxlength="60">
        <label for="re-cost">Points it costs</label><input id="re-cost" inputmode="numeric" data-a="re-field" data-f="cost" value="${esc(e.cost)}">
        <label>How often can it be used</label><div class="grid2">${[['anytime', 'Anytime'], ['monthly', 'Once a month']].map(([v, l]) => `<button class="seg ${e.frequency === v ? 'on' : ''}" data-a="re-often" data-v="${v}">${l}</button>`).join('')}</div>
        <div class="grid2"><button class="btn-primary" data-a="re-save">Save</button><button class="btn-outline" data-a="re-cancel">Cancel</button></div>
        <span class="muted">Requests already waiting keep the price they were made at.</span></div>`;
    }
    return `<div class="crow"><span class="grow"><b>${esc(w.name)}</b><span class="sub">${w.cost} points · ${often(w.frequency)}</span></span>
      <button class="sq" data-a="re-edit" data-id="${w.id}" aria-label="Edit ${esc(w.name)}">${svg('edit', 18, '#4C1D95')}</button>
      <button class="sq" data-a="re-del" data-id="${w.id}" aria-label="Remove ${esc(w.name)}">${svg('trash', 18, '#9D174D')}</button></div>`;
  }).join('') || '<p class="muted">No rewards yet.</p>';
  const ra = S.ra;
  return `${parentTop('Tools', 'back-tools')}<div><h1>Reward levels</h1><p class="muted">Each kid has their own list. Points are spent when you approve a request.</p></div>${kidTabs('rw-tab')}
    <section class="card"><h2>Waiting for you</h2>${reqHtml}</section>
    <section class="card tightcard"><h2 class="between"><span>${esc(kid.name)}'s rewards</span><span class="muted">${bal} pts saved</span></h2>${rows}</section>
    <section class="card"><h2>Add a reward for ${esc(kid.name)}</h2>
      <label for="ra-name">Reward</label><input id="ra-name" data-a="ra-field" data-f="name" value="${esc(ra.name)}" placeholder="For example: Pick Friday dinner" maxlength="60">
      <label for="ra-cost">Points it costs</label><input id="ra-cost" inputmode="numeric" data-a="ra-field" data-f="cost" value="${esc(ra.cost)}" placeholder="100">
      <label>How often can it be used</label><div class="grid2">${[['anytime', 'Anytime'], ['monthly', 'Once a month']].map(([v, l]) => `<button class="seg ${ra.frequency === v ? 'on' : ''}" data-a="ra-often" data-v="${v}">${l}</button>`).join('')}</div>
      <button class="btn-primary" data-a="ra-add">Add reward</button></section>
    <div class="note-ok">Always on: a kid can't use a reward while they have an active consequence.</div>`;
}

// ---- parent: family & access (Family & access design)
function family() {
  const F = S.fam;
  const devs = S.devices.map((d) => {
    const mine = d.id === S.deviceId; const out = !!d.signed_out_at;
    return `<div class="devrow">${svg(d.mode === 'family' ? 'tablet' : 'phone', 22, '#5B21B6')}<div class="grow"><b>${esc(d.label)}</b><div class="muted">${mine ? 'This device · ' : ''}${out ? `Signed out by ${esc(parentName(d.signed_out_by))}` : `Last active ${fmtStamp(d.last_active)}`}</div></div>
      ${mine ? '' : out ? '<span class="waitchip">Signed out</span>' : `<button class="btn-outline small" data-a="dev-out" data-id="${d.id}">Sign out</button>`}</div>`;
  }).join('') || '<p class="muted">No devices yet.</p>';
  let pinHtml;
  if (F.pinDone) pinHtml = `<div class="okrow">${svg('check', 22, '#3F6212', 3)}<div class="grow"><b>PIN updated</b><div class="muted">Use it next time the app locks. Saved to the activity log.</div></div><button class="btn-outline small" data-a="fp-cancel">Done</button></div>`;
  else if (F.pinStage) {
    const titles = { cur: 'Enter your current PIN', new: 'Choose a new 4-digit PIN', conf: 'Enter the new PIN again' };
    const step = { cur: 1, new: 2, conf: 3 }[F.pinStage];
    pinHtml = `<div class="stack center"><span class="muted">Step ${step} of 3</span><b>${titles[F.pinStage]}</b>${keypad(F.pinBuf, F.pinErr, 'fp-key', 'fp-back')}<button class="btn-ghost" data-a="fp-cancel">Cancel</button></div>`;
  } else pinHtml = `<button class="btn-outline" data-a="fp-start">Change my PIN</button>`;
  const locks = [1, 5, 15].map((n) => `<button class="seg ${S.lockMin === n ? 'on' : ''}" data-a="lock-min" data-n="${n}">${n} min</button>`).join('');
  const kids = S.kids.map((k) => {
    const open = F.picKid === k.id;
    return `<div class="kidpinrow"><div class="row">${avatar(k)}<div class="grow"><b>${esc(k.name)}</b><div class="muted">${k.picture_pin_hash ? 'Picture PIN is set' : 'No picture PIN yet'}</div></div>
      <button class="btn-outline small" data-a="kp-open" data-id="${k.id}">${open ? 'Cancel' : (k.picture_pin_hash ? 'Reset' : 'Set')}</button></div>
      ${open ? `<div class="stack center"><span class="muted">Choose 3 new pictures for ${esc(k.name)}, in order</span>${picDots(F.picBuf.length)}${picGrid('kp-pic')}
        <div class="grid2"><button class="btn-outline" data-a="kp-clear">Start over</button><button class="btn-primary" data-a="kp-save" ${F.picBuf.length === 3 ? '' : 'disabled'}>Save new picture PIN</button></div></div>` : ''}</div>`;
  }).join('');
  return `${parentTop('Tools', 'back-tools')}<div><h1>Family &amp; access</h1><p class="muted">Who can get in, and the PINs that keep it locked.</p></div>
    <section class="card"><h2>Signed-in devices</h2>${devs}<p class="muted">Lost a phone? Sign it out here. It will need the email and password again.</p></section>
    <section class="card"><h2>My parent PIN</h2>${pinHtml}<label>Lock the app after</label><div class="grid3">${locks}</div>
      <p class="muted">Each parent has their own PIN. Changes show in the activity log.</p></section>
    <section class="card"><h2>Kids' picture PINs</h2>${kids}</section>
    ${setupCard()}
    <section class="card"><h2>My sign-in password</h2><p class="muted">Only needed when signing in on a new device. At least 10 characters.</p>
      <input type="text" autocomplete="username" value="${esc(S.me?.email)}" hidden>
      <label for="pw1">New password</label><input id="pw1" type="password" autocomplete="new-password">
      <label for="pw2">New password again</label><input id="pw2" type="password" autocomplete="new-password">
      <button class="btn-outline" data-a="change-password">Change my password</button></section>
    <section class="card"><h2>This device</h2><p class="muted">Signed in as ${esc(S.me?.email)} · ${S.mode === 'family' ? 'Family iPad' : 'Parent phone'}</p>
      <button class="btn-outline" data-a="set-mode" data-m="${S.mode === 'family' ? 'parent' : 'family'}">Switch to ${S.mode === 'family' ? 'parent phone' : 'family iPad'} mode</button>
      <button class="btn-ghost" data-a="signout">Sign out of this device</button></section>
    <div class="note-ok">Parent emails are managed in Supabase (see the setup guide), so no one can add themselves from inside the app.</div>`;
}

// ---- parent: dashboard (Parent dashboard design)
function dashboard() {
  const k = S.dash; if (!k) return loading();
  const kid = kidById(S.tab);
  const maxPct = 100;
  const bars = k.days.map((d, i) => `<div class="bcol"><span class="${d.weak ? 'weak' : ''}">${d.pct === null ? '–' : d.pct + '%'}</span><div class="b ${d.weak ? 'weak' : ''}" style="height:${d.pct === null ? 4 : Math.max(4, Math.round((d.pct / maxPct) * 110))}px"></div></div>`).join('');
  const logHtml = k.log.length ? k.log.map((l) => `<div class="logrow"><span class="who ${l.who === 'Dad' ? 'dad' : ''}">${esc(l.who)}</span><div class="grow"><b class="small">${esc(l.what)}</b><div class="muted xs">${l.when}</div></div><span class="lpts ${l.pts.startsWith('+') ? 'pos' : l.pts.startsWith('−') ? 'neg' : ''}">${l.pts}</span></div>`).join('') : '<p class="muted">Nothing logged yet.</p>';
  return `${parentTop()}<div><h1>Dashboard</h1><p class="muted">${monthName(today())} ${today().slice(0, 4)}</p></div>${kidTabs('db-tab')}
    <section class="card"><h2>Points this month</h2>
      <div class="between"><span class="bignum">${k.earned}</span><span class="muted">of ${k.possible} possible · ${k.rate}%</span></div>
      <div class="progress purple"><div style="width:${k.rate}%"></div></div>
      <div class="stat3"><div class="bad"><b>−${k.missed}</b><span>Missed</span></div><div class="bad"><b>−${k.rejected}</b><span>Not approved</span></div><div class="bad"><b>−${k.behaviorPts}</b><span>Behavior</span></div></div>
      <div class="between line"><span>Good-behavior bonus</span><b class="pos">+${k.bonus}</b></div>
      <div class="between line"><span>Net this month</span><b>${signed(k.net)}</b></div>
      <div class="between line"><span>Saved balance</span><b>${k.balance} points</b></div></section>
    <section class="card"><h2>Rewards</h2><div class="stat3"><div><b>${k.levels}</b><span>Levels reached</span></div><div><b>${k.redeemed}</b><span>Redeemed this month</span></div><div><b>${k.allTime}</b><span>All-time</span></div></div></section>
    <section class="card"><h2>Consequences and behavior</h2><div class="stat3"><div><b>${k.cons}</b><span>Consequences</span></div><div><b>${k.avg}</b><span>Avg. days each</span></div><div><b>${k.consDays}</b><span>Days total</span></div></div>
      <div class="between line"><span>Behavior incidents</span><span><b>${k.incidents}</b> <span class="muted">(${k.incidents === k.lastIncidents ? 'same as last month' : `${k.incidents < k.lastIncidents ? 'down' : 'up'} from ${k.lastIncidents}`})</span></span></div></section>
    <section class="card"><h2>Completion by weekday</h2><div class="bars">${bars}</div><div class="barlabels">${DAY_LETTERS.map((l) => `<span>${l}</span>`).join('')}</div>
      <p class="muted">${k.weakest ? `Weakest day: ${k.weakest}. Consider an extra reminder.` : (k.even ? 'Every day of the week is even so far.' : 'Not enough signed-off days yet this month.')}</p></section>
    <section class="card"><h2>Most-missed chores</h2>${k.top.length ? k.top.map((m) => `<div class="between line"><span>${esc(m.name)}</span><b>${m.n} time${m.n > 1 ? 's' : ''}</b></div>`).join('') : `<p class="muted">Nothing missed yet this month.</p>`}</section>
    <section class="card"><h2>Activity log</h2>${logHtml}<p class="muted">Every sign-off, approval, point change and edit is recorded with the parent who made it.</p></section>`;
}

// ---------------------------------------------------------------- loaders
async function openKid() {
  S.kv = null; go('kid');
  const kidId = S.kidId; const d = today();
  const [prev, ents, rows, led] = await Promise.all([
    previousDay(kidId),
    q(sb.from('chore_entries').select('*').eq('kid_id', kidId).eq('day', d)),
    q(sb.from('days').select('*').eq('kid_id', kidId).eq('day', d)),
    ledger(kidId),
  ]);
  await loadExtras();
  S.kv = { day: d, due: dueChores(kidId, d), entries: Object.fromEntries(ents.map((e) => [e.chore_id, e])), blocked: !!prev && !prev.confirmed,
    confirmed: rows[0]?.status === 'confirmed', confirmedBy: rows[0]?.confirmed_by, balance: sum(led) };
  render();
}
async function openKidRewards() {
  S.kr = { confirm: null, data: null }; go('kidrewards');
  const kidId = S.kidId;
  const [led] = await Promise.all([ledger(kidId), loadExtras()]);
  const balance = sum(led); const month = today().slice(0, 7);
  const m = led.filter((r) => r.day.slice(0, 7) === month);
  const k = (kinds) => sum(m.filter((r) => kinds.includes(r.kind)));
  const net = sum(m);
  // corrections fold into the chore box so every box adds up to "This month"
  const mm = { approved: k(['chore_approved', 'correction']), lost: k(['chore_rejected', 'chore_missed']), behavior: k(['behavior']), bonus: k(['bonus']), rewards: k(['reward']), net, earlier: balance - net };
  const notes = m.filter((r) => r.kind === 'behavior' || r.kind === 'bonus').sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    .map((r) => ({ good: r.kind === 'bonus', note: r.note || (r.kind === 'bonus' ? 'Good behavior' : 'Behavior'), amount: r.amount, day: r.day }));
  // back-to-zero: lowest point since the balance was last at or above zero
  let run = 0; let low = 0;
  led.forEach((r) => { run += r.amount; if (run >= 0) low = 0; else if (run < low) low = run; });
  const weekAgo = addDays(today(), -6);
  const w = led.filter((r) => r.day >= weekAgo);
  const wk = (kinds) => sum(w.filter((r) => kinds.includes(r.kind)));
  const before = balance - sum(w);
  const why = [['Chores approved', wk(['chore_approved'])], ['Chores missed or not approved', wk(['chore_missed', 'chore_rejected'])], ['Behavior', wk(['behavior'])],
    ['Good-behavior bonus', wk(['bonus'])], ['Rewards used', wk(['reward'])], ['Corrections', wk(['correction'])], ['Saved from before', before]].filter((x) => x[1] !== 0);
  S.kr.data = { balance, month: mm, notes, backTotal: Math.abs(low), backFilled: Math.abs(low) - Math.abs(Math.min(0, balance)), why };
  render();
}
async function openSignoff(day, keepDraft) {
  S.so = null; go('signoff');
  const kidId = S.tab;
  const pending = await unconfirmedDays(kidId);
  const d = day || pending[0] || today();
  const [ents, rows, lastRows] = await Promise.all([
    q(sb.from('chore_entries').select('*').eq('kid_id', kidId).eq('day', d)),
    q(sb.from('days').select('*').eq('kid_id', kidId).eq('day', d)),
    q(sb.from('days').select('*').eq('kid_id', kidId).eq('status', 'confirmed').lt('day', d).order('day', { ascending: false }).limit(1)),
  ]);
  const entries = Object.fromEntries(ents.map((e) => [e.chore_id, e]));
  const due = dueChores(kidId, d);
  const draft = {};
  due.list.forEach((c) => {
    const st = statusOf(entries[c.id]); const kept = keepDraft?.[c.id];
    draft[c.id] = st === 'skipped' ? 'skipped' : (kept && kept !== 'skipped' ? kept : (st === 'checked' ? 'approved' : st));
  });
  S.so = { day: d, due, entries, pending, draft, confirmed: rows[0]?.status === 'confirmed', confirmedBy: rows[0]?.confirmed_by, confirmedAt: rows[0]?.confirmed_at,
    lastNight: lastRows[0] && lastRows[0].day === addDays(d, -1) ? lastRows[0] : null, correcting: false, skipOpen: null };
  render();
}
async function openTools() { go('tools'); await Promise.all([loadExtras(), checkPush()]); render(); }
async function openRewards() {
  S.rv = null; go('rewards');
  await loadExtras();
  const bals = {};
  for (const k of S.kids) bals[k.id] = sum(await ledger(k.id));
  S.rv = { balances: bals }; render();
}
async function openFamily() { go('family'); await loadExtras(); render(); }
const REM_LABEL = { morning: 'Morning reminder', lastcall: 'Last call', signoff: 'Sign-off reminder', unconfirmed: 'Yesterday not confirmed', requests: 'New reward requests' };
async function openDashboard() {
  S.dash = null; go('dashboard');
  const kidId = S.tab; const t = today(); const month = t.slice(0, 7);
  const first = `${month}-01`;
  const lastMonthStart = addDays(first, -1).slice(0, 7);
  const [led, dayRows, ents, logs] = await Promise.all([
    ledger(kidId),
    q(sb.from('days').select('*').eq('kid_id', kidId).eq('status', 'confirmed').gte('day', first)),
    q(sb.from('chore_entries').select('*').eq('kid_id', kidId).gte('day', first)),
    q(sb.from('activity_log').select('*').or(`kid_id.eq.${kidId},kid_id.is.null`).order('created_at', { ascending: false }).limit(40)),
  ]);
  await loadExtras();
  const m = led.filter((r) => r.day.slice(0, 7) === month);
  const lm = led.filter((r) => r.day.slice(0, 7) === lastMonthStart);
  const k = (rows, kinds) => sum(rows.filter((r) => kinds.includes(r.kind)));
  const byDay = {}; ents.forEach((e) => { (byDay[e.day] ||= {})[e.chore_id] = e; });
  let earned = 0; let possible = 0; let missedN = 0; let rejectedN = 0;
  const wd = Array.from({ length: 7 }, () => ({ a: 0, p: 0 }));
  const missCount = {};
  dayRows.forEach((dr) => {
    const due = dueChores(kidId, dr.day);
    due.list.forEach((c) => {
      const st = statusOf(byDay[dr.day]?.[c.id]);
      if (st === 'skipped') return;
      possible++; wd[weekday(dr.day) - 1].p++;
      if (st === 'approved' || st === 'checked') { earned++; wd[weekday(dr.day) - 1].a++; }
      else { if (st === 'rejected') rejectedN++; else missedN++; missCount[c.name] = (missCount[c.name] || 0) + 1; }
    });
  });
  const days = wd.map((x) => ({ pct: x.p ? Math.round((x.a / x.p) * 100) : null }));
  const vals = days.filter((d) => d.pct !== null).map((d) => d.pct);
  const min = vals.length >= 2 && Math.min(...vals) < Math.max(...vals) ? Math.min(...vals) : null;
  days.forEach((d) => { d.weak = min !== null && d.pct === min; });
  const balance = sum(led);
  const list = S.rewards.filter((w) => w.kid_id === kidId);
  const reqs = S.requests.filter((r) => r.kid_id === kidId && r.status === 'approved');
  const allTimeRows = await q(sb.from('reward_requests').select('id').eq('kid_id', kidId).eq('status', 'approved'));
  const cons = S.cons.filter((c) => c.kid_id === kidId && dayOf(c.starts_at).slice(0, 7) === month);
  const durs = cons.map((c) => (new Date(c.ended_early_at || c.ends_at) - new Date(c.starts_at)) / 86400000);
  const totalDays = durs.reduce((a, b) => a + b, 0);
  const ptsOf = (l) => { const d = l.details || {}; const n = d.pts ?? d.total ?? d.delta; return typeof n === 'number' ? signed(n) || '0' : '—'; };
  S.dash = {
    earned, possible, rate: possible ? Math.round((earned / possible) * 100) : 0, missed: missedN * 2, rejected: rejectedN * 2,
    behaviorPts: Math.abs(k(m, ['behavior'])), bonus: k(m, ['bonus']), net: sum(m), balance,
    levels: `${list.filter((w) => balance >= w.cost).length} of ${list.length}`, redeemed: reqs.filter((r) => dayOf(r.decided_at || r.requested_at).slice(0, 7) === month).length, allTime: allTimeRows.length,
    cons: cons.length, avg: cons.length ? (totalDays / cons.length).toFixed(1) : '0', consDays: Math.round(totalDays),
    incidents: m.filter((r) => r.kind === 'behavior').length, lastIncidents: lm.filter((r) => r.kind === 'behavior').length,
    days, weakest: min !== null ? DAY_FULL[days.findIndex((d) => d.weak)] : '',
    even: vals.length >= 2 && min === null,
    top: Object.entries(missCount).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, n]) => ({ name, n })),
    log: logs.map((l) => ({ who: l.details?.by || parentName(l.actor), what: (ACTIONS[l.action] || (() => l.action))(l.details || {}), when: fmtStamp(l.created_at), pts: ptsOf(l) })),
  };
  render();
}
const ACTIONS = {
  signed_off: (d) => `Signed off ${d.day ? fmtShort(d.day) : 'the day'}`,
  corrected_day: (d) => `Corrected ${d.day ? fmtShort(d.day) : 'a day'}`,
  skipped_chore: (d) => `Skipped "${d.chore}" · ${d.reason}`,
  unskipped_chore: (d) => `Undid skip of "${d.chore}"`,
  set_picture_pin: (d) => `Set a new picture PIN${d.kid ? ` for ${d.kid}` : ''}`,
  changed_parent_pin: () => 'Changed their parent PIN',
  changed_password: () => 'Changed their sign-in password',
  added_special_day: (d) => `Added ${d.kind === 'excused' ? 'excused' : 'no-school'} day(s) ${fmtShort(d.start)}${d.end !== d.start ? ` to ${fmtShort(d.end)}` : ''}`,
  removed_special_day: (d) => `Removed special day(s) ${fmtShort(d.start)}`,
  set_tracking_start: (d) => `Points start counting on ${d.date ? fmtShort(d.date) : ''}`,
  added_chore: (d) => `Added chore "${d.chore}" (starts ${d.starts ? fmtShort(d.starts) : ''})`,
  edited_chore: (d) => `Edited chore "${d.chore}"${d.changes ? ` · ${d.changes}` : ''}`,
  removed_chore: (d) => `Removed chore "${d.chore}" (last day ${d.last ? fmtShort(d.last) : ''})`,
  behavior: (d) => `Behavior: ${d.note}`,
  bonus: (d) => `Good behavior: ${d.note}`,
  started_consequence: (d) => `Started ${d.what} · ${d.duration}`,
  ended_consequence: (d) => `Ended ${d.what} early`,
  requested_reward: (d) => `Asked for reward: ${d.reward}`,
  approved_reward: (d) => `Approved reward: ${d.reward}`,
  declined_reward: (d) => `Said not now: ${d.reward}`,
  added_reward: (d) => `Added reward "${d.reward}" (${d.cost} points)`,
  edited_reward: (d) => `Edited reward "${d.reward}"${d.changes ? ` · ${d.changes}` : ''}`,
  removed_reward: (d) => `Removed reward "${d.reward}"`,
  signed_out_device: (d) => `Signed out ${d.device}`,
  changed_reminder: (d) => `${d.label}${d.kid ? ` (${d.kid})` : ''}: ${d.change}`,
  turned_on_notifications: () => 'Turned on phone notifications',
  turned_off_notifications: () => 'Turned off phone notifications',
  created_notification_keys: () => 'Created phone notification keys',
  changed_lock_time: (d) => `Auto-lock set to ${d.minutes} min on this device`,
};

// ---------------------------------------------------------------- actions
async function signOffDay() {
  const v = S.so; const kidId = S.tab; const uid = S.session.user.id;
  S.busy = true; render();
  try {
    const existing = await q(sb.from('days').select('*').eq('kid_id', kidId).eq('day', v.day));
    if (existing[0]?.status === 'confirmed') { toast(`Already signed off by ${parentName(existing[0].confirmed_by)} at ${fmtTime(existing[0].confirmed_at)}.`); S.busy = false; return openSignoff(v.day); }
    const now = new Date().toISOString();
    if (existing[0]) {
      const upd = await q(sb.from('days').update({ status: 'confirmed', confirmed_by: uid, confirmed_at: now }).eq('kid_id', kidId).eq('day', v.day).eq('status', 'open').select());
      if (!upd.length) { toast('Someone just signed this day off.'); S.busy = false; return openSignoff(v.day); }
    } else {
      const { error } = await sb.from('days').insert({ kid_id: kidId, day: v.day, status: 'confirmed', confirmed_by: uid, confirmed_at: now });
      if (error) { toast('Someone just signed this day off.'); S.busy = false; return openSignoff(v.day); }
    }
    const ups = v.due.list.filter((c) => ['approved', 'rejected'].includes(v.draft[c.id]))
      .map((c) => ({ chore_id: c.id, day: v.day, kid_id: kidId, decision: v.draft[c.id], checked_at: v.entries[c.id]?.checked_at || now }));
    if (ups.length) await q(sb.from('chore_entries').upsert(ups, { onConflict: 'chore_id,day' }));
    const t = tally(v.due.list, v.draft);
    const add = [];
    if (t.approved) add.push({ kid_id: kidId, day: v.day, amount: t.approved, kind: 'chore_approved', note: `${t.approved} approved`, created_by: uid });
    if (t.rejected) add.push({ kid_id: kidId, day: v.day, amount: -2 * t.rejected, kind: 'chore_rejected', note: `${t.rejected} not approved`, created_by: uid });
    if (t.missed) add.push({ kid_id: kidId, day: v.day, amount: -2 * t.missed, kind: 'chore_missed', note: `${t.missed} not done`, created_by: uid });
    if (add.length) await q(sb.from('points').insert(add));
    await log(kidId, 'signed_off', { day: v.day, total: t.total, approved: t.approved, rejected: t.rejected, missed: t.missed, skipped: t.skipped });
    toast(`${kidById(kidId).name}'s day is signed off (${signed(t.total) || '0'}).`);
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
    const led = await q(sb.from('points').select('amount,kind').eq('kid_id', kidId).eq('day', v.day));
    const oldTotal = led.filter((r) => r.kind.startsWith('chore_') || r.kind === 'correction').reduce((a, r) => a + r.amount, 0);
    const delta = tally(v.due.list, v.draft).total - oldTotal;
    const now = new Date().toISOString();
    const ups = v.due.list.map((c) => {
      const st = v.draft[c.id]; const e = v.entries[c.id] || {};
      return { chore_id: c.id, day: v.day, kid_id: kidId,
        decision: ['approved', 'rejected'].includes(st) ? st : null,
        checked_at: st === 'missed' || st === 'skipped' ? (st === 'skipped' ? e.checked_at || null : null) : (e.checked_at || now),
        skipped_reason: st === 'skipped' ? (e.skipped_reason || 'Changed by a parent') : null,
        skipped_by: st === 'skipped' ? (e.skipped_by || uid) : null };
    });
    await q(sb.from('chore_entries').upsert(ups, { onConflict: 'chore_id,day' }));
    if (delta) await q(sb.from('points').insert({ kid_id: kidId, day: v.day, amount: delta, kind: 'correction', note: 'Corrected sign-off', created_by: uid }));
    const changed = Object.keys(after).filter((k) => after[k] !== before[k]);
    await log(kidId, 'corrected_day', { day: v.day, delta, pts: delta, before: Object.fromEntries(changed.map((k) => [k, before[k]])), after: Object.fromEntries(changed.map((k) => [k, after[k]])) });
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
  if (p.stage === 'set2') {
    if (pin !== p.first) { S.pin = { ...p, buf: '', stage: 'set1', first: '', error: "Those didn't match. Try again." }; return render(); }
    const hash = await parentPinHash(S.me.user_id, pin);
    await q(sb.from('parents').update({ pin_hash: hash }).eq('user_id', S.me.user_id));
    S.me.pin_hash = hash; S.parents.find((x) => x.user_id === S.me.user_id).pin_hash = hash;
    S.pin = emptyPin();
    if (S.mode === 'family') { S.unlocked = null; S.pics = { buf: [], kidId: null, error: '' }; return go('picker'); }
    S.unlocked = { id: S.me.user_id, name: S.me.display_name }; touch();
    return openSignoff();
  }
  if (p.stage === 'unlock') {
    const who = S.parents.find((x) => x.user_id === p.who);
    if ((await parentPinHash(who.user_id, pin)) !== who.pin_hash) { S.pin = { ...p, buf: '', error: 'That PIN is not right.' }; return render(); }
    S.unlocked = { id: who.user_id, name: who.display_name }; touch();
    S.pin = emptyPin();
    return openSignoff();
  }
}
async function handlePics() {
  const p = S.pics; const kid = kidById(p.kidId);
  if ((await kidPicHash(kid.id, p.buf)) === kid.picture_pin_hash) { S.kidId = kid.id; S.pics = { buf: [], kidId: null, error: '' }; return openKid(); }
  S.pics = { ...p, buf: [], error: 'Not quite. Try again!' }; render();
}
async function handleFamPin() {
  const F = S.fam; const pin = F.pinBuf;
  if (F.pinStage === 'cur') {
    const ok = (await parentPinHash(S.me.user_id, pin)) === S.me.pin_hash;
    Object.assign(F, ok ? { pinStage: 'new', pinBuf: '', pinErr: '' } : { pinBuf: '', pinErr: 'That PIN is not right.' });
  } else if (F.pinStage === 'new') Object.assign(F, { pinStage: 'conf', pinFirst: pin, pinBuf: '', pinErr: '' });
  else if (F.pinStage === 'conf') {
    if (pin !== F.pinFirst) Object.assign(F, { pinStage: 'new', pinBuf: '', pinFirst: '', pinErr: "Those didn't match. Choose the new PIN again." });
    else {
      const hash = await parentPinHash(S.me.user_id, pin);
      await q(sb.from('parents').update({ pin_hash: hash }).eq('user_id', S.me.user_id));
      S.me.pin_hash = hash; S.parents.find((x) => x.user_id === S.me.user_id).pin_hash = hash;
      await log(null, 'changed_parent_pin', {}, S.me.display_name);
      Object.assign(F, { pinStage: null, pinBuf: '', pinFirst: '', pinErr: '', pinDone: true });
    }
  }
  render();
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
    S.session = data.session; S.freshSignIn = true; S.signedOutBy = ''; await start();
  },
  async 'change-password'() {
    const a = document.getElementById('pw1').value; const b = document.getElementById('pw2').value;
    if (a.length < 10) return toast('Use at least 10 characters.');
    if (a !== b) return toast("The two passwords don't match.");
    const { error } = await sb.auth.updateUser({ password: a });
    if (error) return toast(`Couldn't change it: ${error.message}`);
    await log(null, 'changed_password', {}, S.me.display_name);
    document.getElementById('pw1').value = ''; document.getElementById('pw2').value = '';
    toast('Sign-in password changed.');
  },
  async signout() { await sb.auth.signOut({ scope: 'local' }); localStorage.removeItem('ik-mode'); Object.assign(S, { session: null, me: null, unlocked: null, mode: null }); go('signin'); },
  'set-mode'(el) { S.mode = el.dataset.m; localStorage.setItem('ik-mode', S.mode); S.unlocked = null; start(); },
  async 'pin-key'(el) {
    if (S.pin.buf.length >= 4) return;
    S.pin.buf += el.dataset.k; S.pin.error = ''; render();
    if (S.pin.buf.length === 4) await handlePin();
  },
  'pin-back'() { S.pin.buf = S.pin.buf.slice(0, -1); render(); },
  'unlock-who'(el) { S.pin = { ...emptyPin(), stage: 'unlock', who: el.dataset.id }; render(); },
  'parent-unlock'() {
    if (S.unlocked) return openSignoff();
    S.pin = { ...emptyPin(), stage: 'unlock', who: S.mode === 'family' ? null : S.me.user_id }; go('unlock');
  },
  'to-kids'() {
    S.kidId = null;
    if (S.mode === 'family') { S.unlocked = null; S.pin = emptyPin(); S.pics = { buf: [], kidId: null, error: '' }; return go('picker'); }
    S.pin = { ...emptyPin(), stage: 'unlock', who: S.me.user_id }; go('unlock');
  },
  'pick-kid'(el) { S.pics = { buf: [], kidId: el.dataset.id, error: '' }; render(); },
  'pics-reset'() { S.pics.buf = []; S.pics.error = ''; render(); },
  async pic(el) {
    if (S.pics.buf.length >= 3) return;
    S.pics.buf.push(Number(el.dataset.i)); S.pics.error = ''; render();
    if (S.pics.buf.length === 3) await handlePics();
  },
  'kid-nav'(el) { return el.dataset.r === 'kid' ? openKid() : openKidRewards(); },
  'kid-refresh'() { openKid(); },
  async toggle(el) {
    const v = S.kv; if (!v || v.confirmed || v.blocked) return;
    const id = el.dataset.id; const e = v.entries[id]; const checked = !e?.checked_at;
    const row = { chore_id: id, day: v.day, kid_id: S.kidId, checked_at: checked ? new Date().toISOString() : null };
    v.entries[id] = { ...(e || {}), ...row }; render();
    try {
      const ex = await q(sb.from('days').select('status').eq('kid_id', S.kidId).eq('day', v.day));
      if (ex[0]?.status === 'confirmed') { toast('Today was already signed off.'); return openKid(); }
      await q(sb.from('chore_entries').upsert(row, { onConflict: 'chore_id,day' }));
    } catch (err) { fail(err); openKid(); }
  },
  'kr-ask'(el) { S.kr.confirm = el.dataset.id; render(); window.scrollTo(0, 0); },
  'kr-no'() { S.kr.confirm = null; render(); },
  async 'kr-yes'(el) {
    const kid = kidById(S.kidId); const w = S.rewards.find((x) => x.id === el.dataset.id);
    if (activeCons(kid.id).length) return toast('Rewards are paused right now.');
    if (S.kr.data.balance - held(kid.id) < w.cost) return toast('Not enough points yet.');
    S.busy = true; render();
    try {
      await q(sb.from('reward_requests').insert({ kid_id: kid.id, reward_id: w.id, reward_name: w.name, cost: w.cost }));
      await log(kid.id, 'requested_reward', { reward: w.name, cost: w.cost }, kid.name);
      S.kr.confirm = null; await loadExtras(); toast('Sent to Mom and Dad!');
    } catch (e) { fail(e); } finally { S.busy = false; render(); }
  },
  nav(el) {
    const r = el.dataset.r; S.ce = null; S.re = null;
    if (r === 'signoff') return openSignoff();
    if (r === 'tools') return openTools();
    if (r === 'dashboard') return openDashboard();
    if (r === 'rewards') return openRewards();
    if (r === 'family') { S.fam = { pinStage: null, pinBuf: '', pinFirst: '', pinErr: '', pinDone: false, picKid: null, picBuf: [] }; return openFamily(); }
    S.ceAdd = null; go(r);
  },
  'back-tools'() { S.ce = null; S.re = null; openTools(); },
  'so-tab'(el) { S.tab = el.dataset.id; openSignoff(); },
  't-tab'(el) { S.tab = el.dataset.id; Object.assign(S.tools, { bad: '', good: '', why: '' }); render(); },
  'ch-tab'(el) { S.tab = el.dataset.id; S.ce = null; S.ceAdd = null; render(); },
  'rw-tab'(el) { S.tab = el.dataset.id; S.re = null; render(); },
  'db-tab'(el) { S.tab = el.dataset.id; openDashboard(); },
  'so-day'(el) { openSignoff(el.dataset.d); },
  decide(el) { S.so.draft[el.dataset.id] = el.dataset.v; render(); },
  'skip-open'(el) { S.so.skipOpen = el.dataset.id; render(); },
  'skip-close'() { S.so.skipOpen = null; render(); },
  async skip(el) { await setSkip(el.dataset.id, el.dataset.r); },
  async unskip(el) { await setSkip(el.dataset.id, null); },
  'sign-off'() { signOffDay(); },
  'start-fix'() { S.so.correcting = true; render(); },
  'cancel-fix'() { openSignoff(S.so.day); },
  'save-fix'() { saveCorrection(); },

  // tools
  't-bonus'(el) { S.tools.bonus = Number(el.dataset.n); render(); },
  't-dur'(el) { S.tools.dur = Number(el.dataset.n); render(); },
  async 't-behavior'() {
    const note = (S.tools.bad || '').trim(); if (!note) return toast('Add a short description first.');
    const kid = kidById(S.tab);
    await q(sb.from('points').insert({ kid_id: kid.id, day: today(), amount: -3, kind: 'behavior', note, created_by: S.session.user.id }));
    await log(kid.id, 'behavior', { note, pts: -3 });
    S.tools.bad = ''; render(); toast(`Logged for ${kid.name} (−3).`);
  },
  async 't-give'() {
    const note = (S.tools.good || '').trim(); if (!note) return toast('Add what they did first.');
    const kid = kidById(S.tab); const n = S.tools.bonus;
    await q(sb.from('points').insert({ kid_id: kid.id, day: today(), amount: n, kind: 'bonus', note, created_by: S.session.user.id }));
    await log(kid.id, 'bonus', { note, pts: n });
    S.tools.good = ''; render(); toast(`+${n} for ${kid.name}!`);
  },
  async 't-cons'() {
    const T = S.tools; const kid = kidById(S.tab);
    const what = T.what === 'Add your own…' ? (T.custom || '').trim() : T.what;
    if (!what) return toast("Type what's paused first.");
    const reason = (T.why || '').trim();
    const ends = new Date(Date.now() + T.dur * 86400000).toISOString();
    const duration = T.dur === 7 ? '1 week' : `${T.dur} day${T.dur > 1 ? 's' : ''}`;
    await q(sb.from('consequences').insert({ kid_id: kid.id, what, reason: reason || null, ends_at: ends, created_by: S.session.user.id }));
    await log(kid.id, 'started_consequence', { what, duration, reason });
    await loadExtras(); T.why = ''; T.custom = '';
    toast(`${what} started for ${kid.name}. Ends ${fmtEndsShort(ends)}.`); render();
  },
  async 't-end'(el) {
    const c = S.cons.find((x) => x.id === el.dataset.id);
    if (!el.dataset.armed) { el.dataset.armed = '1'; el.textContent = 'Tap again to end'; setTimeout(() => { delete el.dataset.armed; el.textContent = 'End early'; }, 3500); return; }
    await q(sb.from('consequences').update({ ended_early_at: new Date().toISOString(), ended_by: S.session.user.id }).eq('id', c.id));
    await log(c.kid_id, 'ended_consequence', { what: c.what });
    await loadExtras(); toast(`${c.what} ended early.`); render();
  },
  'sp-kind'(el) { S.tools.special.kind = el.dataset.k; render(); },
  'sp-who'(el) { S.tools.special.who = el.dataset.w; render(); },
  async 'special-add'() {
    const sp = S.tools.special; const kid = kidById(S.tab);
    if (!sp.start) return toast('Pick the first day.');
    const end = sp.end || sp.start;
    if (end < sp.start) return toast('The last day is before the first day.');
    const kidId = sp.who === 'both' ? null : kid.id;
    const row = await q(sb.from('special_days').insert({ kid_id: kidId, kind: sp.kind, start_date: sp.start, end_date: end, note: sp.note || null, created_by: S.session.user.id }).select());
    S.specials.push(row[0]); S.specials.sort((a, b) => a.start_date.localeCompare(b.start_date));
    await log(kidId, 'added_special_day', { kind: sp.kind, start: sp.start, end, note: sp.note });
    S.tools.special = { ...sp, start: '', end: '', note: '' };
    toast('Special day added.'); render();
  },
  async 'special-del'(el) {
    const s = S.specials.find((x) => x.id === el.dataset.id);
    if (!el.dataset.armed) { el.dataset.armed = '1'; el.textContent = 'Tap again'; setTimeout(() => { delete el.dataset.armed; el.textContent = 'Remove'; }, 3000); return; }
    await q(sb.from('special_days').delete().eq('id', s.id));
    S.specials = S.specials.filter((x) => x.id !== s.id);
    await log(s.kid_id, 'removed_special_day', { start: s.start_date, end: s.end_date }); render();
  },
  async 'set-start'() {
    const d = document.getElementById('start-date').value; if (!d) return;
    const cur = trackStart();
    if (d > cur) { await q(sb.from('chores').update({ starts_on: d }).lt('starts_on', d)); S.chores.forEach((c) => { if (c.starts_on < d) c.starts_on = d; }); }
    else { await q(sb.from('chores').update({ starts_on: d }).eq('starts_on', cur)); S.chores.forEach((c) => { if (c.starts_on === cur) c.starts_on = d; }); }
    await log(null, 'set_tracking_start', { date: d });
    toast(`Points start counting on ${fmtShort(d)}.`); render();
  },

  // chores
  'ce-edit'(el) { const c = S.chores.find((x) => x.id === el.dataset.id); S.ce = { id: c.id, name: c.name, frequency: c.frequency, weekdays: [...(c.weekdays || [])], once_date: c.once_date || '', icon: c.icon || 'star' }; render(); },
  'ce-cancel'() { S.ce = null; render(); },
  'ce-freq'(el) { const t = editTarget(el); t.frequency = el.dataset.v; render(); },
  'ce-day'(el) { const t = editTarget(el); const d = Number(el.dataset.d); t.weekdays = t.weekdays.includes(d) ? t.weekdays.filter((x) => x !== d) : [...t.weekdays, d].sort(); render(); },
  'ce-icon'(el) { editTarget(el).icon = el.dataset.v; render(); },
  async 'ce-add'() {
    const ce = S.ceAdd; const row = choreRow(ce); if (!row) return;
    const sort = Math.max(0, ...S.chores.filter((c) => c.kid_id === S.tab).map((c) => c.sort)) + 1;
    const starts = addDays(today(), 1);
    const added = await q(sb.from('chores').insert({ ...row, kid_id: S.tab, sort, starts_on: starts }).select());
    S.chores.push(added[0]);
    await log(S.tab, 'added_chore', { chore: row.name, schedule: scheduleText(added[0]), starts });
    S.ceAdd = null; toast(`"${row.name}" added. It starts tomorrow.`); render();
  },
  async 'ce-save'() {
    const ce = S.ce; const row = choreRow(ce); if (!row) return;
    const old = S.chores.find((c) => c.id === ce.id); const t = today();
    const changes = [];
    if (old.name !== row.name) changes.push(`renamed from "${old.name}"`);
    if (scheduleText(old) !== scheduleText({ ...old, ...row })) changes.push(`${scheduleText(old)} → ${scheduleText({ ...old, ...row })}`);
    if ((old.icon || 'star') !== row.icon) changes.push('new picture');
    if (!changes.length) { S.ce = null; return render(); }
    S.busy = true; render();
    try {
      if (old.starts_on > t) { await q(sb.from('chores').update(row).eq('id', old.id)); Object.assign(old, row); }
      else {
        const starts = addDays(t, 1);
        const added = await q(sb.from('chores').insert({ ...row, kid_id: old.kid_id, sort: old.sort, starts_on: starts }).select());
        await q(sb.from('chores').update({ ends_on: t, replaced_by: added[0].id }).eq('id', old.id));
        Object.assign(old, { ends_on: t, replaced_by: added[0].id }); S.chores.push(added[0]);
      }
      await log(old.kid_id, 'edited_chore', { chore: row.name, changes: changes.join('; ') });
      S.ce = null; toast('Saved. The change starts tomorrow.');
    } catch (e) { fail(e); } finally { S.busy = false; render(); }
  },
  async 'ce-remove'(el) {
    const c = S.chores.find((x) => x.id === el.dataset.id);
    if (!el.dataset.armed) { el.dataset.armed = '1'; el.classList.add('armed'); toast(`Tap the trash again to remove "${c.name}" after today.`); setTimeout(() => { delete el.dataset.armed; el.classList.remove('armed'); }, 4000); return; }
    const t = today();
    if (c.starts_on > t) { await q(sb.from('chores').update({ active: false }).eq('id', c.id)); S.chores = S.chores.filter((x) => x.id !== c.id); }
    else { await q(sb.from('chores').update({ ends_on: t }).eq('id', c.id)); c.ends_on = t; }
    await log(c.kid_id, 'removed_chore', { chore: c.name, last: t });
    S.ce = null; toast(`"${c.name}" stops after today. Its history stays.`); render();
  },

  // rewards (parent)
  'ra-often'(el) { S.ra.frequency = el.dataset.v; render(); },
  async 'ra-add'() {
    const name = S.ra.name.trim(); const cost = parseInt(S.ra.cost, 10);
    if (!name) return toast('Name the reward first.');
    if (!(cost > 0)) return toast('Enter how many points it costs.');
    const sort = Math.max(0, ...S.rewards.filter((w) => w.kid_id === S.tab).map((w) => w.sort)) + 1;
    const added = await q(sb.from('rewards').insert({ kid_id: S.tab, name, cost, frequency: S.ra.frequency, icon: 'gift', sort }).select());
    S.rewards.push(added[0]);
    await log(S.tab, 'added_reward', { reward: name, cost });
    S.ra = { name: '', cost: '', frequency: 'anytime' }; toast(`"${name}" added.`); render();
  },
  're-edit'(el) { const w = S.rewards.find((x) => x.id === el.dataset.id); S.re = { id: w.id, name: w.name, cost: String(w.cost), frequency: w.frequency }; render(); },
  're-cancel'() { S.re = null; render(); },
  're-often'(el) { S.re.frequency = el.dataset.v; render(); },
  async 're-save'() {
    const e = S.re; const w = S.rewards.find((x) => x.id === e.id);
    const name = e.name.trim(); const cost = parseInt(e.cost, 10);
    if (!name || !(cost > 0)) return toast('Enter a name and a points cost.');
    const changes = [];
    if (w.name !== name) changes.push(`renamed from "${w.name}"`);
    if (w.cost !== cost) changes.push(`${w.cost} → ${cost} points`);
    if (w.frequency !== e.frequency) changes.push(e.frequency === 'monthly' ? 'now once a month' : 'now anytime');
    await q(sb.from('rewards').update({ name, cost, frequency: e.frequency }).eq('id', w.id));
    Object.assign(w, { name, cost, frequency: e.frequency });
    if (changes.length) await log(w.kid_id, 'edited_reward', { reward: name, changes: changes.join('; ') });
    S.re = null; toast('Reward saved.'); render();
  },
  async 're-del'(el) {
    const w = S.rewards.find((x) => x.id === el.dataset.id);
    if (!el.dataset.armed) { el.dataset.armed = '1'; el.classList.add('armed'); toast(`Tap the trash again to remove "${w.name}".`); setTimeout(() => { delete el.dataset.armed; el.classList.remove('armed'); }, 4000); return; }
    await q(sb.from('rewards').update({ active: false }).eq('id', w.id));
    S.rewards = S.rewards.filter((x) => x.id !== w.id);
    await log(w.kid_id, 'removed_reward', { reward: w.name }); toast(`"${w.name}" removed.`); render();
  },
  async 'rq-ok'(el) {
    const r = S.requests.find((x) => x.id === el.dataset.id);
    if (activeCons(r.kid_id).length) return toast('Locked while a consequence is active.');
    const upd = await q(sb.from('reward_requests').update({ status: 'approved', decided_by: S.session.user.id, decided_at: new Date().toISOString() }).eq('id', r.id).eq('status', 'pending').select());
    if (!upd.length) { toast('The other parent already answered this one.'); return openRewards(); }
    await q(sb.from('points').insert({ kid_id: r.kid_id, day: today(), amount: -r.cost, kind: 'reward', note: r.reward_name, created_by: S.session.user.id }));
    await log(r.kid_id, 'approved_reward', { reward: r.reward_name, pts: -r.cost });
    toast(`Approved: ${r.reward_name}.`); openRewards();
  },
  async 'rq-no'(el) {
    const r = S.requests.find((x) => x.id === el.dataset.id);
    const upd = await q(sb.from('reward_requests').update({ status: 'declined', decided_by: S.session.user.id, decided_at: new Date().toISOString() }).eq('id', r.id).eq('status', 'pending').select());
    if (!upd.length) { toast('The other parent already answered this one.'); return openRewards(); }
    await log(r.kid_id, 'declined_reward', { reward: r.reward_name });
    toast(`Not now. ${kidById(r.kid_id).name} gets the ${r.cost} points back.`); openRewards();
  },

  // reminders
  async 'rem-toggle'(el) {
    const r = S.rem.find((x) => x.key === el.dataset.k); const on = !r.enabled;
    await q(sb.from('reminder_settings').update({ enabled: on, updated_at: new Date().toISOString(), updated_by: S.session.user.id }).eq('key', r.key));
    r.enabled = on;
    await log(r.kid_id, 'changed_reminder', { label: REM_LABEL[r.kind], kid: r.kid_id ? kidById(r.kid_id)?.name : '', change: on ? 'turned on' : 'turned off' });
    render();
  },
  async 'push-on'() {
    S.busy = true; render();
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { S.push = perm === 'denied' ? 'denied' : 'off'; return; }
      const reg = await navigator.serviceWorker.ready;
      const old = await reg.pushManager.getSubscription(); if (old) await old.unsubscribe();
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64url(S.appset.vapid_public_key.value) });
      const j = sub.toJSON();
      await q(sb.from('push_subscriptions').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, device_id: S.deviceId, user_id: S.session.user.id }, { onConflict: 'endpoint' }));
      await log(null, 'turned_on_notifications', {});
      S.push = 'on'; toast('Notifications are on for this phone.');
    } catch (e) { fail(e); } finally { S.busy = false; render(); }
  },
  async 'push-off'() {
    const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription();
    if (sub) { await q(sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)); await sub.unsubscribe(); }
    await log(null, 'turned_off_notifications', {});
    S.push = 'off'; toast('Notifications are off for this phone.'); render();
  },
  async 'push-test'() {
    const { data, error } = await sb.rpc('ik_test_push', { p_from: actorName() });
    if (error) return toast(`Couldn't send a test: ${error.message}`);
    toast(data > 0 ? `Test sent to ${data} phone${data > 1 ? 's' : ''}. It should arrive within a minute.` : 'No phones have notifications turned on yet.');
  },
  // family & access
  async 'dev-out'(el) {
    const d = S.devices.find((x) => x.id === el.dataset.id);
    if (!el.dataset.armed) { el.dataset.armed = '1'; el.textContent = 'Tap again'; setTimeout(() => { delete el.dataset.armed; el.textContent = 'Sign out'; }, 3500); return; }
    await q(sb.from('devices').update({ signed_out_at: new Date().toISOString(), signed_out_by: S.session.user.id }).eq('id', d.id));
    await log(null, 'signed_out_device', { device: d.label });
    await loadExtras(); toast(`${d.label} is signed out. It will ask for the email and password next time it opens.`); render();
  },
  'fp-start'() { Object.assign(S.fam, { pinStage: 'cur', pinBuf: '', pinErr: '', pinDone: false }); render(); },
  'fp-cancel'() { Object.assign(S.fam, { pinStage: null, pinBuf: '', pinErr: '', pinDone: false }); render(); },
  async 'fp-key'(el) { const F = S.fam; if (F.pinBuf.length >= 4) return; F.pinBuf += el.dataset.k; F.pinErr = ''; render(); if (F.pinBuf.length === 4) await handleFamPin(); },
  'fp-back'() { S.fam.pinBuf = S.fam.pinBuf.slice(0, -1); render(); },
  async 'lock-min'(el) { S.lockMin = Number(el.dataset.n); localStorage.setItem('ik-lock', String(S.lockMin)); await log(null, 'changed_lock_time', { minutes: S.lockMin }); toast(`This device locks after ${S.lockMin} min.`); render(); },
  'kp-open'(el) { S.fam.picKid = S.fam.picKid === el.dataset.id ? null : el.dataset.id; S.fam.picBuf = []; render(); },
  'kp-pic'(el) { if (S.fam.picBuf.length < 3) S.fam.picBuf.push(Number(el.dataset.i)); render(); },
  'kp-clear'() { S.fam.picBuf = []; render(); },
  async 'kp-save'() {
    const k = kidById(S.fam.picKid); if (S.fam.picBuf.length !== 3) return;
    const hash = await kidPicHash(k.id, S.fam.picBuf);
    await q(sb.from('kids').update({ picture_pin_hash: hash }).eq('id', k.id));
    k.picture_pin_hash = hash;
    await log(k.id, 'set_picture_pin', { kid: k.name });
    S.fam.picKid = null; S.fam.picBuf = []; toast(`${k.name}'s picture PIN is saved.`); render();
  },
};
function editTarget(el) { return el.closest('.editbox') ? S.ce : S.ceAdd; }
function choreRow(ce) {
  const name = (ce?.name || '').trim();
  if (!name) { toast('Give the chore a name.'); return null; }
  if (ce.frequency === 'days' && !ce.weekdays.length) { toast('Pick at least one day.'); return null; }
  if (ce.frequency === 'once' && !ce.once_date) { toast('Pick the date.'); return null; }
  return { name, frequency: ce.frequency, weekdays: ce.frequency === 'days' ? ce.weekdays : [], once_date: ce.frequency === 'once' ? ce.once_date : null, icon: ce.icon || 'star' };
}

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-a]'); if (!el || el.tagName === 'SELECT' || el.tagName === 'INPUT' || el.disabled) return;
  const h = handlers[el.dataset.a]; if (!h) return;
  ev.preventDefault();
  Promise.resolve(h(el)).catch((e) => { S.busy = false; fail(e); render(); });
});
function fieldInput(el) {
  const a = el.dataset.a; const f = el.dataset.f;
  if (a === 'sp-field') S.tools.special[f] = el.value;
  if (a === 'ce-field') { const t = editTarget(el); if (t) t[f] = el.value; }
  if (a === 'ra-field') S.ra[f] = el.value;
  if (a === 're-field' && S.re) S.re[f] = el.value;
  if (a === 't-custom') S.tools.custom = el.value;
  if (a === 'tf') S.tools[f] = el.value;
}
document.addEventListener('input', (ev) => fieldInput(ev.target));
document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.dataset.a === 'fix') { S.so.draft[el.dataset.id] = el.value; render(); return; }
  if (el.dataset.a === 't-what') { S.tools.what = el.value; render(); return; }
  if (el.dataset.a === 'rem-time' && el.value) {
    const r = S.rem.find((x) => x.key === el.dataset.k);
    const before = r.at_time;
    if ((before || '').slice(0, 5) === el.value.slice(0, 5)) return;
    q(sb.from('reminder_settings').update({ at_time: el.value, updated_at: new Date().toISOString(), updated_by: S.session.user.id }).eq('key', r.key))
      .then(() => { r.at_time = el.value; toast(`${REM_LABEL[r.kind]} set to ${fmtClock(el.value)}.`); return log(r.kid_id, 'changed_reminder', { label: REM_LABEL[r.kind], kid: r.kid_id ? kidById(r.kid_id)?.name : '', change: `${fmtClock(before)} → ${fmtClock(el.value)}` }); })
      .catch(fail);
    return;
  }
  fieldInput(el);
});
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
    if (!(await registerDevice())) return go('signin');
    if (!S.me.pin_hash) { S.pin = { ...emptyPin(), stage: 'set1', who: S.me.user_id }; return go('pinset'); }
    if (S.mode === 'family') { S.pics = { buf: [], kidId: null, error: '' }; return go('picker'); }
    S.pin = { ...emptyPin(), stage: 'unlock', who: S.me.user_id }; return go('unlock');
  } catch (e) {
    fail(e);
    $app.innerHTML = `${brand()}<section class="card warn"><h1>Can't connect right now</h1><p>Check the internet connection, then try again.</p><p class="muted">${esc(e?.message || '')}</p><button class="btn-primary" onclick="location.reload()">Try again</button></section>`;
  }
}
sb.auth.onAuthStateChange((event, session) => { S.session = session; if (event === 'SIGNED_OUT') S.me = null; });
start();
