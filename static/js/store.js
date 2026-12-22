const KEY = 'komikmusik:v1';

export const DEFAULT_SETTINGS = {
  theme: 'mu-mono', accent: '', motion: true, fontScale: 100, radius: 100, blur: 24,
  gridCols: 3, dockLabels: true, dockStyle: 'float', haptics: true,
  readerWidth: 'full', readerGap: 0, readerBright: 100, autoFullscreen: false, wakeLock: true,
  autoScrollSpeed: 60, showBubble: true, bubbleSize: 'm',
  autoplayNext: true, repeat: 'off', volume: 80, region: 'ID',
  showStrike: true, strikeGoal: 1, adblock: true, lang: 'id', design: 'material', animeBase: '', nativeFs: false,
};

const DEF = {
  settings: DEFAULT_SETTINGS,
  lib: { liked: [], playlists: [], bookmarks: [], history: [], recent: [] },
  strike: { days: {}, seen: {}, best: 0, points: 0, total: 0, music: 0 },
  read: {}, prog: {},
  player: { queue: [], index: 0, shuffle: false, time: 0 },
};

function load() {
  let raw = {};
  try { raw = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch {}
  const out = {};
  for (const k in DEF) out[k] = Array.isArray(DEF[k]) ? (raw[k] || DEF[k]) : { ...DEF[k], ...(raw[k] || {}) };
  return out;
}

export const S = load();
let t;
export function save() {
  clearTimeout(t);
  t = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} }, 150);
}
export function saveNow() { clearTimeout(t); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} }

const bus = new EventTarget();
export const emit = (n, d) => bus.dispatchEvent(new CustomEvent(n, { detail: d }));
export const on = (n, f) => { bus.addEventListener(n, f); return () => bus.removeEventListener(n, f); };

export function setSetting(k, v) { S.settings[k] = v; save(); emit('settings', k); }

export function exportData() { return JSON.stringify({ app: 'komikmusik', v: 1, data: S }, null, 1); }
export function importData(text) {
  const j = JSON.parse(text);
  if (j.app !== 'komikmusik' || !j.data) throw new Error('File bukan backup aplikasi ini');
  localStorage.setItem(KEY, JSON.stringify(j.data));
}
export function resetAll() { localStorage.removeItem(KEY); }

// ------------------------------------------------------------- library
const slim = (t) => ({ id: t.id, title: t.title, artist: t.artist, duration: t.duration, cover: t.cover });
const L = () => S.lib;
const uid = () => Math.random().toString(36).slice(2, 9);

export const isLiked = (id) => L().liked.some((t) => t.id === id);
export function toggleLike(t) {
  const i = L().liked.findIndex((x) => x.id === t.id);
  if (i >= 0) L().liked.splice(i, 1); else L().liked.unshift(slim(t));
  save(); emit('lib'); return i < 0;
}
export function createPlaylist(name, color) {
  const p = { id: uid(), name, color: color || '#7c5cff', tracks: [], created: Date.now() };
  L().playlists.unshift(p); save(); emit('lib'); return p;
}
export const getPlaylist = (id) => L().playlists.find((p) => p.id === id);
export function renamePlaylist(id, name) { const p = getPlaylist(id); if (p) { p.name = name; save(); emit('lib'); } }
export function deletePlaylist(id) { L().playlists = L().playlists.filter((p) => p.id !== id); save(); emit('lib'); }
export function inPlaylist(id, tid) { const p = getPlaylist(id); return !!p && p.tracks.some((t) => t.id === tid); }
export function togglePlaylistTrack(id, t) {
  const p = getPlaylist(id); if (!p) return false;
  const i = p.tracks.findIndex((x) => x.id === t.id);
  if (i >= 0) p.tracks.splice(i, 1); else p.tracks.push(slim(t));
  save(); emit('lib'); return i < 0;
}
export function removeFromPlaylist(id, tid) {
  const p = getPlaylist(id); if (p) { p.tracks = p.tracks.filter((t) => t.id !== tid); save(); emit('lib'); }
}
export const isBookmarked = (param) => L().bookmarks.some((c) => c.param === param);
export function toggleBookmark(c) {
  const i = L().bookmarks.findIndex((x) => x.param === c.param);
  if (i >= 0) L().bookmarks.splice(i, 1);
  else L().bookmarks.unshift({ param: c.param, title: c.title, thumbnail: c.thumbnail });
  save(); emit('lib'); return i < 0;
}
export function pushHistory(e) {
  L().history = [{ ...e, ts: Date.now() }, ...L().history.filter((h) => h.param !== e.param)].slice(0, 60);
  save(); emit('lib');
}
export function pushRecent(q) {
  L().recent = [q, ...L().recent.filter((x) => x !== q)].slice(0, 10); save();
}
export const lastRead = (param) => L().history.find((h) => h.param === param);
export const isRead = (comic, ch) => (S.read[comic] || []).includes(ch);
export function markRead(comic, ch) {
  const a = (S.read[comic] = S.read[comic] || []);
  if (!a.includes(ch)) { a.push(ch); save(); }
}

// ------------------------------------------------------------- strike
const pad = (n) => String(n).padStart(2, '0');
export function dayKey(offset = 0) {
  const d = new Date(); d.setDate(d.getDate() - offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const LEVELS = [
  { min: 0, name: 'Bara', c: ['#7a7a7a', '#b5b5b5', '#999', '#ddd'], scale: 0.85 },
  { min: 1, name: 'Percikan', c: ['#ff6a00', '#ffb347', '#ffd166', '#fff3c4'], scale: 0.95 },
  { min: 3, name: 'Api Menyala', c: ['#ff4500', '#ff9f1c', '#ffd23f', '#fff6c8'], scale: 1.05 },
  { min: 7, name: 'Api Besar', c: ['#e8210c', '#ff6a00', '#ffb400', '#fff0a0'], scale: 1.18 },
  { min: 14, name: 'Membara', c: ['#c2185b', '#ff3d00', '#ff9100', '#ffe082'], scale: 1.3 },
  { min: 30, name: 'Api Biru', c: ['#1d4ed8', '#38bdf8', '#7dd3fc', '#e0f7ff'], scale: 1.42 },
  { min: 100, name: 'Legenda', c: ['#7c3aed', '#f43f5e', '#fbbf24', '#ffffff'], scale: 1.6 },
];

export function streakInfo() {
  const goalNow = S.settings.strikeGoal;
  const q = (k) => { const d = S.strike.days[k]; return !!d && d.n >= d.g; };
  const today = S.strike.days[dayKey()] || { n: 0, g: goalNow };
  const done = today.n >= today.g;
  let d = done ? 0 : 1, streak = 0;
  while (q(dayKey(d))) { streak++; d++; }
  let li = 0;
  LEVELS.forEach((l, i) => { if (streak >= l.min) li = i; });
  if (!done && streak === 0) li = 0;
  return { streak, todayCount: today.n, goal: today.g, done, level: li, lv: LEVELS[li], next: LEVELS[li + 1] || null };
}

export function recordRead(comic, chapter) {
  const st = S.strike, today = dayKey(), key = comic + '/' + chapter;
  st.seen = st.seen || {};
  for (const k in st.seen) if (k !== today) delete st.seen[k];
  const seen = (st.seen[today] = st.seen[today] || []);
  if (seen.includes(key)) return null;
  seen.push(key);
  const day = (st.days[today] = st.days[today] || { n: 0, g: S.settings.strikeGoal });
  day.n++;
  const isMusic = comic === 'music';
  if (isMusic) st.music = (st.music || 0) + 1; else st.total++;
  const info = streakInfo();
  st.points += (isMusic ? 5 : 10) + info.streak * (isMusic ? 1 : 2) + Math.min(day.n, 10);
  st.best = Math.max(st.best, info.streak);
  save(); emit('strike');
  return info;
}
