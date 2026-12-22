import { S, on, isLiked, toggleLike, getPlaylist, createPlaylist, togglePlaylistTrack, inPlaylist } from './store.js';
import { P, playTrack, playQueue, toggle, next, prev, seek, stop, cycleRepeat, toggleShuffle, setSleep, setVolume, removeFromQueue, playIndex } from './player.js';
import { cover, h, $, $$, img, fmtTime, openSheet, promptDialog, haptic, toast, api, clear } from './util.js';
import { icon } from './icons.js';

export const chrome = { mode: 'dock', fs: false, pillHidden: false };
const ic = (n) => h('span', { class: 'ic-wrap', html: icon(n) });
const PL_COLORS = ['#7c5cff', '#ef4444', '#f59e0b', '#10b981', '#06b6d4', '#ec4899', '#3b82f6', '#84cc16'];

// --------------------------------------------------------------- pill / mini
const ctl = (name, fn, cls = '') => h('button', { class: 'ib ' + cls, 'aria-label': name, onclick: (e) => { e.stopPropagation(); haptic(); fn(); } });
const setIc = (b, n) => { if (b.dataset.i !== n) { b.dataset.i = n; b.innerHTML = icon(n); } };

function buildBar(kind) {
  const cover = h('div', { class: 'cover-mini' });
  const title = h('div', { class: 'bar-title' }), sub = h('div', { class: 'bar-sub' });
  const play = ctl('Putar/jeda', toggle, 'play-b'), nx = ctl('Berikutnya', () => next(), '');
  setIc(nx, 'next');
  const heart = ctl('Suka', () => { if (P.track) toggleLike(P.track); }, 'heart-b');
  const bar = h('div', { class: 'bar-prog' }, h('i'));
  const info = h('div', { class: 'bar-info' }, title, sub);
  const cta = h('button', { class: 'btn tonal sm cta', onclick: quickPlay }, 'Putar musik');
  const root = h('div', { class: kind + ' glass', onclick: () => P.track && openNowPlaying() },
    cover, info, kind === 'mini' ? heart : null, play, nx, kind === 'mini' ? bar : null, cta);
  root._u = { cover, title, sub, play, heart, bar, cta, info, nx };
  return root;
}

export async function quickPlay() {
  try {
    toast('Memuat musik…');
    const shelves = await api('/music/home', { region: S.settings.region });
    const list = shelves.flatMap((s) => s.items).sort(() => Math.random() - 0.5).slice(0, 30);
    playQueue(list, 0);
  } catch (e) { toast(e.message); }
}

let mini, pill, bubble;
function updateBar(root, withTime) {
  const u = root._u, t = P.track;
  root.classList.toggle('empty', !t);
  if (!t) return;
  if (u.cover.dataset.id !== t.id) {
    u.cover.dataset.id = t.id; clear(u.cover); u.cover.append(cover(t));
  }
  u.cover.classList.toggle('spin', P.playing);
  u.title.textContent = t.title;
  u.sub.textContent = withTime ? `${fmtTime(P.time)} / ${fmtTime(P.dur || t.duration)} · ${t.artist}` : t.artist;
  setIc(u.play, P.loading ? 'timer' : P.playing ? 'pause' : 'play');
  u.play.classList.toggle('load', P.loading);
  if (u.heart) setIc(u.heart, isLiked(t.id) ? 'heartFill' : 'heart'), u.heart.classList.toggle('on', isLiked(t.id));
  if (u.bar) u.bar.firstChild.style.transform = `scaleX(${P.dur ? P.time / P.dur : 0})`;
}

function updateBubble() {
  if (!bubble) return;
  const t = P.track, u = bubble._u;
  if (!t) return;
  if (u.cover.dataset.id !== t.id) { u.cover.dataset.id = t.id; clear(u.cover); u.cover.append(cover(t)); u.pc.replaceChildren(cover(t)); }
  u.orb.classList.toggle('spin', P.playing);
  u.orb.style.setProperty('--p', (P.dur ? (P.time / P.dur) * 360 : 0) + 'deg');
  u.title.textContent = t.title; u.time.textContent = `${fmtTime(P.time)} / ${fmtTime(P.dur || t.duration)}`;
  setIc(u.play, P.playing ? 'pause' : 'play');
}

export function renderChrome() {
  const t = P.track;
  const showMini = chrome.mode === 'dock' && !!t;
  mini.classList.toggle('show', showMini);
  document.body.classList.toggle('has-mini', showMini);
  const showPill = chrome.mode === 'pill' || (chrome.mode === 'reader' && !chrome.fs);
  pill.classList.toggle('show', showPill);
  pill.classList.toggle('away', chrome.pillHidden);
  const showB = chrome.mode === 'reader' && chrome.fs && !!t && S.settings.showBubble;
  bubble.classList.toggle('show', showB);
  if (!showB) bubble.classList.remove('open');
  if (showB) placeBubble(false);
  updateBar(mini, false); updateBar(pill, true); updateBubble();
}

export function setChrome(patch) { Object.assign(chrome, patch); renderChrome(); }

// ------------------------------------------------------------------- bubble
const BK = 'km:bubble';
let bpos = (() => { try { return JSON.parse(localStorage.getItem(BK)) || {}; } catch { return {}; } })();
const bsize = () => ({ s: 44, m: 56, l: 68 }[S.settings.bubbleSize] || 56);

function placeBubble(anim = true) {
  const sz = bsize(), vw = innerWidth, vh = innerHeight;
  bubble.style.setProperty('--bs', sz + 'px');
  const side = bpos.side || 'r';
  const y = Math.min(Math.max(bpos.y ?? vh * 0.4, 70), vh - sz - 16);
  bubble.classList.toggle('snap', anim);
  bubble.dataset.side = side;
  bubble.dataset.v = y > vh / 2 ? 'b' : 't';
  bubble.style.left = (side === 'l' ? 8 : vw - sz - 8) + 'px';
  bubble.style.top = y + 'px';
}

function buildBubble() {
  const cover = h('div', { class: 'orb-cov' });
  const orb = h('div', { class: 'b-orb' }, cover);
  const pc = h('div', { class: 'p-cover' });
  const title = h('div', { class: 'bar-title' }), time = h('div', { class: 'bar-sub' });
  const play = ctl('Putar/jeda', toggle, 'play-b'), nx = ctl('Berikutnya', () => next()), pv = ctl('Sebelumnya', prev);
  setIc(nx, 'next'); setIc(pv, 'prev');
  const off = h('button', { class: 'btn danger sm off', onclick: (e) => { e.stopPropagation(); haptic(20); stop(); toast('Musik dimatikan'); } }, h('span', { html: icon('stop') }), 'Matikan');
  const panel = h('div', { class: 'b-panel glass' },
    h('div', { class: 'p-top' }, pc, h('div', { class: 'p-info' }, title, time)),
    h('div', { class: 'p-ctl' }, pv, play, nx), off);
  const root = h('div', { class: 'bubble' }, panel, orb);
  root._u = { cover, orb, pc, title, time, play };

  let sx, sy, ox, oy, drag = false, id = null;
  orb.addEventListener('pointerdown', (e) => {
    id = e.pointerId; orb.setPointerCapture(id);
    sx = e.clientX; sy = e.clientY; const r = root.getBoundingClientRect(); ox = r.left; oy = r.top; drag = false;
    root.classList.remove('snap');
  });
  orb.addEventListener('pointermove', (e) => {
    if (id !== e.pointerId) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (!drag && Math.hypot(dx, dy) > 6) { drag = true; root.classList.add('drag'); root.classList.remove('open'); }
    if (drag) { root.style.left = ox + dx + 'px'; root.style.top = oy + dy + 'px'; }
  });
  const end = (e) => {
    if (id !== e.pointerId) return; id = null;
    root.classList.remove('drag');
    if (drag) {
      const r = root.getBoundingClientRect(), sz = bsize();
      bpos = { side: r.left + sz / 2 < innerWidth / 2 ? 'l' : 'r', y: Math.min(Math.max(r.top, 60), innerHeight - sz - 12) };
      try { localStorage.setItem(BK, JSON.stringify(bpos)); } catch {}
      haptic(8); placeBubble(true);
    } else { haptic(); root.classList.toggle('open'); }
  };
  orb.addEventListener('pointerup', end); orb.addEventListener('pointercancel', end);
  document.addEventListener('pointerdown', (e) => { if (!root.contains(e.target)) root.classList.remove('open'); });
  addEventListener('resize', () => root.classList.contains('show') && placeBubble(false));
  return root;
}

// ------------------------------------------------------------ now playing
let npSheet = null;
export function openNowPlaying() {
  if (npSheet || !P.track) return;
  const bg = h('div', { class: 'np-bg' });
  const art = h('div', { class: 'np-art' });
  const title = h('div', { class: 'np-title' }), artist = h('div', { class: 'np-artist' });
  const heart = h('button', { class: 'ib big heart-b', onclick: () => { haptic(); toggleLike(P.track); } });
  const range = h('input', { type: 'range', class: 'range seek', min: 0, max: 1000, value: 0 });
  const tc = h('span'), td = h('span');
  let dragging = false;
  range.addEventListener('input', () => { dragging = true; tc.textContent = fmtTime((range.value / 1000) * (P.dur || 0)); setFill(range); });
  range.addEventListener('change', () => { seek((range.value / 1000) * (P.dur || 0)); dragging = false; });
  const play = h('button', { class: 'play-big', onclick: () => { haptic(15); toggle(); } });
  const shuf = ctl('Acak', toggleShuffle, 'ib'), rep = ctl('Ulangi', cycleRepeat, 'ib');
  const prv = ctl('Sebelumnya', prev, 'ib big'), nxt = ctl('Berikutnya', () => next(), 'ib big');
  setIc(prv, 'prev'); setIc(nxt, 'next'); setIc(shuf, 'shuffle');
  const sleepB = h('button', { class: 'chip-b', onclick: sleepMenu }, h('span', { html: icon('timer') }), h('span', { class: 'sl-t' }, 'Timer'));
  const addB = h('button', { class: 'chip-b', onclick: () => openAddToPlaylist(P.track) }, h('span', { html: icon('plAdd') }), 'Playlist');
  const qList = h('div', { class: 'np-queue' });
  const qB = h('button', { class: 'chip-b', onclick: () => { content.classList.toggle('q'); drawQueue(); } }, h('span', { html: icon('queue') }), 'Antrean');
  const vol = h('input', { type: 'range', class: 'range', min: 0, max: 100, value: S.settings.volume });
  vol.addEventListener('input', () => { setVolume(+vol.value); setFill(vol); });

  function drawQueue() {
    clear(qList);
    P.queue.forEach((t, i) => {
      qList.append(h('div', { class: 'trow' + (i === P.index ? ' now' : ''), onclick: () => playIndex(i) },
        h('div', { class: 'tcover' }, cover(t)),
        h('div', { class: 'tinfo' }, h('div', { class: 'tt' }, t.title), h('div', { class: 'ta' }, t.artist)),
        i !== P.index ? h('button', { class: 'ib', onclick: (e) => { e.stopPropagation(); removeFromQueue(i); drawQueue(); }, html: icon('close') }) : eq()));
    });
  }
  const content = h('div', { class: 'np' }, bg,
    h('div', { class: 'np-main' },
      h('button', { class: 'ib np-close', onclick: () => npSheet.close(), html: icon('down') }),
      art, h('div', { class: 'np-meta' }, h('div', { class: 'np-txt' }, title, artist), heart),
      h('div', { class: 'np-seek' }, range, h('div', { class: 'np-times' }, tc, td)),
      h('div', { class: 'np-ctl' }, shuf, prv, play, nxt, rep),
      h('div', { class: 'np-vol' }, h('span', { html: icon('volume') }), vol),
      h('div', { class: 'np-chips' }, addB, sleepB, qB)),
    h('div', { class: 'np-qwrap' }, h('div', { class: 'np-qhead' }, 'Antrean', h('button', { class: 'ib', onclick: () => content.classList.remove('q'), html: icon('down') })), qList));

  const setFill = (r) => r.style.setProperty('--f', ((r.value - r.min) / (r.max - r.min)) * 100 + '%');
  setFill(vol);
  let lastId = null;
  const upd = () => {
    const t = P.track; if (!t) return npSheet && npSheet.close();
    if (lastId !== t.id) {
      lastId = t.id; clear(art); art.append(cover(t)); clear(bg); bg.append(cover(t));
      title.textContent = t.title; artist.textContent = t.artist;
      if (content.classList.contains('q')) drawQueue();
    }
    art.classList.toggle('play', P.playing);
    setIc(heart, isLiked(t.id) ? 'heartFill' : 'heart'); heart.classList.toggle('on', isLiked(t.id));
    play.innerHTML = icon(P.loading ? 'timer' : P.playing ? 'pause' : 'play'); play.classList.toggle('load', P.loading);
    shuf.classList.toggle('active', P.shuffle);
    setIc(rep, P.repeat === 'one' ? 'repeatOne' : 'repeat'); rep.classList.toggle('active', P.repeat !== 'off');
    $('.sl-t', sleepB).textContent = P.sleepAt ? Math.max(1, Math.round((P.sleepAt - Date.now()) / 60000)) + ' mnt' : 'Timer';
    sleepB.classList.toggle('active', !!P.sleepAt);
    td.textContent = fmtTime(P.dur || t.duration);
  };
  const tick = () => {
    if (dragging) return;
    const d = P.dur || (P.track && P.track.duration) || 1;
    range.value = (P.time / d) * 1000; setFill(range); tc.textContent = fmtTime(P.time);
  };
  const offs = [on('player', upd), on('lib', upd), on('tick', tick)];
  upd(); tick();
  npSheet = openSheet({ content, full: true, cls: 'np-sheet', noHeader: true, onClose: () => { offs.forEach((f) => f()); npSheet = null; } });
}

function sleepMenu() {
  const s = openSheet({
    title: 'Timer tidur',
    content: h('div', { class: 'menu' }, [15, 30, 45, 60, 90].map((m) =>
      h('button', { class: 'menu-i', onclick: () => { setSleep(m); s.close(); } }, `${m} menit`)),
      h('button', { class: 'menu-i', onclick: () => { setSleep(0); s.close(); } }, 'Matikan timer')),
  });
}

export const eq = () => h('span', { class: 'eq', html: '<i></i><i></i><i></i>' });

// ----------------------------------------------------- tambah ke playlist
export function openAddToPlaylist(track) {
  const list = h('div', { class: 'menu' });
  const draw = () => {
    clear(list);
    list.append(h('button', { class: 'menu-i accent', onclick: newPl }, h('span', { html: icon('add') }), 'Playlist baru'));
    S.lib.playlists.forEach((p) => {
      const on_ = inPlaylist(p.id, track.id);
      list.append(h('button', { class: 'menu-i', onclick: () => { togglePlaylistTrack(p.id, track); haptic(); draw(); toast(on_ ? 'Dihapus dari ' + p.name : 'Ditambahkan ke ' + p.name); } },
        h('span', { class: 'pl-dot', style: { background: p.color } }), h('span', { class: 'grow' }, p.name),
        on_ ? h('span', { class: 'okc', html: icon('check') }) : null));
    });
  };
  async function newPl() {
    const r = await newPlaylistDialog();
    if (r) { const p = createPlaylist(r.name, r.color); togglePlaylistTrack(p.id, track); toast('Ditambahkan ke ' + p.name); draw(); }
  }
  draw();
  openSheet({ title: 'Simpan ke playlist', content: list });
}

export async function newPlaylistDialog(def = '') {
  let color = PL_COLORS[0];
  const sw = h('div', { class: 'swatches' }, PL_COLORS.map((c, i) => h('button', {
    class: 'sw' + (i ? '' : ' on'), style: { background: c },
    onclick: (e) => { color = c; $$('.sw', sw).forEach((x) => x.classList.remove('on')); e.currentTarget.classList.add('on'); haptic(); },
  })));
  const name = await promptDialog({ title: 'Playlist baru', placeholder: 'Nama playlist', value: def, ok: 'Buat', extra: sw });
  return name ? { name, color } : null;
}

// ------------------------------------------------------------- baris lagu
export function trackRow(t, list, opts = {}) {
  const row = h('div', { class: 'trow' + (P.track && P.track.id === t.id ? ' now' : ''), 'data-id': t.id, onclick: () => { haptic(); playTrack(t, list, opts.source); } },
    opts.index != null ? h('div', { class: 'tidx' }, String(opts.index)) : null,
    h('div', { class: 'tcover' }, cover(t), eq()),
    h('div', { class: 'tinfo' }, h('div', { class: 'tt' }, t.title), h('div', { class: 'ta' }, t.artist)),
    h('div', { class: 'tdur' }, t.duration ? fmtTime(t.duration) : ''),
    h('button', { class: 'ib heart-b' + (isLiked(t.id) ? ' on' : ''), 'data-heart': t.id, 'aria-label': 'Suka',
      html: icon(isLiked(t.id) ? 'heartFill' : 'heart'),
      onclick: (e) => { e.stopPropagation(); haptic(); toggleLike(t); } }),
    h('button', { class: 'ib', 'aria-label': 'Menu', html: icon(opts.remove ? 'close' : 'plAdd'),
      onclick: (e) => { e.stopPropagation(); opts.remove ? opts.remove(t) : openAddToPlaylist(t); } }));
  return row;
}

export function initPlayerUI() {
  mini = buildBar('mini'); pill = buildBar('pill'); bubble = buildBubble();
  $('#chrome').append(pill, mini, bubble);
  on('player', () => {
    renderChrome();
    $$('.trow[data-id]').forEach((r) => r.classList.toggle('now', !!P.track && r.dataset.id === P.track.id));
    document.body.classList.toggle('is-playing', P.playing);
  });
  on('tick', () => { updateBar(mini, false); updateBar(pill, true); updateBubble(); });
  on('lib', () => {
    $$('[data-heart]').forEach((b) => { const l = isLiked(b.dataset.heart); b.classList.toggle('on', l); b.innerHTML = icon(l ? 'heartFill' : 'heart'); });
    updateBar(mini, false);
  });
  on('settings', () => renderChrome());
  renderChrome();
}
