import { S, on, streakInfo, dayKey, LEVELS } from './store.js';
import { h, openSheet, toast } from './util.js';
import { flameSvg } from './icons.js';

export function flameEl(info, size = 'sm') {
  const el = h('div', { class: 'flame ' + size, html: flameSvg() });
  paint(el, info);
  return el;
}
function paint(el, info) {
  const c = info.lv.c;
  el.style.setProperty('--f1', c[0]); el.style.setProperty('--f2', c[1]); el.style.setProperty('--f3', c[2]); el.style.setProperty('--f4', c[3]);
  el.style.setProperty('--fs', info.lv.scale);
  el.style.setProperty('--glow', Math.min(1, 0.25 + info.todayCount * 0.15 + info.level * 0.1));
  el.classList.toggle('ember', !info.done);
  el.dataset.level = info.level;
}

export function strikeChip() {
  const num = h('span', { class: 'sc-n' });
  const fl = flameEl(streakInfo(), 'sm');
  const chip = h('button', { class: 'strike-chip', onclick: openStrike, 'aria-label': 'Strike membaca' }, fl, num);
  const upd = () => {
    if (!chip.isConnected && chip._seen) return off();
    chip._seen = true;
    const i = streakInfo(); num.textContent = i.streak; paint(fl, i);
    chip.classList.toggle('hidden', !S.settings.showStrike);
    chip.classList.remove('bump'); void chip.offsetWidth; chip.classList.add('bump');
  };
  const o1 = on('strike', upd), o2 = on('settings', () => { chip.classList.toggle('hidden', !S.settings.showStrike); });
  const off = () => { o1(); o2(); };
  num.textContent = streakInfo().streak; chip.classList.toggle('hidden', !S.settings.showStrike);
  return chip;
}

export function strikeToast(info) {
  toast(`+1 chapter · Strike ${info.streak} hari${info.done ? '' : ` (${info.todayCount}/${info.goal} hari ini)`}`, { ms: 3200 });
}

export function openStrike() {
  const i = streakInfo(), st = S.strike;
  const hero = h('div', { class: 'st-hero' }, flameEl(i, 'xl'),
    h('div', { class: 'st-num' }, String(i.streak)),
    h('div', { class: 'st-lbl' }, i.streak === 1 ? 'hari beruntun' : 'hari beruntun'),
    h('div', { class: 'st-lv' }, i.lv.name));

  const pct = Math.min(1, i.todayCount / i.goal);
  const ring = h('div', { class: 'ring', style: { '--p': pct * 360 + 'deg' } }, h('span', {}, `${Math.min(i.todayCount, 99)}/${i.goal}`));
  const today = h('div', { class: 'st-today' }, ring, h('div', {},
    h('div', { class: 'st-t' }, i.done ? 'Target hari ini tercapai 🔥' : 'Target hari ini'),
    h('div', { class: 'muted' }, i.done ? 'Api tetap menyala, lanjutkan besok!' : `Baca chapter atau dengarkan lagu ${i.goal - i.todayCount} kali lagi agar api menyala.`)));

  let nextBox = null;
  if (i.next) {
    const need = i.next.min - i.streak;
    const prevMin = i.lv.min;
    const p = (i.streak - prevMin) / (i.next.min - prevMin);
    nextBox = h('div', { class: 'st-next' },
      h('div', { class: 'row' }, h('span', {}, `Menuju ${i.next.name}`), h('span', { class: 'muted' }, `${need} hari lagi`)),
      h('div', { class: 'bar' }, h('i', { style: { width: Math.max(4, p * 100) + '%' } })));
  }

  const cells = [];
  let max = 1;
  for (let d = 27; d >= 0; d--) max = Math.max(max, (st.days[dayKey(d)] || { n: 0 }).n);
  for (let d = 27; d >= 0; d--) {
    const day = st.days[dayKey(d)], n = day ? day.n : 0;
    const lv = n === 0 ? 0 : Math.min(4, 1 + Math.floor((n / max) * 3));
    cells.push(h('div', { class: 'hc l' + lv + (d === 0 ? ' today' : ''), title: `${dayKey(d)}: ${n} chapter` }));
  }
  const stats = h('div', { class: 'st-stats' },
    stat(st.best, 'Rekor strike'), stat(st.points, 'Poin api'), stat(st.total, 'Chapter dibaca'), stat(st.music || 0, 'Lagu didengar'));
  const lv = h('div', { class: 'st-levels' }, LEVELS.slice(1).map((l) =>
    h('div', { class: 'lvl' + (i.streak >= l.min ? ' got' : '') }, flameEl({ lv: l, todayCount: 1, level: 1, done: true }, 'xs'), h('b', {}, l.name), h('small', {}, l.min + ' hari'))));

  openSheet({
    title: 'Strike membaca',
    content: h('div', { class: 'strike' }, hero, today, nextBox, stats,
      h('div', { class: 'sec-t' }, '28 hari terakhir'), h('div', { class: 'heat' }, cells),
      h('div', { class: 'sec-t' }, 'Tingkatan api'), lv,
      h('p', { class: 'muted small' }, 'Strike bertambah lewat membaca (chapter dibaca sampai separuh halaman) dan mendengarkan musik (satu lagu diputar minimal 1 menit). Semakin sering, semakin besar apinya dan semakin banyak poin yang didapat.')),
  });
}
const stat = (n, l) => h('div', { class: 'stat' }, h('b', {}, String(n)), h('span', {}, l));
