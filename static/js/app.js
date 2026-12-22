import { S, on } from './store.js';
import { applySettings } from './themes.js';
import { restore } from './player.js';
import { initPlayerUI } from './ui-player.js';
import { h, $, $$, clear } from './util.js';
import { icon } from './icons.js';
import { komikHome, komikDetail, komikReader } from './komik.js';
import { musikHome } from './musik.js';
import { animeHome, animeDetail, animeWatch } from './anime.js';
import { libraryHome, likedPage, playlistPage } from './library.js';
import { settingsPage } from './settings.js';
import { applyLang } from './i18n.js';

history.scrollRestoration = 'manual';
applySettings();
restore();
initPlayerUI();

const TABS = [['komik', 'comic', 'Komik', '#/komik'], ['anime', 'tv', 'Anime', '#/anime'], ['musik', 'music', 'Musik', '#/musik'], ['library', 'library', 'Library', '#/library'], ['settings', 'settings', 'Settings', '#/settings']];
const ROUTES = [
  [/^#\/komik$/, komikHome, 'komik'],
  [/^#\/komik\/([^/]+)$/, komikDetail, 'komik'],
  [/^#\/baca\/([^/]+)\/(.+)$/, komikReader, 'komik'],
  [/^#\/anime$/, animeHome, 'anime'],
  [/^#\/anime\/([\w.-]+)$/, animeDetail, 'anime'],
  [/^#\/nonton\/([\w.-]+)\/(\d+)$/, animeWatch, 'anime'],
  [/^#\/musik$/, musikHome, 'musik'],
  [/^#\/library$/, libraryHome, 'library'],
  [/^#\/library\/liked$/, likedPage, 'library'],
  [/^#\/library\/pl\/(.+)$/, playlistPage, 'library'],
  [/^#\/settings$/, settingsPage, 'settings'],
];

// dock
const dock = $('#dock');
dock.style.setProperty('--n', TABS.length);
dock.append(h('i', { class: 'dock-ind' }), ...TABS.map(([id, ic, label, hash]) => h('a', { class: 'dock-btn', href: hash, 'data-tab': id, 'aria-label': label },
  h('span', { class: 'dock-ic', html: icon(ic) }), h('span', { class: 'dock-lb' }, label))));
dock.addEventListener('click', (e) => {
  const a = e.target.closest('.dock-btn'); if (!a) return;
  if (location.hash === a.getAttribute('href')) { e.preventDefault(); scrollTo({ top: 0, behavior: 'smooth' }); }
  if (S.settings.haptics && navigator.vibrate) try { navigator.vibrate(10); } catch {}
});

const view = $('#view');
let cleanup = null, curHash = null;
const scrolls = new Map();

function render() {
  if (curHash) scrolls.set(curHash, scrollY);
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  const hash = location.hash || '#/komik';
  if (!location.hash) { history.replaceState(null, '', '#/komik'); }
  let match = null;
  for (const [re, fn, tab] of ROUTES) { const m = hash.match(re); if (m) { match = { fn, tab, args: m.slice(1).map(decodeURIComponent) }; break; } }
  if (!match) { location.hash = '#/komik'; return; }
  clear(view);
  const idx = TABS.findIndex((t) => t[0] === match.tab);
  dock.style.setProperty('--i', idx);
  $$('.dock-btn', dock).forEach((b, i) => b.classList.toggle('on', i === idx));
  document.body.dataset.tab = match.tab;
  const holder = h('div', { class: 'route' });
  view.append(holder);
  cleanup = match.fn(holder, ...match.args) || null;
  curHash = hash;
  const y = scrolls.get(hash) || 0;
  window.scrollTo(0, y);
  if (y) requestAnimationFrame(() => window.scrollTo(0, y));
  // aksen untuk sub-halaman: pastikan toolbar muncul di atas
}
addEventListener('hashchange', render);
render();
applyLang();
if (window.hideSplash) window.hideSplash();

// matikan animasi masuk setelah selesai agar tidak mengulang saat re-render
on('settings', (e) => { if (e.detail === 'gridCols') applySettings(); });

// matikan menu tekan-lama (salin / simpan gambar) kecuali di kolom input
document.addEventListener('contextmenu', (e) => { if (!e.target.closest?.('input,textarea,[contenteditable]')) e.preventDefault(); });
document.addEventListener('selectstart', (e) => { if (!e.target.closest?.('input,textarea,[contenteditable]')) e.preventDefault(); });
