import { S } from './store.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const k in attrs || {}) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') { for (const p in v) p.startsWith('--') ? el.style.setProperty(p, v[p]) : (el.style[p] = v[p]); }
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  const add = (c) => {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(add);
    else el.append(c.nodeType ? c : document.createTextNode(c));
  };
  kids.forEach(add);
  return el;
}

export const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };

export function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const debounce = (fn, ms = 300) => {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
};

export function haptic(ms = 12) {
  if (S.settings.haptics && navigator.vibrate) try { navigator.vibrate(ms); } catch {}
}

export function proxify(u) {
  if (!u) return '';
  if (u.startsWith('/') || u.startsWith('data:') || u.startsWith('blob:')) return u;
  try {
    new URL(u);
  } catch { return u; }
  return '/api/img?url=' + encodeURIComponent(u);
}

export async function api(path, params = {}) {
  const q = new URLSearchParams();
  for (const k in params) if (params[k] != null && params[k] !== '') q.set(k, params[k]);
  const url = '/api' + path + (q.toString() ? '?' + q : '');
  let res;
  const ac = new AbortController(); const to = setTimeout(() => ac.abort(), 40000);
  try { res = await fetch(url, { signal: ac.signal }); }
  catch (e) { throw new Error(e.name === 'AbortError' ? 'Server terlalu lama merespons (timeout)' : 'Tidak bisa terhubung ke server'); }
  finally { clearTimeout(to); }
  let json = null;
  try { json = await res.json(); } catch {}
  if (!res.ok) throw new Error((json && json.error) || 'Server error ' + res.status);
  return json.data;
}

// <img> dengan fade-in dan fallback gradien jika gagal
export function img(src, cls = '', alt = '', fallback = '') {
  const el = h('img', { class: 'img ' + cls, alt, loading: 'lazy', decoding: 'async', draggable: 'false' });
  let step = 0; // 0 = lewat proxy server, 1 = langsung tanpa Referer, 2 = gambar cadangan
  el.addEventListener('load', () => {
    el.classList.add('loaded');
    // latar blur dari gambar yang sama: cover tetap utuh (tanpa crop/zoom) tapi bingkai terisi penuh
    const p = el.parentElement;
    if (p && p.matches && p.matches('.ccover,.hero-cover') && el.currentSrc) {
      p.style.setProperty('--bg', `url("${el.currentSrc}")`); p.classList.add('has-bg');
      // rasio gambar mendekati kotak -> isi penuh kotak; kalau jauh beda -> tampil utuh (tanpa potong berlebihan)
      const nr = el.naturalWidth / (el.naturalHeight || 1), br = p.clientWidth / (p.clientHeight || 1);
      if (nr && br && Math.abs(nr / br - 1) <= 0.3) p.classList.add('fit');
    }
  });
  el.addEventListener('error', () => {
    step++;
    if (step === 1 && el.dataset.orig && /^https?:/.test(el.dataset.orig)) { el.referrerPolicy = 'no-referrer'; el.src = el.dataset.orig; return; }
    if (step <= 2 && fallback) { step = 2; el.referrerPolicy = 'no-referrer'; el.src = fallback; fallback = ''; return; }
    el.classList.add('broken'); el.removeAttribute('src');
  });
  if (src) { const p = proxify(src); if (p !== src) el.dataset.orig = src; el.src = p; }
  else if (fallback) { el.referrerPolicy = 'no-referrer'; el.src = fallback; }
  else el.classList.add('broken');
  return el;
}

// minta gambar asli (tanpa crop persegi dari YouTube): =s1200 menjaga rasio
const fullArt = (u) => (u && /(ggpht|googleusercontent)\.com/.test(u)) ? u.replace(/=[wsh]\d+[^?]*$/, '=s1200') : u;
export const cover = (t, cls = 'cov') => img(fullArt(t.cover), cls, '', /^[\w-]{11}$/.test(t.id || '') ? `https://i.ytimg.com/vi/${t.id}/hqdefault.jpg` : '');

// ---------------------------------------------------------------- toast
export function toast(msg, opts = {}) {
  const host = $('#toasts');
  const t = h('div', { class: 'toast' }, opts.icon ? h('span', { class: 'toast-ic', html: opts.icon }) : null, h('span', {}, msg));
  host.append(t);
  requestAnimationFrame(() => t.classList.add('in'));
  setTimeout(() => { t.classList.remove('in'); setTimeout(() => t.remove(), 350); }, opts.ms || 2600);
}

// --------------------------------------------------------- sheet / dialog
let sheetDepth = 0;
export function openSheet({ title = '', content, full = false, cls = '', onClose, noHeader = false } = {}) {
  const back = h('div', { class: 'sheet-back' });
  const body = h('div', { class: 'sheet-body' }, content);
  const sheet = h('div', { class: 'sheet ' + (full ? 'full ' : '') + cls, role: 'dialog' },
    noHeader ? null : h('div', { class: 'sheet-head' },
      h('div', { class: 'sheet-grip' }),
      title ? h('div', { class: 'sheet-title' }, title) : null),
    body);
  const wrap = h('div', { class: 'sheet-wrap' }, back, sheet);
  $('#sheets').append(wrap);
  sheetDepth++;
  document.body.classList.add('no-scroll');
  requestAnimationFrame(() => wrap.classList.add('in'));
  let closed = false;
  const api_ = {
    el: sheet, body,
    close() {
      if (closed) return; closed = true;
      wrap.classList.remove('in');
      setTimeout(() => { wrap.remove(); sheetDepth--; if (!sheetDepth) document.body.classList.remove('no-scroll'); }, 320);
      document.removeEventListener('keydown', esc);
      onClose && onClose();
    },
  };
  const esc = (e) => { if (e.key === 'Escape') api_.close(); };
  document.addEventListener('keydown', esc);
  back.addEventListener('click', () => api_.close());
  return api_;
}

export function promptDialog({ title, placeholder = '', value = '', ok = 'Simpan', extra } = {}) {
  return new Promise((res) => {
    const input = h('input', { class: 'input', placeholder, value, maxlength: 60 });
    let done = false;
    const finish = (v) => { if (done) return; done = true; s.close(); res(v); };
    const content = h('div', { class: 'dlg' },
      input, extra || null,
      h('div', { class: 'dlg-actions' },
        h('button', { class: 'btn text', onclick: () => finish(null) }, 'Batal'),
        h('button', { class: 'btn filled', onclick: () => finish(input.value.trim() || null) }, ok)));
    const s = openSheet({ title, content, onClose: () => { if (!done) { done = true; res(null); } } });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') finish(input.value.trim() || null); });
    setTimeout(() => input.focus(), 350);
  });
}

export function confirmDialog({ title, text = '', ok = 'Ya', danger = false } = {}) {
  return new Promise((res) => {
    let done = false;
    const finish = (v) => { if (done) return; done = true; s.close(); res(v); };
    const s = openSheet({
      title,
      content: h('div', { class: 'dlg' }, text ? h('p', { class: 'muted' }, text) : null,
        h('div', { class: 'dlg-actions' },
          h('button', { class: 'btn text', onclick: () => finish(false) }, 'Batal'),
          h('button', { class: 'btn filled' + (danger ? ' danger' : ''), onclick: () => finish(true) }, ok))),
      onClose: () => { if (!done) { done = true; res(false); } },
    });
  });
}

export const empty = (ic, title, sub) =>
  h('div', { class: 'empty' }, h('div', { class: 'empty-ic', html: ic }), h('div', { class: 'empty-t' }, title), sub ? h('div', { class: 'muted' }, sub) : null);

export const errorBox = (msg, retry) =>
  h('div', { class: 'empty err' },
    h('div', { class: 'empty-t' }, 'Gagal memuat'),
    h('div', { class: 'muted' }, msg),
    retry ? h('button', { class: 'btn tonal', onclick: retry }, 'Coba lagi') : null);
