import { S, save, emit, on, recordRead, streakInfo } from './store.js';
import { toast } from './util.js';
import { api } from './util.js';

// Pemutar audio: elemen <audio> biasa yang memutar stream dari server (/api/music/stream/<id>),
// jadi tidak ada video/iframe sama sekali. Mode demo (MOCK) memakai mesin simulasi tanpa suara.
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
class AudioEngine {
  constructor(cb) {
    this.cb = cb;
    const a = (this.a = new Audio());
    a.preload = 'auto'; a.setAttribute('playsinline', '');
    a.addEventListener('playing', () => cb.state(1));
    a.addEventListener('pause', () => { if (!a.ended) cb.state(2); });
    a.addEventListener('waiting', () => cb.state(3));
    a.addEventListener('ended', () => cb.state(0));
    a.addEventListener('error', () => { if (a.getAttribute('src') && a.src !== SILENT) cb.error(a.error && a.error.code); });
    // buka kunci autoplay pada sentuhan pertama
    const unlock = () => { if (!a.src) { a.src = SILENT; a.play().catch(() => {}); a.removeAttribute('src'); } removeEventListener('pointerdown', unlock); };
    addEventListener('pointerdown', unlock);
  }
  async init() {}
  load(id) { this.a.src = '/api/music/stream/' + id; this.a.play().catch(() => {}); }
  play() { this.a.play().catch(() => {}); }
  pause() { this.a.pause(); }
  stop() { this.a.pause(); this.a.removeAttribute('src'); this.a.load(); }
  seek(s) { try { this.a.currentTime = s; } catch {} }
  vol(v) { this.a.volume = Math.max(0, Math.min(1, v / 100)); }
  time() { return this.a.currentTime || 0; }
  dur() { return Number.isFinite(this.a.duration) ? this.a.duration : 0; }
}

class FakeEngine {
  constructor(cb) { this.cb = cb; this.t = 0; this.d = 0; this.run = false; this.last = 0; }
  async init() {}
  load(_id, dur) { this.t = 0; this.d = dur || 200; this.run = true; this.last = Date.now(); this.cb.state(1); }
  play() { this.run = true; this.last = Date.now(); this.cb.state(1); }
  pause() { this.tick(); this.run = false; this.cb.state(2); }
  stop() { this.run = false; }
  seek(s) { this.t = s; this.last = Date.now(); }
  vol() {}
  tick() { if (this.run) { const n = Date.now(); this.t += (n - this.last) / 1000; this.last = n; if (this.t >= this.d) { this.run = false; this.cb.state(0); } } }
  time() { this.tick(); return this.t; }
  dur() { return this.d; }
}

export const P = {
  queue: [], index: 0, playing: false, loading: false, time: 0, dur: 0,
  source: 'free', shuffle: false, heard: 0, counted: false, playId: 0, repeat: S.settings.repeat, sleepAt: 0, engine: null, fake: false, errs: 0,
  get track() { return this.queue[this.index] || null; },
};

let timer = null;
const MUSIC_SECONDS = 60;

async function ensureEngine() {
  if (P.engine) return;
  const cb = { state: onState, error: onError };
  let mock = false;
  try { mock = (await (await fetch('/api/health')).json()).data.mock; } catch {}
  if (mock) { P.engine = new FakeEngine(cb); P.fake = true; toast('Mode demo — pemutar simulasi (tanpa suara)', { ms: 3500 }); }
  else { P.engine = new AudioEngine(cb); P.engine.vol(S.settings.volume); }
}

function onState(s) {
  // 0 ended, 1 playing, 2 paused, 3 buffering
  if (s === 1) { P.playing = true; P.loading = false; P.errs = 0; }
  else if (s === 2) P.playing = false;
  else if (s === 3) P.loading = true;
  else if (s === 0) { P.playing = false; return ended(); }
  emit('player');
  mediaState();
}

async function onError() {
  P.errs++;
  const id = P.track && P.track.id;
  let why = 'Lagu ini tidak bisa diputar';
  try { const r = await fetch('/api/music/audio/' + id); if (!r.ok) why = (await r.json()).error || why; } catch {}
  toast(why.slice(0, 140) + (P.queue.length > 1 ? ' — lanjut ke berikutnya' : ''), { ms: 4500 });
  if (P.errs < 4 && P.queue.length > 1) next(true); else { P.playing = false; emit('player'); }
}

// Lagu selesai: dari playlist -> ikuti antrean playlist; selain itu -> lanjut ke lagu acak lain
let pool = { at: 0, items: [] };
const recent = [];
async function randomPick() {
  if (Date.now() - pool.at > 10 * 60 * 1000 || pool.items.length < 8) {
    try {
      const shelves = await api('/music/home', { region: S.settings.region });
      pool = { at: Date.now(), items: shelves.flatMap((s) => s.items) };
    } catch {}
  }
  const cands = [...pool.items, ...P.queue].filter((t, i, a) => t && t.id && a.findIndex((x) => x.id === t.id) === i);
  const fresh = cands.filter((t) => t.id !== (P.track && P.track.id) && !recent.includes(t.id));
  const from = fresh.length ? fresh : cands.filter((t) => t.id !== (P.track && P.track.id));
  return from.length ? from[Math.floor(Math.random() * from.length)] : null;
}
async function ended() {
  if (P.repeat === 'one') return playIndex(P.index);
  if (!S.settings.autoplayNext && P.repeat !== 'all') { emit('player'); return; }
  if (P.source === 'playlist') return next(true);
  const t = await randomPick();
  if (!t) return next(true);
  const c = { id: t.id, title: t.title, artist: t.artist, duration: t.duration, cover: t.cover };
  P.queue.push(c);
  if (P.queue.length > 60) { const cut = P.queue.length - 60; P.queue.splice(0, cut); P.index = Math.max(0, P.index - cut); }
  playIndex(P.queue.length - 1);
}

export async function playIndex(i, startAt = 0) {
  if (!P.queue[i]) return;
  if (P.track) { recent.push(P.track.id); if (recent.length > 40) recent.shift(); }
  P.index = i; P.loading = true; P.time = startAt; P.heard = 0; P.counted = false; P.playId = Date.now(); P.dur = P.queue[i].duration || 0;
  emit('player'); persist();
  await ensureEngine();
  P.engine.load(P.track.id, P.track.duration);
  if (startAt) setTimeout(() => P.engine.seek(startAt), 700);
  P.engine.vol(S.settings.volume);
  startTick(); mediaMeta();
}

export function playQueue(tracks, index = 0, source = 'free') {
  P.source = source;
  P.queue = tracks.map((t) => ({ id: t.id, title: t.title, artist: t.artist, duration: t.duration, cover: t.cover }));
  return playIndex(index);
}
export const playTrack = (t, list, source = 'free') => {
  if (list && list.length) { const i = list.findIndex((x) => x.id === t.id); return playQueue(list, Math.max(0, i), source); }
  return playQueue([t], 0, source);
};
export function enqueue(t, next_ = false) {
  const c = { id: t.id, title: t.title, artist: t.artist, duration: t.duration, cover: t.cover };
  if (!P.queue.length) return playQueue([c], 0);
  if (next_) P.queue.splice(P.index + 1, 0, c); else P.queue.push(c);
  persist(); emit('player');
}

export async function toggle() {
  if (!P.track) return;
  await ensureEngine();
  if (P.playing) P.engine.pause();
  else if (P.engine.dur() > 0) P.engine.play();
  else playIndex(P.index, P.time);
}
export function next(auto = false) {
  if (!P.queue.length) return;
  let i;
  if (P.shuffle && P.queue.length > 1) { do { i = Math.floor(Math.random() * P.queue.length); } while (i === P.index); }
  else {
    i = P.index + 1;
    if (i >= P.queue.length) { if (P.repeat === 'all' || !auto) i = 0; else { P.playing = false; if (P.engine) P.engine.pause(); emit('player'); return; } }
  }
  playIndex(i);
}
export function prev() {
  if (!P.queue.length) return;
  if (P.time > 4) return seek(0);
  playIndex((P.index - 1 + P.queue.length) % P.queue.length);
}
export function seek(s) { if (P.engine) { P.engine.seek(s); P.time = s; emit('tick'); } else { P.time = s; } }
export function stop() {
  if (P.engine) P.engine.stop();
  P.queue = []; P.index = 0; P.playing = false; P.time = 0; P.dur = 0;
  clearInterval(timer); timer = null;
  persist(); emit('player');
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
}
export function setVolume(v) { S.settings.volume = v; save(); if (P.engine) P.engine.vol(v); }
export function cycleRepeat() { P.repeat = { off: 'all', all: 'one', one: 'off' }[P.repeat]; S.settings.repeat = P.repeat; save(); emit('player'); }
export function toggleShuffle() { P.shuffle = !P.shuffle; S.player.shuffle = P.shuffle; S.player.source = P.source; save(); emit('player'); }
export function setSleep(min) {
  P.sleepAt = min ? Date.now() + min * 60000 : 0;
  emit('player');
  toast(min ? `Timer tidur: ${min} menit` : 'Timer tidur dimatikan');
}
export function removeFromQueue(i) {
  if (i === P.index) return;
  P.queue.splice(i, 1); if (i < P.index) P.index--; persist(); emit('player');
}

function startTick() {
  if (timer) return;
  timer = setInterval(() => {
    if (!P.engine) return;
    if (P.playing) {
      P.time = P.engine.time() || 0;
      // dengarkan >= 60 detik = 1 aktivitas untuk strike api (sama seperti membaca chapter)
      P.heard += 0.5;
      if (!P.counted && P.heard >= MUSIC_SECONDS && P.track) {
        P.counted = true;
        const wasDone = streakInfo().done;
        const info = recordRead('music', P.track.id + '@' + P.playId);
        if (info && info.done && !wasDone) toast(`🔥 Target hari ini tercapai lewat musik · Strike ${info.streak} hari`, { ms: 3500 });
      }
      const d = P.engine.dur() || 0; if (d > 0) P.dur = d;
      if (Math.floor(P.time) % 5 === 0) { S.player.time = P.time; }
    }
    if (P.sleepAt && Date.now() >= P.sleepAt) { P.sleepAt = 0; if (P.playing) P.engine.pause(); toast('Timer tidur selesai — musik dijeda'); emit('player'); }
    emit('tick');
  }, 500);
}

function persist() {
  S.player.queue = P.queue.slice(0, 100); S.player.index = P.index; S.player.shuffle = P.shuffle; save();
}

// ---------------------------------------------------- Media Session
function mediaMeta() {
  if (!('mediaSession' in navigator) || !P.track) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: P.track.title, artist: P.track.artist,
      artwork: [{ src: P.track.cover.startsWith('/') ? location.origin + P.track.cover : P.track.cover, sizes: '480x360' }],
    });
  } catch {}
}
function mediaState() {
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = P.playing ? 'playing' : 'paused';
}
if ('mediaSession' in navigator) {
  const m = navigator.mediaSession;
  [['play', toggle], ['pause', toggle], ['nexttrack', () => next()], ['previoustrack', prev]].forEach(([a, f]) => { try { m.setActionHandler(a, f); } catch {} });
}

// Pulihkan antrean terakhir (dalam keadaan dijeda)
export function restore() {
  P.queue = S.player.queue || []; P.index = Math.min(S.player.index || 0, Math.max(P.queue.length - 1, 0));
  P.shuffle = !!S.player.shuffle; P.source = S.player.source || 'free'; P.time = S.player.time || 0; P.dur = P.track ? P.track.duration : 0;
}
on('settings', (e) => { if (e.detail === 'volume' && P.engine) P.engine.vol(S.settings.volume); });
