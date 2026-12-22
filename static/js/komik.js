import { S, on, save, setSetting, isBookmarked, toggleBookmark, pushHistory, lastRead, isRead, markRead, recordRead } from './store.js';
import { h, $, $$, img, api, clear, debounce, toast, errorBox, empty, openSheet, haptic } from './util.js';
import { icon } from './icons.js';
import { setChrome, chrome } from './ui-player.js';
import { strikeChip, strikeToast } from './strike.js';

const ib = (n, fn, cls = '', label = '') => h('button', { class: 'ib ' + cls, 'aria-label': label || n, html: icon(n), onclick: (e) => { e.stopPropagation(); haptic(); fn(e); } });
export const go = (hash) => { location.hash = hash; };
const enc = encodeURIComponent;

// URL asli komik (dari hasil scrape) disimpan agar halaman detail tetap bisa dibuka walau pola URL situs berbeda
const UK = 'km:urls';
let urlMap = {};
try { urlMap = JSON.parse(localStorage.getItem(UK)) || {}; } catch {}
let urlDirty = false;
const titleMap = {};
const rememberUrl = (c) => { if (c.title) titleMap[c.param] = c.title; if (c.url && urlMap[c.param] !== c.url) { urlMap[c.param] = c.url; urlDirty = true; } };
setInterval(() => {
  if (!urlDirty) return; urlDirty = false;
  const keys = Object.keys(urlMap); if (keys.length > 800) keys.slice(0, keys.length - 800).forEach((x) => delete urlMap[x]);
  try { localStorage.setItem(UK, JSON.stringify(urlMap)); } catch {}
}, 2000);
const detailApi = (param) => api('/comics/detail/' + enc(param), { u: urlMap[param], t: titleMap[param] });

// ------------------------------------------------------------------ kartu
export function comicCard(c, i = 0) {
  rememberUrl(c);
  return h('a', { class: 'ccard', href: `#/komik/${enc(c.param)}`, style: { '--d': Math.min(i, 14) * 40 + 'ms' } },
    h('div', { class: 'ccover' }, img(c.thumbnail, 'cov'),
      c.latest_chapter ? h('span', { class: 'cbadge' }, c.latest_chapter.replace(/chapter/i, 'Ch.')) : null),
    h('div', { class: 'ctitle' }, c.title));
}

export const GENRE_LABEL = { all: 'Acak', action: 'Action', adventure: 'Adventure', comedy: 'Comedy', drama: 'Drama', fantasy: 'Fantasy', horror: 'Horror', romance: 'Romance', 'school-life': 'School Life', 'slice-of-life': 'Slice of Life', supernatural: 'Supernatural', 'martial-arts': 'Martial Arts', isekai: 'Isekai', mystery: 'Mystery', 'sci-fi': 'Sci-Fi', psychological: 'Psikologis', sports: 'Olahraga', historical: 'Sejarah', harem: 'Harem' };

// -------------------------------------------------------------------- home
const home = { items: [], seen: new Set(), page: 1, genre: 'all', done: false };

export function komikHome(root) {
  setChrome({ mode: 'dock', pillHidden: false });
  let alive = true, loading = false, searching = false;
  const grid = h('div', { class: 'grid' });
  const sent = h('div', { class: 'sentinel' });
  const status = h('div', { class: 'status' });
  const shelf = h('div', { class: 'shelf-wrap' });
  const sInput = h('input', { class: 'input search', type: 'search', placeholder: 'Cari judul komik…', enterkeyhint: 'search' });
  const sWrap = h('div', { class: 'searchbar' }, h('span', { class: 'si', html: icon('search') }), sInput);
  const chips = h('div', { class: 'chips hscroll' });

  const drawChips = (genres) => {
    clear(chips);
    ['all', ...genres].forEach((g) => chips.append(h('button', {
      class: 'chip' + (home.genre === g ? ' on' : ''),
      onclick: () => { if (home.genre === g) return; home.genre = g; reset(); drawChips(genres); },
    }, GENRE_LABEL[g] || g)));
  };
  api('/comics/genres').then((g) => alive && drawChips(g)).catch(() => drawChips(['action', 'romance', 'fantasy', 'comedy', 'isekai', 'drama', 'horror']));

  const header = h('div', { class: 'page-head' },
    h('div', {}, h('div', { class: 'eyebrow' }, 'Jelajahi'), h('h1', {}, 'Komik')),
    h('div', { class: 'head-act' }, strikeChip(),
      ib('refresh', () => reset(true), 'spin-on-click', 'Acak ulang'),
      ib('search', () => { sWrap.classList.toggle('open'); if (sWrap.classList.contains('open')) setTimeout(() => sInput.focus(), 250); else { sInput.value = ''; endSearch(); } }, '', 'Cari')));

  function drawShelf() {
    clear(shelf);
    const hist = S.lib.history.slice(0, 12);
    if (!hist.length || searching) return;
    shelf.append(h('div', { class: 'sec-t' }, 'Lanjut membaca'),
      h('div', { class: 'hscroll shelf' }, hist.map((e) => h('a', { class: 'ccard sm', href: `#/baca/${enc(e.param)}/${enc(e.chapterParam)}` },
        h('div', { class: 'ccover' }, img(e.thumbnail, 'cov'), h('span', { class: 'cbadge' }, e.chapterLabel.replace(/chapter/i, 'Ch.'))),
        h('div', { class: 'ctitle' }, e.title)))));
  }

  function add(list) {
    let n = 0;
    list.forEach((c) => { if (c.param && !home.seen.has(c.param)) { home.seen.add(c.param); home.items.push(c); grid.append(comicCard(c, n++)); } });
    return n;
  }
  function skeleton(n = 9) { for (let i = 0; i < n; i++) grid.append(h('div', { class: 'ccard sk' }, h('div', { class: 'ccover shimmer' }), h('div', { class: 'ctitle shimmer line' }))); }

  async function more() {
    if (loading || searching || home.done || !alive) return;
    loading = true; clear(status);
    const first = !home.items.length;
    if (first) skeleton();
    try {
      const data = await api('/comics/home', { page: home.page, genre: home.genre === 'all' ? '' : home.genre, seed: Math.random().toString(36).slice(2) });
      if (!alive) return;
      $$('.ccard.sk', grid).forEach((x) => x.remove());
      const n = add(data);
      home.page++;
      if (!n && !first) home.done = true;
      if (first && !n) status.append(empty(icon('comic'), 'Belum ada komik', 'Coba genre lain.'));
    } catch (e) {
      $$('.ccard.sk', grid).forEach((x) => x.remove());
      status.append(errorBox(e.message, () => { clear(status); loading = false; more(); }));
      home.done = true;
    }
    loading = false;
    if (alive && !home.done) io.observe(sent);
  }
  function reset(shuffle) {
    home.items = []; home.seen = new Set(); home.page = 1; home.done = false;
    clear(grid); clear(status); window.scrollTo({ top: 0, behavior: 'smooth' });
    if (shuffle) toast('Komik diacak ulang');
    more();
  }

  const io = new IntersectionObserver((en) => { if (en[0].isIntersecting) { io.unobserve(sent); more(); } }, { rootMargin: '600px' });

  const doSearch = debounce(async () => {
    const q = sInput.value.trim();
    if (!q) return endSearch();
    searching = true; clear(grid); clear(status); clear(shelf); skeleton(6);
    try {
      const data = await api('/comics/search', { q });
      if (!alive || sInput.value.trim() !== q) return;
      clear(grid);
      data.forEach((c, i) => grid.append(comicCard(c, i)));
      if (!data.length) status.append(empty(icon('search'), 'Tidak ditemukan', `Tidak ada komik untuk “${q}”.`));
    } catch (e) { clear(grid); status.append(errorBox(e.message, doSearch)); }
  }, 450);
  function endSearch() {
    if (!searching) return; searching = false; clear(grid); clear(status);
    home.items.forEach((c, i) => grid.append(comicCard(c, i))); drawShelf(); if (!home.done) io.observe(sent);
  }
  sInput.addEventListener('input', doSearch);

  root.append(h('div', { class: 'view komik-home' }, header, sWrap, chips, shelf, grid, status, sent));
  drawShelf();
  if (home.items.length) { home.items.forEach((c, i) => grid.append(comicCard(c, i))); io.observe(sent); } else more();
  return () => { alive = false; io.disconnect(); };
}

// ------------------------------------------------------------------ detail
export function komikDetail(root, param) {
  setChrome({ mode: 'pill', pillHidden: false });
  let alive = true, data = null, asc = true;
  const body = h('div', { class: 'detail-body' });
  const top = h('div', { class: 'topbar' }, ib('back', () => history.length > 1 ? history.back() : go('#/komik'), 'solid', 'Kembali'), h('div', { class: 'tb-spacer' }));
  const bm = ib('bookmarkOff', () => {
    if (!data) return; const on_ = toggleBookmark({ param, title: data.title, thumbnail: data.thumbnail });
    paintBm(); toast(on_ ? 'Disimpan ke library' : 'Dihapus dari library');
  }, 'solid bm', 'Simpan');
  const paintBm = () => { const b = isBookmarked(param); bm.innerHTML = icon(b ? 'bookmark' : 'bookmarkOff'); bm.classList.toggle('on', b); };
  top.append(bm);
  paintBm();

  const onScroll = () => { top.classList.toggle('scrolled', scrollY > 30); setChrome({ pillHidden: scrollY > 30 }); };
  addEventListener('scroll', onScroll, { passive: true });
  const offLib = on('lib', paintBm);

  root.append(h('div', { class: 'view detail' }, top, body));
  body.append(h('div', { class: 'hero sk' }, h('div', { class: 'hero-cover shimmer' })), h('div', { class: 'status' }, h('div', { class: 'loader' })));

  detailApi(param).then((d) => { if (!alive) return; data = d; draw(); }).catch((e) => {
    if (!alive) return; clear(body); body.append(h('div', { class: 'hero-pad' }), errorBox(e.message, () => { clear(root); komikDetail(root, param); }));
  });

  function draw() {
    clear(body); paintBm();
    const chs = data.chapters;
    const last = lastRead(param);
    const startCh = last ? chs.find((c) => c.param === last.chapterParam) || chs[0] : chs[0];
    const readBtn = h('button', { class: 'btn filled big', disabled: chs.length ? null : true,
      onclick: () => startCh && go(`#/baca/${enc(param)}/${enc(startCh.param)}`) },
      h('span', { html: icon('play') }), last && startCh ? `Lanjut ${startCh.chapter.replace(/chapter/i, 'Ch.')}` : 'Mulai baca Ch. 1');
    let exp = false;
    const syn = h('p', { class: 'syn clamp', onclick: () => { exp = !exp; syn.classList.toggle('clamp', !exp); } }, data.synopsis || 'Tidak ada sinopsis.');

    const list = h('div', { class: 'chlist' });
    const countEl = h('span', { class: 'muted' }, `${chs.length} chapter`);
    const drawList = () => {
      clear(list);
      (asc ? chs : [...chs].reverse()).forEach((c, i) => {
        const r = isRead(param, c.param);
        list.append(h('a', { class: 'chrow' + (r ? ' read' : ''), href: `#/baca/${enc(param)}/${enc(c.param)}`, style: { '--d': Math.min(i, 12) * 25 + 'ms' } },
          h('div', { class: 'chn' }, c.chapter || 'Chapter'),
          h('div', { class: 'chd muted' }, c.release || ''),
          r ? h('span', { class: 'okc', html: icon('check') }) : h('span', { class: 'chev', html: icon('play') })));
      });
      if (!chs.length) list.append(empty(icon('comic'), 'Belum ada chapter'));
    };
    const sortB = h('button', { class: 'btn text sm', onclick: () => { asc = !asc; sortB.lastChild.textContent = asc ? 'Ch. 1 di atas' : 'Terbaru di atas'; drawList(); } }, h('span', { html: icon('sort') }), 'Ch. 1 di atas');

    body.append(
      h('div', { class: 'hero' }, h('div', { class: 'hero-bg' }, img(data.thumbnail, 'cov')),
        h('div', { class: 'hero-in' },
          h('div', { class: 'hero-cover' }, img(data.thumbnail, 'cov')),
          h('div', { class: 'hero-meta' }, h('h1', {}, data.title),
            h('div', { class: 'tags' }, [data.type, data.status, data.author].filter(Boolean).map((t) => h('span', { class: 'tag' }, t)))))),
      h('div', { class: 'detail-pad' },
        h('div', { class: 'tags g' }, (data.genre || []).map((g) => h('span', { class: 'chip static' }, g))),
        readBtn, syn,
        h('div', { class: 'sec-row' }, h('div', { class: 'sec-t' }, 'Daftar chapter'), countEl, h('div', { class: 'grow' }), sortB),
        list,
        data.similars && data.similars.length ? [h('div', { class: 'sec-t' }, 'Komik serupa'),
          h('div', { class: 'hscroll shelf' }, data.similars.map((c) => h('a', { class: 'ccard sm', href: `#/komik/${enc(c.param)}` },
            h('div', { class: 'ccover' }, img(c.thumbnail, 'cov')), h('div', { class: 'ctitle' }, c.title))))] : null));
    drawList();
  }
  return () => { alive = false; removeEventListener('scroll', onScroll); offLib(); };
}

// ------------------------------------------------------------------ reader
export function komikReader(root, comic, chParam) {
  document.body.classList.add('reading');
  setChrome({ mode: 'reader', fs: false, pillHidden: false });
  let alive = true, fs = false, bars = true, auto = false, raf = 0, wake = null, counted = false, marked = false, nativeFs = false;
  let detail = null, idx = -1, lastY = 0, saveT = 0;
  const key = comic + '/' + chParam;

  const titleEl = h('div', { class: 'rt-title' }, 'Memuat…'), subEl = h('div', { class: 'rt-sub' });
  const prevB = ib('prev', () => nav(-1), '', 'Chapter sebelumnya'), nextB = ib('next', () => nav(1), '', 'Chapter berikutnya');
  const fsB = ib('fullscreen', () => setFs(!fs), '', 'Layar penuh');
  const autoB = ib('scroll', () => toggleAuto(), '', 'Gulir otomatis');
  const adB = ib('shield', () => { setSetting('adblock', !S.settings.adblock); paintAd(); drawPages(); toast(S.settings.adblock ? 'Pemblokir iklan aktif' : 'Pemblokir iklan mati'); }, '', 'Blokir iklan');
  const paintAd = () => { adB.classList.toggle('active', S.settings.adblock); adB.classList.toggle('off', !S.settings.adblock); };
  paintAd();
  const top = h('div', { class: 'reader-top glass' },
    ib('back', () => history.length > 1 ? history.back() : go(`#/komik/${enc(comic)}`), '', 'Kembali'),
    h('button', { class: 'rt-mid', onclick: openChapters }, titleEl, subEl),
    adB, autoB, prevB, nextB, fsB);
  const prog = h('div', { class: 'reader-prog' }, h('i'));
  const pages = h('div', { class: 'pages' });
  const end = h('div', { class: 'reader-end' });
  const exitFs = h('button', { class: 'fs-exit', onclick: () => setFs(false), html: icon('fullscreenExit'), 'aria-label': 'Keluar layar penuh' });
  const view = h('div', { class: 'view reader bars', onclick: tap }, top, prog, exitFs, pages, end);
  view.style.setProperty('--gap', S.settings.readerGap + 'px');
  view.style.setProperty('--bright', S.settings.readerBright / 100);
  view.dataset.width = S.settings.readerWidth;
  root.append(view);
  pages.append(h('div', { class: 'status' }, h('div', { class: 'loader' })));

  function tap(e) {
    if (e.target.closest('.reader-top, .fs-exit, .btn, a, .retry')) return;
    setBars(!bars);
  }
  function setBars(b) {
    bars = b; view.classList.toggle('bars', b); exitFs.classList.toggle('show', fs && b);
    if (!fs) setChrome({ pillHidden: !b });
  }
  async function setFs(v) {
    fs = v; view.classList.toggle('fs', v); document.body.classList.toggle('reader-fs', v);
    fsB.innerHTML = icon(v ? 'fullscreenExit' : 'fullscreen');
    setChrome({ fs: v, pillHidden: false });
    setBars(!v);
    const el = document.documentElement;
    try {
      if (v && el.requestFullscreen && !document.fullscreenElement) { await el.requestFullscreen({ navigationUI: 'hide' }); nativeFs = true; }
      else if (!v && document.fullscreenElement) { nativeFs = false; await document.exitFullscreen(); }
    } catch {}
  }
  const onFsChange = () => { if (!document.fullscreenElement && fs && nativeFs) { nativeFs = false; setFs(false); } };
  document.addEventListener('fullscreenchange', onFsChange);

  function nav(d) {
    if (!detail) return;
    const c = detail.chapters[idx + d];
    if (!c) return toast(d > 0 ? 'Ini chapter terakhir' : 'Ini chapter pertama');
    history.replaceState(null, '', `#/baca/${enc(comic)}/${enc(c.param)}`);
    dispatchEvent(new HashChangeEvent('hashchange'));
  }
  function openChapters() {
    if (!detail) return;
    const list = h('div', { class: 'menu' }, detail.chapters.map((c) => h('button', {
      class: 'menu-i' + (c.param === chParam ? ' cur' : ''),
      onclick: () => { s.close(); if (c.param !== chParam) { history.replaceState(null, '', `#/baca/${enc(comic)}/${enc(c.param)}`); dispatchEvent(new HashChangeEvent('hashchange')); } },
    }, c.chapter, isRead(comic, c.param) ? h('span', { class: 'okc', html: icon('check') }) : null)));
    const s = openSheet({ title: 'Pilih chapter', content: list });
    setTimeout(() => { const cur = $('.cur', list); if (cur) cur.scrollIntoView({ block: 'center' }); }, 360);
  }

  // gulir otomatis
  function toggleAuto(v = !auto) {
    auto = v; autoB.classList.toggle('active', auto); cancelAnimationFrame(raf);
    if (!auto) return;
    let t0 = performance.now(), acc = 0;
    const step = (t) => {
      acc += ((t - t0) / 1000) * S.settings.autoScrollSpeed; t0 = t;
      if (acc >= 1) { scrollBy(0, Math.floor(acc)); acc -= Math.floor(acc); }
      if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) return toggleAuto(false);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    if (bars && !fs) setBars(false);
  }
  const stopAuto = () => auto && toggleAuto(false);
  addEventListener('wheel', stopAuto, { passive: true });
  addEventListener('touchstart', stopAuto, { passive: true });

  // scroll: progres, auto-hide, strike
  function onScroll() {
    const y = scrollY, max = Math.max(1, document.documentElement.scrollHeight - innerHeight), r = Math.min(1, y / max);
    prog.firstChild.style.transform = `scaleX(${r})`;
    const dy = y - lastY; lastY = y;
    if (y < 40) { if (!bars && !fs) setBars(true); }
    else if (dy > 10 && bars) setBars(false);
    else if (dy < -10 && !bars && !fs) setBars(true);
    if (!counted && detail && max > 300 && r >= 0.5) {
      counted = true;
      const info = recordRead(comic, chParam);
      if (info) strikeToast(info);
    }
    if (!marked && detail && max > 300 && r >= 0.9) { marked = true; markRead(comic, chParam); }
    clearTimeout(saveT);
    saveT = setTimeout(() => { S.prog[key] = r; save(); }, 400);
  }
  addEventListener('scroll', onScroll, { passive: true });

  async function lockWake() {
    if (!S.settings.wakeLock || !('wakeLock' in navigator)) return;
    try { wake = await navigator.wakeLock.request('screen'); } catch {}
  }
  const onVis = () => { if (document.visibilityState === 'visible' && alive) lockWake(); };
  document.addEventListener('visibilitychange', onVis);
  lockWake();

  function drawEnd() {
    clear(end);
    const nx = detail && detail.chapters[idx + 1], pv = detail && detail.chapters[idx - 1];
    end.append(h('div', { class: 'end-card' },
      h('div', { class: 'end-t' }, nx ? 'Chapter selesai' : 'Kamu sudah sampai chapter terakhir'),
      h('div', { class: 'row gap' },
        pv ? h('button', { class: 'btn tonal', onclick: () => nav(-1) }, h('span', { html: icon('prev') }), 'Sebelumnya') : null,
        nx ? h('button', { class: 'btn filled', onclick: () => nav(1) }, 'Berikutnya', h('span', { html: icon('next') })) : null,
        h('button', { class: 'btn text', onclick: () => go(`#/komik/${enc(comic)}`) }, 'Daftar chapter'))));
  }

  let allPages = [], savedRatio = 0;
  const looksLikeAd = (im) => { const w = im.naturalWidth, h_ = im.naturalHeight; return h_ > 0 && (h_ < 140 || (w / h_ > 4.5 && h_ < 320)); };
  function drawPages() {
    const keep = scrollY;
    clear(pages);
    let blocked = 0;
    allPages.forEach((p) => {
      if (S.settings.adblock && p.ad) { blocked++; return; }
      const im = img(p.src, 'pg'); im.loading = 'lazy';
      const wrap = h('div', { class: 'page' }, im, h('button', { class: 'retry', onclick: () => { im.classList.remove('broken'); im.src = p.src + (p.src.includes('?') ? '&' : '?') + 'r=' + Date.now(); } }, 'Muat ulang'));
      im.addEventListener('load', () => { if (S.settings.adblock && looksLikeAd(im)) wrap.remove(); });
      pages.append(wrap);
    });
    adB.title = blocked ? `${blocked} iklan diblokir` : 'Blokir iklan';
    if (blocked && !drawPages.told) { drawPages.told = true; toast(`🛡️ ${blocked} iklan diblokir`); }
    scrollTo(0, keep);
  }

  (async () => {
    try {
      let [d, imgs] = await Promise.all([detailApi(comic), api('/comics/chapter/' + chParam.split('/').map(enc).join('/'))]);
      if (!alive) return;
      imgs = imgs.map((x) => (typeof x === 'string' ? { src: x, ad: false } : x));
      detail = d; idx = d.chapters.findIndex((c) => c.param === chParam);
      const ch = d.chapters[idx];
      const label = ch ? ch.chapter : 'Chapter';
      titleEl.textContent = d.title; subEl.textContent = label;
      pushHistory({ param: comic, title: d.title, thumbnail: d.thumbnail, chapterParam: chParam, chapterLabel: label });
      prevB.disabled = idx <= 0; nextB.disabled = idx < 0 || idx >= d.chapters.length - 1;
      allPages = imgs; savedRatio = S.prog[key] || 0;
      clear(pages);
      if (!imgs.length) { pages.append(empty(icon('comic'), 'Halaman tidak ditemukan', 'Chapter ini kosong atau gagal di-scrape.')); return; }
      drawPages();
      drawEnd();
      if (S.settings.autoFullscreen) setFs(true);
      if (savedRatio > 0.02 && savedRatio < 0.97) {
        // tunggu gambar awal agar tinggi halaman benar, lalu pulihkan posisi
        const first = $$('img.pg', pages).slice(0, Math.ceil(savedRatio * imgs.length) + 1);
        first.forEach((im) => (im.loading = 'eager'));
        await Promise.race([Promise.all(first.map((im) => new Promise((r) => { im.complete ? r() : (im.onload = im.onerror = r); }))), new Promise((r) => setTimeout(r, 4000))]);
        if (alive) scrollTo(0, savedRatio * (document.documentElement.scrollHeight - innerHeight));
      }
      lastY = scrollY; onScroll();
    } catch (e) {
      if (!alive) return; clear(pages); pages.append(errorBox(e.message, () => { clear(root); komikReader(root, comic, chParam); }));
    }
  })();

  return () => {
    alive = false; cancelAnimationFrame(raf); clearTimeout(saveT);
    removeEventListener('scroll', onScroll); removeEventListener('wheel', stopAuto); removeEventListener('touchstart', stopAuto);
    document.removeEventListener('fullscreenchange', onFsChange); document.removeEventListener('visibilitychange', onVis);
    if (wake) try { wake.release(); } catch {}
    if (document.fullscreenElement) { nativeFs = false; document.exitFullscreen().catch(() => {}); }
    document.body.classList.remove('reading', 'reader-fs');
    setChrome({ fs: false });
  };
}
