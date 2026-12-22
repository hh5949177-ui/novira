import { S, on, getPlaylist, createPlaylist, renamePlaylist, deletePlaylist, removeFromPlaylist, toggleBookmark } from './store.js';
import { P, playQueue } from './player.js';
import { cover, h, $, img, clear, empty, toast, promptDialog, confirmDialog, haptic } from './util.js';
import { icon } from './icons.js';
import { setChrome, trackRow, newPlaylistDialog } from './ui-player.js';
import { comicCard, go } from './komik.js';

let tab = 'playlist';
const enc = encodeURIComponent;

function collage(tracks, color, size = '') {
  const cov = tracks.slice(0, 4);
  const el = h('div', { class: 'collage ' + size, style: { '--c': color } });
  if (!cov.length) el.append(h('span', { class: 'cl-ic', html: icon('music') }));
  else if (cov.length < 4) el.append(cover(cov[0]));
  else { el.classList.add('four'); cov.forEach((t) => el.append(cover(t))); }
  return el;
}

export function libraryHome(root) {
  setChrome({ mode: 'dock', pillHidden: false });
  const body = h('div', { class: 'lib-body' });
  const tabs = h('div', { class: 'seg' });
  const names = [['playlist', 'Playlist'], ['liked', 'Disukai'], ['komik', 'Komik'], ['riwayat', 'Riwayat']];
  tabs.style.setProperty('--n', names.length);
  tabs.append(h('i', { class: 'seg-ind' }), ...names.map(([k, l]) => h('button', { 'data-k': k, onclick: () => { tab = k; drawTabs(); draw(); } }, l)));
  const drawTabs = () => {
    tabs.style.setProperty('--i', names.findIndex((n) => n[0] === tab));
    [...tabs.querySelectorAll('button')].forEach((b) => b.classList.toggle('on', b.dataset.k === tab));
  };
  const addB = h('button', { class: 'ib solid', html: icon('add'), 'aria-label': 'Playlist baru', onclick: async () => {
    const r = await newPlaylistDialog(); if (r) { createPlaylist(r.name, r.color); toast('Playlist dibuat'); tab = 'playlist'; drawTabs(); }
  } });

  function draw() {
    clear(body);
    if (tab === 'playlist') {
      const grid = h('div', { class: 'pgrid' });
      grid.append(h('button', { class: 'pcard', style: { '--d': '0ms' }, onclick: () => go('#/library/liked') },
        h('div', { class: 'collage liked' }, h('span', { class: 'cl-ic', html: icon('heartFill') })),
        h('div', { class: 'pn' }, 'Lagu Disukai'), h('div', { class: 'ps muted' }, `${S.lib.liked.length} lagu`)));
      S.lib.playlists.forEach((p, i) => grid.append(h('button', { class: 'pcard', style: { '--d': (i + 1) * 50 + 'ms' }, onclick: () => go('#/library/pl/' + p.id) },
        collage(p.tracks, p.color), h('div', { class: 'pn' }, p.name), h('div', { class: 'ps muted' }, `${p.tracks.length} lagu`))));
      grid.append(h('button', { class: 'pcard new', onclick: () => addB.click() }, h('div', { class: 'collage new' }, h('span', { class: 'cl-ic', html: icon('add') })), h('div', { class: 'pn' }, 'Buat playlist')));
      body.append(grid);
    } else if (tab === 'liked') {
      likedList(body);
    } else if (tab === 'komik') {
      if (!S.lib.bookmarks.length) return body.append(empty(icon('bookmarkOff'), 'Belum ada komik tersimpan', 'Tekan ikon bookmark di halaman komik.'));
      body.append(h('div', { class: 'grid' }, S.lib.bookmarks.map((c, i) => comicCard(c, i))));
    } else {
      if (!S.lib.history.length) return body.append(empty(icon('history'), 'Belum ada riwayat baca'));
      body.append(h('div', { class: 'hlist' }, S.lib.history.map((e, i) => h('a', { class: 'hrow', style: { '--d': Math.min(i, 10) * 40 + 'ms' }, href: `#/baca/${enc(e.param)}/${enc(e.chapterParam)}` },
        h('div', { class: 'hcover' }, img(e.thumbnail, 'cov')),
        h('div', { class: 'tinfo' }, h('div', { class: 'tt' }, e.title), h('div', { class: 'ta' }, e.chapterLabel + ' · ' + ago(e.ts))),
        h('span', { class: 'btn tonal sm' }, 'Lanjut')))),
        h('button', { class: 'btn text', onclick: async () => { if (await confirmDialog({ title: 'Hapus riwayat?', ok: 'Hapus', danger: true })) { S.lib.history = []; draw(); } } }, 'Hapus riwayat'));
    }
  }
  drawTabs();
  root.append(h('div', { class: 'view library' }, h('div', { class: 'page-head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Koleksimu'), h('h1', {}, 'Library')), h('div', { class: 'head-act' }, addB)), tabs, body));
  draw();
  const off = on('lib', () => { if (body.isConnected && !document.querySelector('.sheet-wrap')) draw(); });
  return off;
}

function ago(ts) {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'baru saja'; if (m < 60) return m + ' mnt lalu';
  const hh = Math.round(m / 60); if (hh < 24) return hh + ' jam lalu';
  return Math.round(hh / 24) + ' hari lalu';
}

function likedList(body) {
  const l = S.lib.liked;
  if (!l.length) return body.append(empty(icon('heart'), 'Belum ada lagu disukai', 'Tekan ikon hati pada lagu.'));
  body.append(actions(l), h('div', { class: 'tlist' }, l.map((t) => trackRow(t, l, { remove: null, source: 'playlist' }))));
}
function actions(l) {
  return h('div', { class: 'row gap mact' },
    h('button', { class: 'btn filled', onclick: () => playQueue(l, 0, 'playlist') }, h('span', { html: icon('play') }), 'Putar'),
    h('button', { class: 'btn tonal', onclick: () => playQueue([...l].sort(() => Math.random() - 0.5), 0, 'playlist') }, h('span', { html: icon('shuffle') }), 'Acak'));
}

export function likedPage(root) {
  setChrome({ mode: 'dock', pillHidden: false });
  const body = h('div');
  const draw = () => { clear(body); likedList(body); };
  root.append(h('div', { class: 'view library' }, h('div', { class: 'topbar static' }, h('button', { class: 'ib solid', html: icon('back'), onclick: () => history.back() }), h('h2', {}, 'Lagu Disukai')),
    h('div', { class: 'pl-hero' }, h('div', { class: 'collage liked lg' }, h('span', { class: 'cl-ic', html: icon('heartFill') })), h('div', {}, h('h1', {}, 'Lagu Disukai'), h('div', { class: 'muted' }, `${S.lib.liked.length} lagu`))), body));
  draw();
  return on('lib', draw);
}

export function playlistPage(root, id) {
  setChrome({ mode: 'dock', pillHidden: false });
  const p = getPlaylist(id);
  if (!p) { root.append(empty(icon('music'), 'Playlist tidak ditemukan')); return; }
  const head = h('div', { class: 'pl-hero' });
  const body = h('div');
  const draw = () => {
    clear(head); clear(body);
    head.append(collage(p.tracks, p.color, 'lg'), h('div', {}, h('h1', {}, p.name), h('div', { class: 'muted' }, `${p.tracks.length} lagu`)));
    if (!p.tracks.length) return body.append(empty(icon('music'), 'Playlist kosong', 'Cari lagu di tab Musik lalu tekan ikon + untuk menambahkan.'));
    body.append(actions(p.tracks), h('div', { class: 'tlist' }, p.tracks.map((t, i) => trackRow(t, p.tracks, { source: 'playlist', remove: (x) => { removeFromPlaylist(id, x.id); } }))));
  };
  const rename = async () => { const n = await promptDialog({ title: 'Ubah nama', value: p.name }); if (n) renamePlaylist(id, n); };
  const del = async () => { if (await confirmDialog({ title: `Hapus “${p.name}”?`, ok: 'Hapus', danger: true })) { deletePlaylist(id); history.back(); } };
  root.append(h('div', { class: 'view library' }, h('div', { class: 'topbar static' },
    h('button', { class: 'ib solid', html: icon('back'), onclick: () => history.back() }), h('div', { class: 'tb-spacer' }),
    h('button', { class: 'ib solid', html: icon('edit'), onclick: rename }), h('button', { class: 'ib solid', html: icon('trash'), onclick: del })), head, body));
  draw();
  return on('lib', () => { if (getPlaylist(id)) draw(); });
}
