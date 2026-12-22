import { S, setSetting, save, saveNow, exportData, importData, resetAll, DEFAULT_SETTINGS } from './store.js';
import { applySettings, GROUPS, THEMES, getTheme, isIosTheme } from './themes.js';
import { LANGS, setLang } from './i18n.js';
import { setSleep } from './player.js';
import { h, $$, clear, openSheet, toast, confirmDialog, haptic, api } from './util.js';
import { icon } from './icons.js';
import { setChrome } from './ui-player.js';

const set = (k, v) => { setSetting(k, v); applySettings(); };

const row = (title, sub, control, ic) => h('div', { class: 'srow' },
  ic ? h('span', { class: 'sr-ic', html: icon(ic) }) : null,
  h('div', { class: 'sr-t' }, h('b', {}, title), sub ? h('small', {}, sub) : null), control);

const toggle = (k, onchg) => {
  const b = h('button', { class: 'switch' + (S.settings[k] ? ' on' : ''), role: 'switch', 'aria-checked': !!S.settings[k] },
    h('i'));
  b.addEventListener('click', () => { haptic(); const v = !S.settings[k]; b.classList.toggle('on', v); b.setAttribute('aria-checked', v); set(k, v); onchg && onchg(v); });
  return b;
};
const slider = (k, min, max, step, fmt = (v) => v) => {
  const out = h('span', { class: 'sv' }, fmt(S.settings[k]));
  const r = h('input', { type: 'range', class: 'range', min, max, step, value: S.settings[k] });
  const fill = () => r.style.setProperty('--f', ((r.value - min) / (max - min)) * 100 + '%');
  fill();
  r.addEventListener('input', () => { fill(); out.textContent = fmt(+r.value); set(k, +r.value); });
  return h('div', { class: 'sl' }, r, out);
};
const seg = (k, opts) => {
  const el = h('div', { class: 'seg sm' });
  el.style.setProperty('--n', opts.length);
  const paint = () => {
    el.style.setProperty('--i', Math.max(0, opts.findIndex((o) => o[0] === S.settings[k])));
    [...el.querySelectorAll('button')].forEach((b, i) => b.classList.toggle('on', opts[i][0] === S.settings[k]));
  };
  el.append(h('i', { class: 'seg-ind' }), ...opts.map(([v, l]) => h('button', { onclick: () => { haptic(); set(k, v); paint(); } }, l)));
  paint(); return el;
};
const select = (k, opts) => {
  const s = h('select', { class: 'select', onchange: (e) => set(k, e.target.value) }, opts.map(([v, l]) => h('option', { value: v, selected: S.settings[k] === v ? true : null }, l)));
  return s;
};
const btn = (label, fn, cls = 'tonal') => h('button', { class: 'btn sm ' + cls, onclick: fn }, label);

export function openThemePicker(onPick) {
  const q = h('input', { class: 'input search', type: 'search', placeholder: `Cari ${THEMES.length} tema…` });
  const list = h('div', { class: 'tp-list' });
  const draw = () => {
    clear(list);
    const term = q.value.trim().toLowerCase();
    GROUPS.forEach((g) => {
      const items = g.items.filter((t) => !term || t.name.toLowerCase().includes(term) || g.name.toLowerCase().includes(term));
      if (!items.length) return;
      list.append(h('div', { class: 'sec-t' }, g.name, h('small', { class: 'muted' }, ' ' + items.length)),
        h('div', { class: 'tgrid' }, items.map((t, i) => h('button', { class: 'tcard' + (S.settings.theme === t.id ? ' on' : ''), style: { '--d': Math.min(i, 12) * 25 + 'ms' }, onclick: () => { haptic(); if (isIosTheme(t.id)) set('design', 'ios'); set('theme', t.id); draw(); onPick && onPick(); } },
          h('div', { class: 'tprev', style: { background: `${t.fx ? t.fx + ',' : ''}${t.bg}` } },
            h('div', { class: 'tp-card', style: { background: t.s1, borderColor: t.glass ? 'rgba(255,255,255,.35)' : 'transparent', backdropFilter: t.glass ? 'blur(6px)' : '' } },
              h('i', { style: { background: t.tx } }), h('i', { class: 's', style: { background: t.mu } })),
            h('div', { class: 'tp-dock', style: { background: t.s2 } }, h('i', { style: { background: t.ac } }), h('i'), h('i'), h('i')),
            S.settings.theme === t.id ? h('span', { class: 'tp-ck', style: { background: t.ac }, html: icon('check') }) : null),
          h('div', { class: 'tn' }, t.name)))));
    });
  };
  q.addEventListener('input', draw);
  draw();
  openSheet({ title: 'Tema', full: true, content: h('div', { class: 'tp' }, q, list) });
}

export function settingsPage(root) {
  setChrome({ mode: 'dock', pillHidden: false });
  const themeName = h('small', {}, getTheme(S.settings.theme).name);
  const themeDot = h('i', { class: 'dotc' });
  const paintTheme = () => { const t = getTheme(S.settings.theme); themeName.textContent = t.name; themeDot.style.background = `linear-gradient(135deg, ${t.bg} 50%, ${S.settings.accent || t.ac} 50%)`; };
  paintTheme();

  const accent = h('input', { type: 'color', class: 'color', value: S.settings.accent || getTheme(S.settings.theme).ac });
  accent.addEventListener('input', () => set('accent', accent.value));
  const importIn = h('input', { type: 'file', accept: 'application/json', hidden: true });
  importIn.addEventListener('change', async () => {
    try { importData(await importIn.files[0].text()); toast('Data diimpor, memuat ulang…'); setTimeout(() => location.reload(), 700); } catch (e) { toast(e.message); }
  });

  const sec = (t, ...rows) => h('section', { class: 'ssec' }, h('div', { class: 'sec-t' }, t), h('div', { class: 'scard' }, rows));

  root.append(h('div', { class: 'view settings' },
    h('div', { class: 'page-head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Atur sesuai seleramu'), h('h1', {}, 'Settings'))),
    h('section', { class: 'ssec' }, h('div', { class: 'scard adcard' },
      h('div', { class: 'srow' }, h('span', { class: 'sr-ic shield', html: icon('shield') }),
        h('div', { class: 'sr-t' }, h('b', {}, 'Blokir iklan'), h('small', {}, 'Sembunyikan banner/iklan di halaman baca komik. Bisa juga diubah dari tombol perisai di reader.')),
        toggle('adblock')))),
    sec('Bahasa & gaya',
      row('Bahasa', 'Bahasa antarmuka aplikasi', h('select', { class: 'select', onchange: (e) => { setLang(e.target.value); } }, LANGS.map((l) => h('option', { value: l.code, selected: S.settings.lang === l.code ? true : null }, l.native))), 'info'),
      row('Gaya desain', 'Bentuk tampilan: Material atau iOS', seg('design', [['material', 'Material'], ['ios', 'iOS']]), 'palette')),
    sec('Tampilan',
      h('button', { class: 'srow tap theme-row', onclick: () => openThemePicker(paintTheme) }, h('span', { class: 'sr-ic', html: icon('palette') }),
        h('div', { class: 'sr-t' }, h('b', {}, 'Tema'), themeName), themeDot, h('span', { class: 'chev2', html: icon('down') })),
      row('Warna aksen', 'Timpa warna aksen tema', h('div', { class: 'row gap' }, accent, btn('Reset', () => { set('accent', ''); accent.value = getTheme(S.settings.theme).ac; paintTheme(); })), 'palette'),
      row('Animasi', 'Matikan untuk hemat baterai', toggle('motion'), 'info'),
      row('Ukuran huruf', null, slider('fontScale', 85, 125, 5, (v) => v + '%'), 'info'),
      row('Kelengkungan sudut', null, slider('radius', 0, 150, 10, (v) => v + '%'), 'info'),
      row('Intensitas blur kaca', 'Untuk tema Liquid Glass', slider('blur', 0, 50, 2, (v) => v + 'px'), 'info'),
      row('Kolom komik', null, seg('gridCols', [[2, '2'], [3, '3'], [4, '4']]), 'comic'),
      row('Gaya dock', null, seg('dockStyle', [['float', 'Melayang'], ['bar', 'Menempel']]), 'info'),
      row('Label dock', null, toggle('dockLabels'), 'info'),
      row('Getar (haptic)', 'Umpan balik saat menekan', toggle('haptics'), 'info')),
    sec('Pembaca komik',
      row('Lebar halaman', null, seg('readerWidth', [['full', 'Penuh'], ['720', 'Sedang'], ['520', 'Sempit']]), 'comic'),
      row('Jarak antar halaman', null, seg('readerGap', [[0, '0'], [6, '6'], [16, '16']]), 'comic'),
      row('Kecerahan gambar', null, slider('readerBright', 40, 100, 5, (v) => v + '%'), 'comic'),
      row('Layar penuh otomatis', 'Langsung layar penuh saat membaca', toggle('autoFullscreen'), 'fullscreen'),
      row('Layar tetap menyala', 'Cegah layar mati saat membaca', toggle('wakeLock'), 'fullscreen'),
      row('Kecepatan gulir otomatis', null, slider('autoScrollSpeed', 20, 300, 10, (v) => v + ' px/dtk'), 'scroll'),
      row('Kotak musik saat layar penuh', null, toggle('showBubble'), 'music'),
      row('Ukuran kotak musik', null, seg('bubbleSize', [['s', 'Kecil'], ['m', 'Sedang'], ['l', 'Besar']]), 'music')),
    sec('Musik',
      row('Putar otomatis', 'Lanjut ke lagu berikutnya', toggle('autoplayNext'), 'music'),
      row('Mode ulang bawaan', null, seg('repeat', [['off', 'Mati'], ['all', 'Semua'], ['one', 'Satu']]), 'repeat'),
      row('Wilayah musik', 'Memengaruhi hasil pencarian', select('region', [['ID', 'Indonesia'], ['US', 'Amerika'], ['GB', 'Inggris'], ['JP', 'Jepang'], ['KR', 'Korea'], ['BR', 'Brasil'], ['IN', 'India']]), 'music'),
      row('Timer tidur', 'Jeda musik otomatis', select('sleepTmp', [['0', 'Mati'], ['15', '15 menit'], ['30', '30 menit'], ['60', '60 menit']]), 'timer')),
    sec('Strike api',
      row('Tampilkan api strike', null, toggle('showStrike'), 'info'),
      row('Target harian', 'Aktivitas (chapter / lagu ≥1 mnt) per hari agar api menyala', slider('strikeGoal', 1, 10, 1, (v) => v + ' ch'), 'info')),
    sec('Anime',
      h('div', { class: 'srow' }, h('span', { class: 'sr-ic', html: icon('tv') }),
        h('div', { class: 'sr-t' }, h('b', {}, 'Layar penuh asli browser'), h('small', {}, 'Menyembunyikan bilah browser sepenuhnya, tapi Android menampilkan pop-up "keluar dari layar penuh" sebentar.')),
        toggle('nativeFs')),
      (() => {
        const inp = h('input', { class: 'input', type: 'url', inputmode: 'url', placeholder: 'https://nontonanime.id', value: S.settings.animeBase || '' });
        return h('div', { class: 'srow col' },
          h('div', { class: 'sr-t' }, h('b', {}, 'Alamat situs anime'), h('small', {}, 'Kosongkan untuk memakai alamat bawaan. Isi jika domain berganti atau diblokir.')),
          h('div', { class: 'row gap full' }, inp, btn('Simpan', () => { set('animeBase', inp.value.trim()); toast('Alamat disimpan'); })));
      })()),
    sec('Diagnosa',
      (() => {
        const inp = h('input', { class: 'input', type: 'text', placeholder: '/  atau  /anime/id/123  atau  /anime/id/123/episode/1', value: '/' });
        return h('div', { class: 'srow col' },
          h('div', { class: 'sr-t' }, h('b', {}, 'Bedah halaman anime'), h('small', {}, 'Melihat struktur halaman nontonanime lewat server. Kirim hasilnya jika episode/video tidak muncul.')),
          h('div', { class: 'row gap full' }, inp, btn('Bedah', async (e) => {
            const b = e.currentTarget; b.disabled = true;
            try {
              const d = await api('/anime/inspect', { path: inp.value.trim() || '/', base: S.settings.animeBase || '' });
              openSheet({ title: 'Struktur halaman', content: h('pre', { class: 'diag-pre' }, JSON.stringify(d, null, 1)) });
            } catch (er) { toast(er.message); }
            b.disabled = false;
          })));
      })(),
      row('Cek koneksi server', 'Tes akses ke Komiku & YouTube Music dari server', btn('Tes', async (e) => {
        const b = e.currentTarget; b.disabled = true;
        try {
          const d = await api('/diag');
          const lines = d.mock ? ['Mode demo'] : Object.entries(d).map(([k, v]) => `${v.ok ? '✅' : '❌'} ${k}: ${v.ok ? v.info : v.error} (${v.ms} ms)`);
          openSheet({ title: 'Diagnosa', content: h('div', { class: 'diag' }, lines.map((l) => h('p', { class: 'small' }, l))) });
        } catch (er) { toast(er.message); }
        b.disabled = false;
      }), 'info')),
    sec('Data',
      row('Ekspor data', 'Simpan library, playlist & pengaturan', btn('Ekspor', () => {
        const a = h('a', { href: URL.createObjectURL(new Blob([exportData()], { type: 'application/json' })), download: 'komikmusik-backup.json' }); a.click(); toast('Backup diunduh');
      }), 'download'),
      row('Impor data', 'Pulihkan dari file backup', btn('Impor', () => importIn.click()), 'upload'),
      row('Hapus riwayat & progres baca', null, btn('Hapus', async () => { if (await confirmDialog({ title: 'Hapus riwayat baca?', ok: 'Hapus', danger: true })) { S.lib.history = []; S.read = {}; S.prog = {}; save(); toast('Riwayat dihapus'); } }, 'danger-t'), 'trash'),
      row('Reset semua', 'Kembalikan ke awal', btn('Reset', async () => { if (await confirmDialog({ title: 'Reset semua data?', text: 'Library, playlist, strike dan pengaturan akan terhapus.', ok: 'Reset', danger: true })) { resetAll(); location.reload(); } }, 'danger-t'), 'trash'),
      importIn),
    h('div', { class: 'foot muted' }, `Komik & Musik · ${THEMES.length} tema`)));

  $$('select.select', root).forEach((s) => { if (s.options[0].value === '0' && s.options[1] && s.options[1].value === '15') s.addEventListener('change', () => { setSleep(+s.value); }); });
  return () => {};
}
