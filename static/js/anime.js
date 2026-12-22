import { h, $$, img, api, clear, debounce, errorBox, empty, toast, haptic, openSheet } from './util.js';
import { icon } from './icons.js';
import { S } from './store.js';
import { setChrome } from './ui-player.js';

const enc = encodeURIComponent;
// alamat situs buatan pengguna (Settings → Anime) dikirim ke server pada tiap permintaan
const aapi = (path, params = {}) => api(path, { ...params, base: S.settings.animeBase || '' });
const hint = () => h('div', { class: 'muted small a-hint' }, 'Situs anime bisa berganti domain, diblokir, atau memasang pengaman Cloudflare. Isi alamat situs yang aktif di Settings → Anime, atau jalankan server dengan ANIME_PROXY.', h('a', { class: 'btn tonal sm', href: '#/settings' }, 'Buka Settings'));
const ib = (n, fn, cls = '', label = '') => h('button', { class: 'ib ' + cls, 'aria-label': label || n, html: icon(n), onclick: (e) => { e.stopPropagation(); haptic(); fn(e); } });
const HK = 'km:anime2';
const loadHist = () => { try { return JSON.parse(localStorage.getItem(HK)) || []; } catch { return []; } };
function pushHist(a) {
  const l = loadHist().filter((x) => String(x.id) !== String(a.id));
  l.unshift({ id: a.id, title: a.title, image: a.image, n: a.ep });
  try { localStorage.setItem(HK, JSON.stringify(l.slice(0, 30))); } catch {}
}

export function animeCard(a, i = 0) {
  return h('a', { class: 'ccard', href: `#/anime/${a.id}`, style: { '--d': Math.min(i, 14) * 40 + 'ms' } },
    h('div', { class: 'ccover poster' }, img(a.image, 'cov'),
      a.score ? h('span', { class: 'cscore', html: icon('star') + '<b>' + String(a.score).replace(/[^\d.,]/g, '') + '</b>' }) : null),
    h('div', { class: 'ctitle' }, a.title));
}

// -------------------------------------------------------------------- home
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const newOrder = () => shuffle(Array.from({ length: 13 }, (_, i) => i + 1));
const home = { items: [], seen: new Set(), order: newOrder(), idx: 0, done: false };

export function animeHome(root) {
  setChrome({ mode: 'dock', pillHidden: false });
  let alive = true, loading = false, searching = false;
  const grid = h('div', { class: 'grid' }), sent = h('div', { class: 'sentinel' }), status = h('div', { class: 'status' }), shelf = h('div', { class: 'shelf-wrap' });
  const sInput = h('input', { class: 'input search', type: 'search', placeholder: 'Cari judul anime…', enterkeyhint: 'search' });
  const sWrap = h('div', { class: 'searchbar' }, h('span', { class: 'si', html: icon('search') }), sInput);
  const header = h('div', { class: 'page-head' },
    h('div', {}, h('div', { class: 'eyebrow' }, 'Tonton'), h('h1', {}, 'Anime')),
    h('div', { class: 'head-act' },
      ib('refresh', () => reset(), 'spin-on-click', 'Muat ulang'),
      ib('search', () => { sWrap.classList.toggle('open'); if (sWrap.classList.contains('open')) setTimeout(() => sInput.focus(), 250); else { sInput.value = ''; endSearch(); } }, '', 'Cari')));

  function drawShelf() {
    clear(shelf);
    const hist = loadHist().slice(0, 12);
    if (!hist.length || searching) return;
    shelf.append(h('div', { class: 'sec-t' }, 'Lanjut nonton'),
      h('div', { class: 'hscroll shelf' }, hist.map((e) => h('a', { class: 'ccard sm', href: `#/nonton/${e.id}/${e.n}` },
        h('div', { class: 'ccover' }, img(e.image, 'cov'), h('span', { class: 'cbadge' }, 'Ep ' + e.n)),
        h('div', { class: 'ctitle' }, e.title)))));
  }
  const skeleton = (n = 9) => { for (let i = 0; i < n; i++) grid.append(h('div', { class: 'ccard sk' }, h('div', { class: 'ccover shimmer' }), h('div', { class: 'ctitle shimmer line' }))); };
  const normT = (t) => String(t || '').toLowerCase().replace(/\b(subtitle indonesia|sub indo|sub indonesia|subtitle|sub|indo|batch|bd)\b/g, ' ').replace(/[^a-z0-9]+/g, '');
  function add(list) { let n = 0; list.forEach((a) => { const k = normT(a.title) || a.id; if (a.id && !home.seen.has(a.id) && !home.seen.has('t:' + k)) { home.seen.add(a.id); home.seen.add('t:' + k); home.items.push(a); grid.append(animeCard(a, n++)); } }); return n; }

  async function more() {
    if (loading || searching || home.done || !alive) return;
    loading = true; clear(status);
    const first = !home.items.length;
    if (first) skeleton();
    try {
      let n = 0;
      // halaman kosong dilewati: lanjut ke halaman berikutnya sampai ada isi
      while (!n && !home.done && alive) {
        const data = shuffle((await aapi('/anime/list', { page: home.order[home.idx] })).slice());
        if (!alive) return;
        n = add(data); home.idx++;
        if (home.idx >= home.order.length) home.done = true;
      }
      $$('.ccard.sk', grid).forEach((x) => x.remove());
      if (first && !n) status.append(empty(icon('play'), 'Belum ada anime', 'Coba muat ulang.'));
    } catch (e) {
      $$('.ccard.sk', grid).forEach((x) => x.remove());
      status.append(errorBox(e.message, () => { clear(status); loading = false; more(); }), hint());
    }
    loading = false;
    if (alive && !home.done && !status.childElementCount) io.observe(sent);
  }
  function reset() { home.items = []; home.seen = new Set(); home.order = newOrder(); home.idx = 0; home.done = false; clear(grid); clear(status); more(); }
  const io = new IntersectionObserver((en) => { if (en[0].isIntersecting) { io.unobserve(sent); more(); } }, { rootMargin: '600px' });

  const doSearch = debounce(async () => {
    const q = sInput.value.trim();
    if (q.length < 2) return endSearch();
    searching = true; clear(grid); clear(status); clear(shelf); skeleton(6);
    try {
      const data = await aapi('/anime/search', { q });
      if (!alive || sInput.value.trim() !== q) return;
      clear(grid); data.forEach((a, i) => grid.append(animeCard(a, i)));
      if (!data.length) status.append(empty(icon('search'), 'Tidak ditemukan', `Tidak ada anime untuk “${q}”.`));
    } catch (e) { clear(grid); status.append(errorBox(e.message, doSearch), hint()); }
  }, 450);
  function endSearch() { if (!searching) return; searching = false; clear(grid); clear(status); home.items.forEach((a, i) => grid.append(animeCard(a, i))); drawShelf(); if (!home.done) io.observe(sent); }
  sInput.addEventListener('input', doSearch);

  root.append(h('div', { class: 'view komik-home' }, header, sWrap, shelf, grid, status, sent));
  drawShelf();
  if (home.items.length) { home.items.forEach((a, i) => grid.append(animeCard(a, i))); io.observe(sent); } else more();
  return () => { alive = false; io.disconnect(); };
}

// ------------------------------------------------------------------ detail
export function animeDetail(root, id) {
  setChrome({ mode: 'dock', pillHidden: true });
  let alive = true, asc = true;
  const body = h('div', { class: 'detail-body' });
  const top = h('div', { class: 'topbar' }, ib('back', () => history.length > 1 ? history.back() : (location.hash = '#/anime'), 'solid', 'Kembali'), h('div', { class: 'tb-spacer' }));
  const onScroll = () => top.classList.toggle('scrolled', scrollY > 30);
  addEventListener('scroll', onScroll, { passive: true });
  body.append(h('div', { class: 'hero sk' }, h('div', { class: 'hero-cover shimmer' })), h('div', { class: 'status' }, h('div', { class: 'loader' })));
  root.append(h('div', { class: 'view detail' }, top, body));

  aapi(`/anime/detail/${id}`).then((d) => {
    if (!alive) return; clear(body);
    const eps = d.episodes || [];
    const last = loadHist().find((x) => String(x.id) === String(d.id));
    const startEp = last ? last.n : (eps[0] ? eps[0].number : null);
    const go = (n) => `#/nonton/${d.id}/${n}`;
    const grid = h('div', { class: 'epgrid' });
    const drawEps = () => {
      clear(grid);
      (asc ? eps : [...eps].reverse()).forEach((e, i) => grid.append(h('a', { class: 'epbtn' + (last && last.n === e.number ? ' cur' : ''), href: go(e.number), style: { '--d': Math.min(i, 20) * 18 + 'ms' } }, String(e.number))));
      if (!eps.length) { grid.append(empty(icon('play'), 'Belum ada episode')); if (d.debug) grid.append(h('pre', { class: 'diag-pre', style: { gridColumn: '1/-1' } }, 'Info untuk diagnosa:\n' + JSON.stringify(d.debug, null, 1))); }
    };
    const sortB = h('button', { class: 'btn text sm', onclick: () => { asc = !asc; sortB.lastChild.textContent = asc ? 'Ep. 1 di atas' : 'Terbaru di atas'; drawEps(); } }, h('span', { html: icon('sort') }), 'Ep. 1 di atas');
    const syn = h('p', { class: 'syn clamp', onclick: () => syn.classList.toggle('clamp') }, d.synopsis || 'Tidak ada sinopsis.');
    const meta = d.metadata || {};
    body.append(
      h('div', { class: 'hero' }, h('div', { class: 'hero-bg' }, img(d.image, 'cov')),
        h('div', { class: 'hero-in' },
          h('div', { class: 'hero-cover' }, img(d.image, 'cov')),
          h('div', { class: 'hero-meta' }, h('h1', {}, d.title),
            h('div', { class: 'tags' }, [meta.type, meta.status, d.score ? '★ ' + d.score : null].filter(Boolean).map((t) => h('span', { class: 'tag' }, t)))))),
      h('div', { class: 'detail-pad' },
        h('div', { class: 'tags g' }, (d.genres || []).map((g) => h('span', { class: 'chip static' }, g))),
        startEp != null ? h('a', { class: 'btn filled big', href: go(startEp) }, h('span', { html: icon('play') }), last ? `Lanjut Ep. ${startEp}` : 'Mulai nonton Ep. ' + startEp) : null,
        syn,
        h('div', { class: 'sec-row' }, h('div', { class: 'sec-t' }, 'Daftar episode'), h('span', { class: 'muted' }, `${eps.length} episode`), h('div', { class: 'grow' }), sortB),
        grid));
    drawEps();
  }).catch((e) => { if (!alive) return; clear(body); body.append(h('div', { class: 'hero-pad' }), errorBox(e.message, () => { root.innerHTML = ''; animeDetail(root, id); }), hint()); });
  return () => { alive = false; removeEventListener('scroll', onScroll); };
}

// ------------------------------------------------------------------ pemutar
let hlsPromise;
const loadHls = () => hlsPromise || (hlsPromise = new Promise((res, rej) => {
  const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/hls.js@1/dist/hls.min.js'; s.onload = () => res(window.Hls); s.onerror = rej; document.head.append(s);
}));
const px = (u, ref) => '/api/anime/proxy?u=' + encodeURIComponent(u) + (ref ? '&ref=' + encodeURIComponent(ref) : '') + (S.settings.animeBase ? '&base=' + encodeURIComponent(S.settings.animeBase) : '');
const SRV = 'km:anime-srv';

// ---------------------------------------------------- kontrol pemutar kustom
const fmt = (t) => { if (!isFinite(t)) return '0:00'; t = Math.max(0, Math.floor(t)); const m = Math.floor(t / 60), s = t % 60, hh = Math.floor(m / 60); return (hh ? hh + ':' + String(m % 60).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
function controls(v, frame) {
  const q = (cls, html, fn, label) => h('button', { class: 'pc-b ' + cls, html, 'aria-label': label, onclick: (e) => { e.stopPropagation(); poke(); fn(); } });
  const skip = (dir) => `<span class="sk${dir > 0 ? ' fw' : ''}">${icon('spin10')}<i>10</i></span>`;
  const big = h('button', { class: 'pc-big', 'aria-label': 'Putar', html: icon('play'), onclick: (e) => { e.stopPropagation(); toggle(); } });
  const spin = h('div', { class: 'pc-spin' }), boost = h('div', { class: 'pc-boost', html: icon('next') + '<b>2×</b>' });
  const ripL = h('div', { class: 'pc-rip l' }, '−10'), ripR = h('div', { class: 'pc-rip r' }, '+10');
  const fill = h('i', { class: 'f' }), buf = h('i', { class: 'b' }), thumb = h('i', { class: 't' });
  const track = h('div', { class: 'pc-track' }, buf, fill, thumb);
  const cur = h('span', {}, '0:00'), dur = h('span', { class: 'mu' }, '0:00');
  const playBtn = q('pp', icon('pause'), toggle, 'Putar/jeda');
  const muteBtn = q('mt', icon('volume'), () => { v.muted = !v.muted; }, 'Suara');
  const bar = h('div', { class: 'pc-bar' }, track, h('div', { class: 'pc-row' }, playBtn, q('', skip(-1), () => seek(-10), 'Mundur 10 detik'), q('', skip(1), () => seek(10), 'Maju 10 detik'), h('div', { class: 'pc-time' }, cur, h('em', {}, '/'), dur), h('div', { class: 'grow' }), muteBtn));
  const gest = h('div', { class: 'pc-gest' });
  const root = h('div', { class: 'pc' }, gest, ripL, ripR, spin, boost, big, bar);

  let hideT = 0;
  function poke() { frame.classList.remove('hide-ui'); clearTimeout(hideT); if (!v.paused) hideT = setTimeout(() => frame.classList.add('hide-ui'), 3200); }
  function toggle() { if (v.paused) v.play().catch(() => {}); else v.pause(); poke(); }
  function seek(d) { v.currentTime = Math.min(Math.max(0, v.currentTime + d), v.duration || 1e9); }
  function draw() {
    const d = v.duration || 0, p = d ? v.currentTime / d : 0;
    fill.style.width = thumb.style.left = (p * 100) + '%';
    cur.textContent = fmt(v.currentTime); dur.textContent = fmt(d);
    if (d && v.buffered.length) buf.style.width = (Math.min(1, v.buffered.end(v.buffered.length - 1) / d) * 100) + '%';
  }
  ['timeupdate', 'durationchange', 'loadedmetadata', 'progress'].forEach((e) => v.addEventListener(e, draw));
  v.addEventListener('play', () => { root.classList.remove('paused'); playBtn.innerHTML = icon('pause'); big.innerHTML = icon('pause'); poke(); });
  v.addEventListener('pause', () => { root.classList.add('paused'); playBtn.innerHTML = icon('play'); big.innerHTML = icon('play'); frame.classList.remove('hide-ui'); });
  v.addEventListener('waiting', () => root.classList.add('wait')); v.addEventListener('playing', () => root.classList.remove('wait')); v.addEventListener('canplay', () => root.classList.remove('wait'));
  v.addEventListener('volumechange', () => { muteBtn.innerHTML = icon(v.muted || !v.volume ? 'mute' : 'volume'); });
  root.classList.add('wait');

  // geser waktu
  let drag = false;
  const at = (e) => { const r = track.getBoundingClientRect(); const rot = frame.classList.contains('rot'); const pos = rot ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width; return Math.min(1, Math.max(0, pos)); };
  track.addEventListener('pointerdown', (e) => { e.stopPropagation(); drag = true; track.setPointerCapture(e.pointerId); root.classList.add('seeking'); if (v.duration) v.currentTime = at(e) * v.duration; clearTimeout(hideT); });
  track.addEventListener('pointermove', (e) => { if (drag && v.duration) { v.currentTime = at(e) * v.duration; draw(); } });
  const endDrag = () => { if (drag) { drag = false; root.classList.remove('seeking'); poke(); } };
  track.addEventListener('pointerup', endDrag); track.addEventListener('pointercancel', endDrag);
  bar.addEventListener('pointerdown', (e) => e.stopPropagation());

  // sentuh: 1x = tampil/sembunyi kontrol, 2x ketuk kiri/kanan = ±10 dtk, TAHAN = kecepatan 2×
  let lp = 0, boosted = false, sx = 0, sy = 0, lastTap = 0, tapT = 0;
  const unboost = () => { clearTimeout(lp); if (boosted) { boosted = false; v.playbackRate = 1; root.classList.remove('boost'); } };
  gest.addEventListener('pointerdown', (e) => {
    sx = e.clientX; sy = e.clientY; boosted = false;
    lp = setTimeout(() => { if (v.paused) return; boosted = true; v.playbackRate = 2; root.classList.add('boost'); try { navigator.vibrate && navigator.vibrate(18); } catch {} }, 380);
  });
  gest.addEventListener('pointermove', (e) => { if (!boosted && Math.hypot(e.clientX - sx, e.clientY - sy) > 14) clearTimeout(lp); });
  gest.addEventListener('pointerup', (e) => {
    clearTimeout(lp);
    if (boosted) { unboost(); return; }
    if (Math.hypot(e.clientX - sx, e.clientY - sy) > 14) return;
    const r = gest.getBoundingClientRect(), rot = frame.classList.contains('rot');
    const rel = rot ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
    const now = Date.now();
    if (now - lastTap < 300 && (rel < .38 || rel > .62)) {
      clearTimeout(tapT); lastTap = 0; const back = rel < .5; seek(back ? -10 : 10);
      const rp = back ? ripL : ripR; rp.classList.remove('go'); void rp.offsetWidth; rp.classList.add('go'); poke(); return;
    }
    lastTap = now;
    tapT = setTimeout(() => { if (frame.classList.contains('hide-ui') || v.paused) poke(); else { frame.classList.add('hide-ui'); clearTimeout(hideT); } }, 300);
  });
  gest.addEventListener('pointercancel', unboost); gest.addEventListener('pointerleave', () => { if (!boosted) clearTimeout(lp); });
  window.addEventListener('pointerup', unboost);
  gest.addEventListener('contextmenu', (e) => e.preventDefault());
  v.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('visibilitychange', unboost);
  return root;
}

export function animeWatch(root, id, epStr) {
  setChrome({ mode: 'dock', pillHidden: true });
  const ep = parseInt(epStr, 10) || 1;
  let alive = true, hls = null, detail = null, data = null, token = 0;
  const stage = h('div', { class: 'player-box' }, h('div', { class: 'loader' }));
  const frame = h('div', { class: 'player-frame' }, stage);
  const cin = h('button', { class: 'pbtn pfull', 'aria-label': 'Layar penuh', html: icon('fullscreen'), onclick: () => setCinema(!frame.classList.contains('cinema')) });
  const rot = h('button', { class: 'pbtn prot', 'aria-label': 'Putar layar', html: icon('rotate'), onclick: () => { frame.classList.toggle('rot'); haptic(); } });
  frame.append(h('div', { class: 'ptools' }, rot, cin));
  const onFs = () => { if (!document.fullscreenElement && frame.classList.contains('cinema')) setCinema(false, true); };
  document.addEventListener('fullscreenchange', onFs);
  function setCinema(on, fromFs) {
    frame.classList.toggle('cinema', on); document.body.classList.toggle('cinema', on);
    cin.innerHTML = icon(on ? 'fullscreenExit' : 'fullscreen'); haptic();
    const portrait = window.innerHeight > window.innerWidth;
    if (on) {
      if (S.settings.nativeFs && frame.requestFullscreen) {
        frame.requestFullscreen().then(() => (screen.orientation && screen.orientation.lock ? screen.orientation.lock('landscape').catch(() => frame.classList.toggle('rot', portrait)) : frame.classList.toggle('rot', portrait))).catch(() => frame.classList.toggle('rot', portrait));
      } else frame.classList.toggle('rot', portrait);
    } else {
      frame.classList.remove('rot');
      if (!fromFs && document.fullscreenElement) { try { screen.orientation && screen.orientation.unlock && screen.orientation.unlock(); } catch {} document.exitFullscreen().catch(() => {}); }
    }
  }
  const title = h('h2', { class: 'w-title' }, 'Memuat…'), sub = h('div', { class: 'muted small' }, 'Episode ' + ep);
  const servers = h('div', { class: 'chips hscroll' });
  const note = h('div', { class: 'w-note' });
  const info = h('button', { class: 'btn tonal tiny', onclick: () => openSheet({ title: 'Info teknis', content: h('pre', { class: 'diag-pre' }, JSON.stringify(data && data.debug || {}, null, 1)) }) }, 'Info teknis');
  const prev = h('a', { class: 'btn tonal disabled', href: '#' }, h('span', { html: icon('prev') }), 'Sebelumnya');
  const next = h('a', { class: 'btn filled disabled', href: '#' }, 'Berikutnya', h('span', { html: icon('next') }));
  const top = h('div', { class: 'topbar static' }, ib('back', () => (location.hash = `#/anime/${id}`), 'solid', 'Kembali'), h('div', { class: 'tb-title' }, title, sub));
  root.append(h('div', { class: 'view watch' }, top, frame, servers, note, h('div', { class: 'row' }, info), h('div', { class: 'row gap w-nav' }, prev, h('div', { class: 'grow' }), next)));

  aapi(`/anime/detail/${id}`).then((d) => {
    if (!alive) return; detail = d; title.textContent = d.title;
    const nums = (d.episodes || []).map((e) => e.number), i = nums.indexOf(ep);
    const link = (b, n) => { if (n != null) { b.href = `#/nonton/${id}/${n}`; b.classList.remove('disabled'); } };
    if (i >= 0) { link(prev, nums[i - 1]); link(next, nums[i + 1]); }
  }).catch(() => {});

  let cur = null, hops = 0;
  function failover(msg) {
    const list = (data && data.streams) || [], i = list.findIndex((x) => x.id === (cur && cur.id)), nxt = list[i + 1];
    if (nxt && hops < 8) { hops++; toast('Server gagal, mencoba ' + nxt.label); choose(nxt); } else err(msg);
  }
  const err = (m) => { if (!note.querySelector('.w-err')) note.prepend(h('p', { class: 'w-err' }, m)); };
  function video(url, kind, subs, ref) {
    const v = h('video', { playsinline: true, autoplay: true, preload: 'auto', disablepictureinpicture: false });
    (subs || []).filter((s) => /\.vtt(\?|$)/i.test(s.url)).forEach((s, i) => v.append(h('track', { kind: 'subtitles', src: px(s.url, ref), srclang: s.lang || 'id', label: s.label || s.lang || 'Sub', default: i === 0 ? true : null })));
    stage.append(v, controls(v, frame));
    let triedDirect = false;
    const direct = () => { if (triedDirect) return failover('Video gagal diputar. Coba server lain.'); triedDirect = true; if (hls) { hls.destroy(); hls = null; } v.src = url; v.play().catch(() => {}); };
    v.addEventListener('error', direct);
    if (kind === 'hls') {
      (async () => {
        try {
          const Hls = await loadHls();
          if (Hls.isSupported()) {
            hls = new Hls({ enableWorker: true });
            hls.on(Hls.Events.ERROR, (_, e) => { if (e.fatal) direct(); });
            hls.loadSource(px(url, ref)); hls.attachMedia(v);
          } else if (v.canPlayType('application/vnd.apple.mpegurl')) v.src = px(url, ref);
          else direct();
        } catch { v.src = px(url, ref); }
      })();
    } else v.src = px(url, ref);
  }
  const iframe = (url) => stage.append(h('iframe', { src: url, allowfullscreen: true, allow: 'autoplay; fullscreen; picture-in-picture', referrerpolicy: 'no-referrer', class: 'w-frame' }));

  async function choose(st) {
    const my = ++token; cur = st;
    if (hls) { hls.destroy(); hls = null; }
    frame.classList.remove('hide-ui'); clear(stage); clear(note); stage.append(h('div', { class: 'loader' }));
    [...servers.children].forEach((c, i) => c.classList.toggle('on', data.streams[i].id === st.id));
    try { localStorage.setItem(SRV, st.server); } catch {}
    try {
      if (st.kind === 'play') {
        const r = await aapi('/anime/play', { u: st.url });
        if (!alive || my !== token) return;
        clear(stage);
        if (r.kind === 'embed') iframe(r.url); else video(r.url, r.kind, data.subtitles, st.ref);
      } else if (st.kind === 'hls' || st.kind === 'mp4') { clear(stage); video(st.url, st.kind, data.subtitles, st.ref); }
      else { clear(stage); iframe(st.url); }
    } catch (e) { if (!alive || my !== token) return; clear(stage); stage.append(errorBox(e.message, () => choose(st))); }
  }

  async function load() {
    clear(stage); stage.append(h('div', { class: 'loader' })); clear(note); clear(servers);
    try {
      data = await aapi(`/anime/episode/${id}/${ep}`);
      if (!alive) return;
      const list = data.streams || [];
      list.forEach((st) => servers.append(h('button', { class: 'chip', onclick: () => { haptic(); hops = 0; choose(st); } }, st.label)));
      let pref = ''; try { pref = localStorage.getItem(SRV) || ''; } catch {}
      const first = list.find((s) => s.server === pref) || list[0];
      pushHist({ id, title: (detail && detail.title) || data.title || 'Anime', image: detail && detail.image, ep });
      if (first) choose(first);
    } catch (e) { if (!alive) return; clear(stage); stage.append(errorBox(e.message, load)); note.append(hint()); }
  }
  load();
  return () => { alive = false; token++; document.body.classList.remove('cinema'); document.removeEventListener('fullscreenchange', onFs); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); if (hls) hls.destroy(); };
}
