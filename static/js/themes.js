import { S } from './store.js';

const hex = (h, s, l) => {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return '#' + [f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, '0')).join('');
};

// [id, nama, mode, bg, s1, s2, teks, redup, aksen, fx?, glass?]
const T = (id, name, mode, bg, s1, s2, tx, mu, ac, fx = '', glass = false) => ({ id, name, mode, bg, s1, s2, tx, mu, ac, fx, glass });
const blob = (x, y, c, a = '55', w = 55, hh = 45) => `radial-gradient(${w}% ${hh}% at ${x}% ${y}%, ${c}${a}, transparent 70%)`;

const my = [
  T('mu-mono', 'Material You Hitam Putih', 'dark', '#0e0e0e', '#1a1a1a', '#272727', '#f2f2f2', '#a6a6a6', '#ffffff'),
  T('mu-mono-light', 'Material You Putih Hitam', 'light', '#fafafa', '#efefef', '#e2e2e2', '#111111', '#666666', '#000000'),
];
[['Ungu', 270], ['Biru', 215], ['Hijau', 140], ['Merah', 3], ['Oranye', 24], ['Pink', 332], ['Teal', 175], ['Kuning', 46], ['Indigo', 240], ['Cokelat', 22]].forEach(([n, h], i) => {
  const sat = n === 'Cokelat' ? 22 : 16;
  my.push(T('mu-' + n.toLowerCase(), 'Material You ' + n, 'dark', hex(h, sat - 4, 8), hex(h, sat, 12), hex(h, sat + 2, 18), hex(h, 20, 93), hex(h, 12, 68), hex(h, n === 'Cokelat' ? 45 : 80, 78)));
});
[['Ungu', 270], ['Biru', 215], ['Hijau', 140], ['Merah', 3], ['Pink', 332]].forEach(([n, h]) =>
  my.push(T('mu-l-' + n.toLowerCase(), 'Material You ' + n + ' Terang', 'light', hex(h, 45, 97), hex(h, 35, 93), hex(h, 30, 88), hex(h, 30, 12), hex(h, 15, 40), hex(h, 62, 40))));

const wh1 = 'rgba(255,255,255,.09)', wh2 = 'rgba(255,255,255,.17)';
const lg = [
  T('lg-aurora', 'Liquid Glass Aurora', 'dark', '#0b0b1a', wh1, wh2, '#f5f3ff', '#b6b2d6', '#c4b5fd', blob(12, 8, '#7c3aed', '99') + ',' + blob(92, 22, '#06b6d4', '88') + ',' + blob(50, 100, '#ec4899', '88', 70, 50), true),
  T('lg-ocean', 'Liquid Glass Samudra', 'dark', '#031a2b', wh1, wh2, '#e8fbff', '#9ec7d6', '#67e8f9', blob(10, 10, '#0ea5e9', '99') + ',' + blob(90, 40, '#14b8a6', '77') + ',' + blob(40, 100, '#3b82f6', '88', 70, 50), true),
  T('lg-sunset', 'Liquid Glass Senja', 'dark', '#1f0b1a', wh1, wh2, '#fff1e6', '#d9b0b0', '#fdba74', blob(90, 8, '#f97316', '99') + ',' + blob(8, 35, '#ec4899', '88') + ',' + blob(60, 100, '#a855f7', '77', 70, 50), true),
  T('lg-mint', 'Liquid Glass Mint', 'dark', '#04201a', wh1, wh2, '#eafff6', '#9fd1bf', '#6ee7b7', blob(10, 12, '#10b981', '99') + ',' + blob(95, 50, '#06b6d4', '66') + ',' + blob(40, 100, '#84cc16', '66', 70, 50), true),
  T('lg-rose', 'Liquid Glass Mawar', 'dark', '#240814', wh1, wh2, '#fff0f3', '#d9a8b4', '#fda4af', blob(85, 10, '#f43f5e', '99') + ',' + blob(10, 50, '#a855f7', '77') + ',' + blob(50, 100, '#fb923c', '66', 70, 50), true),
  T('lg-graphite', 'Liquid Glass Grafit', 'dark', '#0c0c0e', wh1, wh2, '#f4f4f5', '#a1a1aa', '#e4e4e7', blob(15, 10, '#64748b', '66') + ',' + blob(90, 60, '#475569', '55') + ',' + blob(40, 100, '#334155', '77', 70, 50), true),
  T('lg-light', 'Liquid Glass Cahaya', 'light', '#eef2ff', 'rgba(255,255,255,.55)', 'rgba(255,255,255,.85)', '#1e1b4b', '#5b5b88', '#4f46e5', blob(10, 10, '#a5b4fc', 'aa') + ',' + blob(92, 30, '#f0abfc', '88') + ',' + blob(40, 100, '#7dd3fc', 'aa', 70, 50), true),
  T('lg-dew', 'Liquid Glass Embun', 'light', '#ecfeff', 'rgba(255,255,255,.55)', 'rgba(255,255,255,.85)', '#083344', '#4b7a88', '#0891b2', blob(10, 10, '#67e8f9', 'aa') + ',' + blob(92, 40, '#86efac', '88') + ',' + blob(40, 100, '#93c5fd', 'aa', 70, 50), true),
  T('lg-candy', 'Liquid Glass Permen', 'light', '#fdf2f8', 'rgba(255,255,255,.55)', 'rgba(255,255,255,.85)', '#4a044e', '#8a5a8f', '#c026d3', blob(10, 10, '#f9a8d4', 'aa') + ',' + blob(92, 30, '#c4b5fd', '99') + ',' + blob(40, 100, '#fdba74', '88', 70, 50), true),
];

const amoled = [['Murni', '#ffffff'], ['Biru', '#4da3ff'], ['Merah', '#ff4d4d'], ['Hijau', '#3ddc84'], ['Ungu', '#b388ff'], ['Oranye', '#ff9f43'], ['Pink', '#ff6ec7'], ['Cyan', '#18ffff'], ['Kuning', '#ffd740'], ['Lime', '#c6ff00']]
  .map(([n, c]) => T('am-' + n.toLowerCase(), 'AMOLED ' + n, 'dark', '#000000', '#0b0b0b', '#171717', '#f5f5f5', '#9a9a9a', c));

const classic = [
  T('dracula', 'Dracula', 'dark', '#282a36', '#313442', '#44475a', '#f8f8f2', '#a4abd0', '#bd93f9'),
  T('nord', 'Nord', 'dark', '#2e3440', '#3b4252', '#434c5e', '#eceff4', '#a3adc2', '#88c0d0'),
  T('solar-d', 'Solarized Gelap', 'dark', '#002b36', '#073642', '#0e4755', '#eee8d5', '#93a1a1', '#268bd2'),
  T('solar-l', 'Solarized Terang', 'light', '#fdf6e3', '#eee8d5', '#e4dcc3', '#073642', '#657b83', '#268bd2'),
  T('gruv-d', 'Gruvbox Gelap', 'dark', '#282828', '#32302f', '#3c3836', '#ebdbb2', '#a89984', '#fabd2f'),
  T('gruv-l', 'Gruvbox Terang', 'light', '#fbf1c7', '#f2e5bc', '#ebdbb2', '#3c3836', '#7c6f64', '#b57614'),
  T('monokai', 'Monokai', 'dark', '#272822', '#2f302a', '#3e3d32', '#f8f8f2', '#a6a692', '#a6e22e'),
  T('tokyo', 'Tokyo Night', 'dark', '#1a1b26', '#1f2335', '#292e42', '#c0caf5', '#8089b3', '#7aa2f7'),
  T('rose-pine', 'Rosé Pine', 'dark', '#191724', '#1f1d2e', '#26233a', '#e0def4', '#908caa', '#ebbcba'),
  T('cat-mocha', 'Catppuccin Mocha', 'dark', '#1e1e2e', '#262637', '#313244', '#cdd6f4', '#a6adc8', '#cba6f7'),
  T('cat-macchiato', 'Catppuccin Macchiato', 'dark', '#24273a', '#2c3049', '#363a4f', '#cad3f5', '#a5adcb', '#f5bde6'),
  T('cat-frappe', 'Catppuccin Frappé', 'dark', '#303446', '#383c52', '#414559', '#c6d0f5', '#a5adce', '#ca9ee6'),
  T('cat-latte', 'Catppuccin Latte', 'light', '#eff1f5', '#e6e9ef', '#dce0e8', '#4c4f69', '#6c6f85', '#8839ef'),
  T('one-dark', 'One Dark', 'dark', '#282c34', '#2c313a', '#353b45', '#abb2bf', '#8b93a3', '#61afef'),
  T('ayu', 'Ayu Mirage', 'dark', '#1f2430', '#242b38', '#2d3544', '#cccac2', '#8a919e', '#ffcc66'),
  T('everforest', 'Everforest', 'dark', '#2d353b', '#343f44', '#3d484d', '#d3c6aa', '#9da9a0', '#a7c080'),
  T('kanagawa', 'Kanagawa', 'dark', '#1f1f28', '#2a2a37', '#363646', '#dcd7ba', '#9d9b8e', '#957fb8'),
  T('gh-dark', 'GitHub Gelap', 'dark', '#0d1117', '#161b22', '#21262d', '#e6edf3', '#8b949e', '#58a6ff'),
  T('gh-light', 'GitHub Terang', 'light', '#ffffff', '#f6f8fa', '#eaeef2', '#1f2328', '#656d76', '#0969da'),
  T('palenight', 'Palenight', 'dark', '#292d3e', '#303348', '#3a3f58', '#d6d9ee', '#8f93a9', '#c792ea'),
];

const unique = [
  T('sunset', 'Sunset', 'dark', '#1a0f1f', '#26172b', '#33203a', '#ffeede', '#c9a8b5', '#ff7a59', blob(90, 0, '#ff7a59', '55') + ',' + blob(0, 60, '#c026d3', '33')),
  T('ocean', 'Ocean Deep', 'dark', '#04141f', '#0a2230', '#10314a', '#e4f6ff', '#8fb5c9', '#2ec4f1', blob(80, 0, '#0ea5e9', '44') + ',' + blob(0, 90, '#0d9488', '33')),
  T('forest', 'Forest', 'dark', '#0c1a12', '#13261b', '#1b3526', '#e6f4e8', '#9ab8a1', '#6fd48a', blob(20, 0, '#22c55e', '33')),
  T('galaxy', 'Galaxy', 'dark', '#0b0720', '#150f33', '#1f1847', '#ece8ff', '#a79fcc', '#a78bfa', blob(10, 0, '#7c3aed', '66') + ',' + blob(100, 50, '#2563eb', '44')),
  T('sakura', 'Sakura', 'light', '#fff5f8', '#ffe8ef', '#ffd9e4', '#4a2230', '#9b6a7b', '#e8587f', blob(100, 0, '#fbcfe8', 'aa')),
  T('candy', 'Candy', 'light', '#fff7fd', '#ffe9f9', '#ffd9f2', '#3b1f3a', '#94689a', '#d946ef', blob(0, 0, '#fde68a', '88') + ',' + blob(100, 100, '#a5f3fc', '88')),
  T('cyberpunk', 'Cyberpunk', 'dark', '#0a0a14', '#14142a', '#1e1e3f', '#f4f4ff', '#9a9acc', '#ff2a6d', blob(0, 0, '#05d9e8', '44') + ',' + blob(100, 100, '#ff2a6d', '44')),
  T('matrix', 'Matrix', 'dark', '#000a03', '#04140a', '#082013', '#c8ffd8', '#5faa75', '#00ff66'),
  T('coffee', 'Coffee', 'dark', '#1c1410', '#2a1e17', '#38291f', '#f3e6d8', '#bba48f', '#d19a66'),
  T('lavender', 'Lavender', 'light', '#f6f3ff', '#ece6ff', '#e0d8fb', '#2a2147', '#7a6fa3', '#7c5cff'),
  T('mint', 'Mint', 'light', '#f0fbf6', '#e0f6ec', '#cdeedd', '#12342a', '#5a8a77', '#12a574'),
  T('spotify', 'Hijau Streaming', 'dark', '#121212', '#181818', '#282828', '#ffffff', '#b3b3b3', '#1db954'),
  T('ytm', 'Merah Musik', 'dark', '#030303', '#121212', '#212121', '#ffffff', '#aaaaaa', '#ff2d4f'),
  T('midnight', 'Midnight', 'dark', '#0a0e1a', '#111729', '#1a2238', '#e6ebff', '#8a95b8', '#5b8cff'),
  T('autumn', 'Autumn', 'dark', '#1f1410', '#2c1d16', '#3a271d', '#fbe9da', '#c4a38b', '#f08a24', blob(100, 0, '#f08a24', '33')),
  T('neon-tokyo', 'Neon Tokyo', 'dark', '#0b0618', '#160c2e', '#221245', '#fff0fa', '#b79ad6', '#00f0ff', blob(0, 0, '#ff00aa', '44') + ',' + blob(100, 90, '#00f0ff', '33')),
  T('desert', 'Desert', 'light', '#fbf3e4', '#f3e5c9', '#ead6ad', '#4a3418', '#8f7348', '#c4682b'),
  T('arctic', 'Arctic', 'light', '#f2f8fc', '#e3eff7', '#d3e4f0', '#12293a', '#5d7b91', '#1b8fd6'),
  T('lemonade', 'Lemonade', 'light', '#fffbe6', '#fff3b8', '#ffe98a', '#3d3300', '#8a7a1f', '#e0a800'),
  T('blood-moon', 'Blood Moon', 'dark', '#120506', '#1f0b0d', '#2d1215', '#ffe9e9', '#c49a9c', '#ff3b3b', blob(50, 0, '#991b1b', '55')),
];

// iOS: sistem warna Apple (terang & gelap) — memilih tema iOS otomatis menyalakan gaya desain iOS
const ios = [
  T('ios-light', 'iOS Terang', 'light', '#f2f2f7', '#ffffff', '#e5e5ea', '#000000', '#8e8e93', '#007aff'),
  T('ios-dark', 'iOS Gelap', 'dark', '#000000', '#1c1c1e', '#2c2c2e', '#ffffff', '#8e8e99', '#0a84ff'),
];
[['Hijau', '#34c759', '#30d158'], ['Merah', '#ff3b30', '#ff453a'], ['Oranye', '#ff9500', '#ff9f0a'], ['Pink', '#ff2d55', '#ff375f'], ['Ungu', '#af52de', '#bf5af2'], ['Teal', '#30b0c7', '#40c8e0'], ['Indigo', '#5856d6', '#5e5ce6'], ['Kuning', '#ffcc00', '#ffd60a']].forEach(([n, l, d]) => {
  ios.push(T('ios-l-' + n.toLowerCase(), 'iOS ' + n + ' Terang', 'light', '#f2f2f7', '#ffffff', '#e5e5ea', '#000000', '#8e8e93', l));
  ios.push(T('ios-d-' + n.toLowerCase(), 'iOS ' + n + ' Gelap', 'dark', '#000000', '#1c1c1e', '#2c2c2e', '#ffffff', '#8e8e99', d));
});
ios.push(T('ios-glass', 'iOS Kaca', 'dark', '#0a0a14', 'rgba(255,255,255,.1)', 'rgba(255,255,255,.18)', '#ffffff', '#b4b4c4', '#0a84ff', blob(10, 5, '#5e5ce6', '99') + ',' + blob(95, 30, '#30d5c8', '66') + ',' + blob(40, 100, '#ff375f', '66', 70, 50), true));
ios.push(T('ios-glass-light', 'iOS Kaca Terang', 'light', '#eaf1ff', 'rgba(255,255,255,.6)', 'rgba(255,255,255,.9)', '#0b1020', '#5b6478', '#007aff', blob(10, 5, '#a5b4fc', 'aa') + ',' + blob(95, 30, '#99f6e4', '88') + ',' + blob(40, 100, '#fbcfe8', '88', 70, 50), true));

export const GROUPS = [
  { name: 'iOS', items: ios },
  { name: 'Material You', items: my }, { name: 'Liquid Glass', items: lg },
  { name: 'AMOLED', items: amoled }, { name: 'Klasik', items: classic }, { name: 'Gradien & Unik', items: unique },
];
export const THEMES = GROUPS.flatMap((g) => g.items);
export const getTheme = (id) => THEMES.find((t) => t.id === id) || THEMES[0];

const lum = (c) => {
  const n = parseInt(c.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
};

export const isIosTheme = (id) => id.startsWith('ios-');

export function applyTheme() {
  const t = getTheme(S.settings.theme), r = document.documentElement, st = r.style;
  const ac = S.settings.accent || t.ac;
  const dark = t.mode === 'dark';
  const set = (k, v) => st.setProperty(k, v);
  set('--bg', t.bg); set('--s1', t.s1); set('--s2', t.s2); set('--tx', t.tx); set('--mu', t.mu);
  set('--ac', ac); set('--on', lum(ac) > 0.6 ? '#000' : '#fff');
  set('--fx', t.fx || 'none');
  set('--line', t.glass ? (dark ? 'rgba(255,255,255,.2)' : 'rgba(255,255,255,.8)') : dark ? 'rgba(255,255,255,.09)' : 'rgba(0,0,0,.09)');
  set('--shadow', dark ? 'rgba(0,0,0,.5)' : 'rgba(40,40,80,.18)');
  r.dataset.mode = t.mode;
  r.dataset.glass = t.glass ? '1' : '0';
  r.style.colorScheme = t.mode;
  let m = document.querySelector('meta[name=theme-color]');
  if (!m) { m = document.createElement('meta'); m.name = 'theme-color'; document.head.append(m); }
  m.content = t.bg;
}

export function applySettings() {
  const s = S.settings, r = document.documentElement;
  applyTheme();
  r.style.fontSize = (16 * s.fontScale) / 100 + 'px';
  r.style.setProperty('--rs', s.radius / 100);
  r.style.setProperty('--blur', s.blur + 'px');
  r.style.setProperty('--cols', s.gridCols);
  r.dataset.motion = s.motion ? 'on' : 'off';
  r.dataset.design = s.design === 'ios' ? 'ios' : 'material';
  r.dataset.dock = s.dockStyle;
  r.dataset.labels = s.dockLabels ? '1' : '0';
}
