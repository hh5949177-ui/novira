import { S, pushRecent } from './store.js';
import { P, playQueue, playTrack } from './player.js';
import { cover, h, $$, img, api, clear, debounce, toast, errorBox, empty, haptic } from './util.js';
import { icon } from './icons.js';
import { setChrome, trackRow, eq } from './ui-player.js';
import { strikeChip } from './strike.js';

const mh = { shelves: null, cats: null, all: [], seen: new Set(), order: [], off: {} };

function trackCard(t, list) {
  return h('div', { class: 'mcard' + (P.track && P.track.id === t.id ? ' now' : ''), 'data-id': t.id, onclick: () => { haptic(); playTrack(t, list); } },
    h('div', { class: 'mcover' }, cover(t), h('span', { class: 'mplay', html: icon('play') }), eq()),
    h('div', { class: 'mt' }, t.title), h('div', { class: 'ma' }, t.artist));
}

export function musikHome(root) {
  setChrome({ mode: 'dock', pillHidden: false });
  let alive = true, loading = false, mode = 'home', reqId = 0;
  const input = h('input', { class: 'input search', type: 'search', placeholder: 'Cari lagu, artis…', enterkeyhint: 'search' });
  const clearB = h('button', { class: 'ib clr', html: icon('close'), onclick: () => { input.value = ''; input.focus(); onInput(); } });
  const bar = h('div', { class: 'searchbar open lg' }, h('span', { class: 'si', html: icon('search') }), input, clearB);
  const chips = h('div', { class: 'cat-grid hscroll' });
  const body = h('div', { class: 'mbody' });
  const sent = h('div', { class: 'sentinel' });
  const allList = h('div', { class: 'tlist' });

  const header = h('div', { class: 'page-head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Dengarkan'), h('h1', {}, 'Musik')), h('div', { class: 'head-act' }, strikeChip()));

  function drawCats() {
    clear(chips);
    (mh.cats || []).forEach((c, i) => chips.append(h('button', { class: 'cat', style: { '--c': c.color, '--d': i * 30 + 'ms' }, onclick: () => { input.value = c.title; runSearch(c.query, c.title); } }, c.title)));
  }
  if (mh.cats) drawCats(); else api('/music/categories').then((c) => { mh.cats = c; alive && drawCats(); }).catch(() => {});

  function skeleton() {
    clear(body);
    for (let s = 0; s < 3; s++) body.append(h('div', { class: 'shelf-block' }, h('div', { class: 'sec-t shimmer line w40' }),
      h('div', { class: 'hscroll shelf' }, [...Array(5)].map(() => h('div', { class: 'mcard sk' }, h('div', { class: 'mcover shimmer' }), h('div', { class: 'mt shimmer line' }))))));
  }

  async function loadHome(force) {
    mode = 'home';
    if (force || !mh.shelves) {
      skeleton();
      try { mh.shelves = await api('/music/home', { region: S.settings.region, seed: Math.random().toString(36).slice(2) }); mh.all = []; mh.seen = new Set(); mh.order = []; }
      catch (e) { if (alive) { clear(body); body.append(errorBox(e.message, () => loadHome(true))); } return; }
    }
    if (alive && mode === 'home') drawHome();
  }

  function drawHome() {
    clear(body);
    const sh = mh.shelves, flat = sh.flatMap((s) => s.items);
    const quick = sh[0].items.slice(0, 6);
    body.append(
      h('div', { class: 'quick' }, quick.map((t, i) => h('button', { class: 'qtile', style: { '--d': i * 50 + 'ms' }, onclick: () => { haptic(); playTrack(t, quick); } },
        h('div', { class: 'qc' }, cover(t)), h('span', {}, t.title)))),
      h('div', { class: 'row gap mact' },
        h('button', { class: 'btn filled', onclick: () => { playQueue([...flat].sort(() => Math.random() - 0.5), 0); } }, h('span', { html: icon('shuffle') }), 'Putar acak'),
        h('button', { class: 'btn tonal', onclick: () => loadHome(true) }, h('span', { html: icon('refresh') }), 'Segarkan')));
    sh.forEach((s, si) => body.append(h('div', { class: 'shelf-block', style: { '--d': si * 60 + 'ms' } },
      h('div', { class: 'sec-t', style: { '--c': s.color } }, h('i', { class: 'dot' }), s.title),
      h('div', { class: 'hscroll shelf' }, s.items.map((t) => trackCard(t, s.items))))));
    body.append(h('div', { class: 'sec-t' }, 'Jelajahi semua lagu'), allList, h('div', { class: 'status' }), sent);
    clear(allList); mh.all.forEach((t, i) => allList.append(trackRow(t, mh.all)));
    io.observe(sent);
  }

  const VARIANTS = ['', 'terbaru', 'populer', 'terbaik', 'hits', 'viral', '2025', '2024'];
  async function moreAll() {
    if (loading || mode !== 'home' || !alive) return;
    loading = true;
    try {
      if (!mh.order.length) mh.order = [...(mh.cats || [])].sort(() => Math.random() - 0.5);
      if (!mh.order.length) { loading = false; return; }
      const c = mh.order.shift();
      const page = mh.off[c.id] || 0;
      if (page < VARIANTS.length) {
        mh.off[c.id] = page + 1; mh.order.push(c);
        const data = await api('/music/search', { q: `${c.query} ${VARIANTS[page]}`.trim(), limit: 25, region: S.settings.region });
        data.forEach((t) => { if (!mh.seen.has(t.id)) { mh.seen.add(t.id); mh.all.push(t); allList.append(trackRow(t, mh.all)); } });
      }
    } catch (e) { toast(e.message); loading = false; return; }
    loading = false;
    if (alive && mode === 'home' && mh.order.length) io.observe(sent);
  }
  const io = new IntersectionObserver((en) => { if (en[0].isIntersecting) { io.unobserve(sent); moreAll(); } }, { rootMargin: '500px' });

  // pencarian
  async function runSearch(q, label) {
    mode = 'search'; const my = ++reqId; io.disconnect();
    clear(body); body.append(h('div', { class: 'tlist' }, [...Array(7)].map(() => h('div', { class: 'trow sk' }, h('div', { class: 'tcover shimmer' }), h('div', { class: 'tinfo' }, h('div', { class: 'tt shimmer line' }), h('div', { class: 'ta shimmer line w50' }))))));
    try {
      const data = await api('/music/search', { q, limit: 40, region: S.settings.region });
      if (!alive || my !== reqId) return;
      if (!label) pushRecent(q);
      clear(body);
      if (!data.length) return body.append(empty(icon('music'), 'Tidak ada hasil', `Coba kata kunci lain untuk “${q}”.`));
      body.append(h('div', { class: 'row gap mact' },
        h('button', { class: 'btn filled', onclick: () => playQueue(data, 0) }, h('span', { html: icon('play') }), 'Putar semua'),
        h('button', { class: 'btn tonal', onclick: () => playQueue([...data].sort(() => Math.random() - 0.5), 0) }, h('span', { html: icon('shuffle') }), 'Acak')),
        h('div', { class: 'sec-t' }, label || `Hasil untuk “${q}”`),
        h('div', { class: 'tlist' }, data.map((t) => trackRow(t, data))));
    } catch (e) { if (alive && my === reqId) { clear(body); body.append(errorBox(e.message, () => runSearch(q, label))); } }
  }
  const dSearch = debounce((q) => runSearch(q), 500);
  function onInput() {
    const q = input.value.trim();
    bar.classList.toggle('has', !!q);
    if (!q) { reqId++; if (mode === 'search') loadHome(); return; }
    dSearch(q);
  }
  input.addEventListener('input', onInput);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && input.value.trim()) runSearch(input.value.trim()); });

  const recent = S.lib.recent.length ? h('div', { class: 'chips hscroll recent' }, S.lib.recent.map((q) => h('button', { class: 'chip', onclick: () => { input.value = q; onInput(); } }, h('span', { html: icon('history') }), q))) : null;
  root.append(h('div', { class: 'view musik' }, header, bar, recent, chips, body));
  loadHome();
  return () => { alive = false; io.disconnect(); };
}
