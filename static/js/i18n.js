// Penerjemah antarmuka. Teks sumber = Bahasa Indonesia; bahasa lain diterapkan langsung pada DOM,
// jadi semua halaman (termasuk toast & sheet) ikut berganti tanpa mengubah kode tiap halaman.
// Menambah bahasa: tambahkan kode di LANGS, lalu satu kolom baru di tiap baris D dan P.
import { S, setSetting } from './store.js';
import { THEMES } from './themes.js';

export const LANGS = [
  { code: 'id', name: 'Indonesia', native: 'Bahasa Indonesia' },
  { code: 'en', name: 'English', native: 'English' },
  { code: 'es', name: 'Spanish', native: 'Español' },
  { code: 'ja', name: 'Japanese', native: '日本語' },
];
const IDX = { id: 0, en: 1, es: 2, ja: 3 };

// [id, en, es, ja]
const D = [
  ['Komik', 'Comics', 'Cómics', 'コミック'],
  ['Musik', 'Music', 'Música', '音楽'],
  ['Library', 'Library', 'Biblioteca', 'ライブラリ'],
  ['Settings', 'Settings', 'Ajustes', '設定'],
  ['Navigasi utama', 'Main navigation', 'Navegación principal', 'メインナビゲーション'],
  ['Acak', 'Random', 'Aleatorio', 'ランダム'],
  ['Psikologis', 'Psychological', 'Psicológico', 'サイコロジカル'],
  ['Olahraga', 'Sports', 'Deportes', 'スポーツ'],
  ['Sejarah', 'Historical', 'Histórico', '歴史'],
  ['Cari judul komik…', 'Search comic titles…', 'Buscar cómics…', 'コミックを検索…'],
  ['Jelajahi', 'Explore', 'Explorar', '探す'],
  ['Acak ulang', 'Shuffle again', 'Mezclar de nuevo', 'もう一度シャッフル'],
  ['Cari', 'Search', 'Buscar', '検索'],
  ['Lanjut membaca', 'Continue reading', 'Seguir leyendo', '続きを読む'],
  ['Belum ada komik', 'No comics yet', 'Aún no hay cómics', 'コミックがありません'],
  ['Coba genre lain.', 'Try another genre.', 'Prueba otro género.', '別のジャンルをお試しください。'],
  ['Komik diacak ulang', 'Comics reshuffled', 'Cómics mezclados', 'コミックをシャッフルしました'],
  ['Tidak ditemukan', 'Not found', 'No encontrado', '見つかりません'],
  ['Kembali', 'Back', 'Atrás', '戻る'],
  ['Disimpan ke library', 'Saved to library', 'Guardado en la biblioteca', 'ライブラリに保存しました'],
  ['Dihapus dari library', 'Removed from library', 'Eliminado de la biblioteca', 'ライブラリから削除しました'],
  ['Simpan', 'Save', 'Guardar', '保存'],
  ['Mulai baca Ch. 1', 'Start reading Ch. 1', 'Empezar Cap. 1', '第1話から読む'],
  ['Tidak ada sinopsis.', 'No synopsis.', 'Sin sinopsis.', 'あらすじはありません。'],
  ['Chapter', 'Chapter', 'Capítulo', 'チャプター'],
  ['Belum ada chapter', 'No chapters yet', 'Aún no hay capítulos', 'チャプターがありません'],
  ['Ch. 1 di atas', 'Ch. 1 on top', 'Cap. 1 arriba', '第1話が上'],
  ['Terbaru di atas', 'Newest on top', 'Más reciente arriba', '最新が上'],
  ['Daftar chapter', 'Chapter list', 'Lista de capítulos', 'チャプター一覧'],
  ['Komik serupa', 'Similar comics', 'Cómics similares', '似たコミック'],
  ['Memuat…', 'Loading…', 'Cargando…', '読み込み中…'],
  ['Chapter sebelumnya', 'Previous chapter', 'Capítulo anterior', '前のチャプター'],
  ['Chapter berikutnya', 'Next chapter', 'Capítulo siguiente', '次のチャプター'],
  ['Layar penuh', 'Fullscreen', 'Pantalla completa', 'フルスクリーン'],
  ['Gulir otomatis', 'Auto-scroll', 'Desplazamiento automático', '自動スクロール'],
  ['Pemblokir iklan aktif', 'Ad blocker on', 'Bloqueador de anuncios activado', '広告ブロック オン'],
  ['Pemblokir iklan mati', 'Ad blocker off', 'Bloqueador de anuncios desactivado', '広告ブロック オフ'],
  ['Blokir iklan', 'Block ads', 'Bloquear anuncios', '広告をブロック'],
  ['Keluar layar penuh', 'Exit fullscreen', 'Salir de pantalla completa', 'フルスクリーンを終了'],
  ['Ini chapter terakhir', 'This is the last chapter', 'Este es el último capítulo', '最後のチャプターです'],
  ['Ini chapter pertama', 'This is the first chapter', 'Este es el primer capítulo', '最初のチャプターです'],
  ['Pilih chapter', 'Choose chapter', 'Elegir capítulo', 'チャプターを選択'],
  ['Chapter selesai', 'Chapter finished', 'Capítulo terminado', 'チャプター読了'],
  ['Kamu sudah sampai chapter terakhir', 'You reached the last chapter', 'Llegaste al último capítulo', '最後のチャプターまで読みました'],
  ['Sebelumnya', 'Previous', 'Anterior', '前へ'],
  ['Berikutnya', 'Next', 'Siguiente', '次へ'],
  ['Muat ulang', 'Reload', 'Recargar', '再読み込み'],
  ['Halaman tidak ditemukan', 'Page not found', 'Página no encontrada', 'ページが見つかりません'],
  ['Chapter ini kosong atau gagal di-scrape.', 'This chapter is empty or failed to load.', 'Este capítulo está vacío o no se pudo cargar.', 'このチャプターは空か、読み込みに失敗しました。'],
  ['Playlist', 'Playlists', 'Listas', 'プレイリスト'],
  ['Disukai', 'Liked', 'Me gusta', 'お気に入り'],
  ['Riwayat', 'History', 'Historial', '履歴'],
  ['Playlist baru', 'New playlist', 'Nueva lista', '新しいプレイリスト'],
  ['Playlist dibuat', 'Playlist created', 'Lista creada', 'プレイリストを作成しました'],
  ['Lagu Disukai', 'Liked Songs', 'Canciones que me gustan', 'お気に入りの曲'],
  ['Buat playlist', 'Create playlist', 'Crear lista', 'プレイリストを作成'],
  ['Belum ada komik tersimpan', 'No saved comics yet', 'Aún no hay cómics guardados', '保存したコミックはありません'],
  ['Tekan ikon bookmark di halaman komik.', 'Tap the bookmark icon on a comic page.', 'Toca el icono de marcador en la página del cómic.', 'コミックのページでブックマークをタップしてください。'],
  ['Belum ada riwayat baca', 'No reading history yet', 'Aún no hay historial de lectura', '閲覧履歴はありません'],
  ['Lanjut', 'Continue', 'Continuar', '続ける'],
  ['Hapus riwayat?', 'Clear history?', '¿Borrar historial?', '履歴を削除しますか？'],
  ['Hapus', 'Delete', 'Eliminar', '削除'],
  ['Hapus riwayat', 'Clear history', 'Borrar historial', '履歴を削除'],
  ['Koleksimu', 'Your collection', 'Tu colección', 'あなたのコレクション'],
  ['baru saja', 'just now', 'justo ahora', 'たった今'],
  ['Belum ada lagu disukai', 'No liked songs yet', 'Aún no hay canciones favoritas', 'お気に入りの曲はありません'],
  ['Tekan ikon hati pada lagu.', 'Tap the heart icon on a song.', 'Toca el corazón en una canción.', '曲のハートをタップしてください。'],
  ['Putar', 'Play', 'Reproducir', '再生'],
  ['Playlist tidak ditemukan', 'Playlist not found', 'Lista no encontrada', 'プレイリストが見つかりません'],
  ['Playlist kosong', 'Empty playlist', 'Lista vacía', 'プレイリストは空です'],
  ['Cari lagu di tab Musik lalu tekan ikon + untuk menambahkan.', 'Find songs in the Music tab and tap + to add them.', 'Busca canciones en Música y toca + para añadirlas.', '音楽タブで曲を探し、＋で追加してください。'],
  ['Ubah nama', 'Rename', 'Renombrar', '名前を変更'],
  ['Cari lagu, artis…', 'Search songs, artists…', 'Buscar canciones, artistas…', '曲やアーティストを検索…'],
  ['Dengarkan', 'Listen', 'Escucha', '聴く'],
  ['Putar acak', 'Shuffle play', 'Reproducción aleatoria', 'シャッフル再生'],
  ['Segarkan', 'Refresh', 'Actualizar', '更新'],
  ['Jelajahi semua lagu', 'Browse all songs', 'Explorar todas las canciones', 'すべての曲を探す'],
  ['Tidak ada hasil', 'No results', 'Sin resultados', '結果がありません'],
  ['Putar semua', 'Play all', 'Reproducir todo', 'すべて再生'],
  ['Mode demo — pemutar simulasi (tanpa suara)', 'Demo mode — simulated player (no sound)', 'Modo demo: reproductor simulado (sin sonido)', 'デモモード — 模擬プレーヤー（音なし）'],
  ['Lagu ini tidak bisa diputar', 'This song cannot be played', 'No se puede reproducir esta canción', 'この曲は再生できません'],
  [' — lanjut ke berikutnya', ' — skipping to next', ' — pasando a la siguiente', ' — 次の曲へ'],
  ['Timer tidur dimatikan', 'Sleep timer off', 'Temporizador desactivado', 'スリープタイマーをオフにしました'],
  ['Timer tidur selesai — musik dijeda', 'Sleep timer done — music paused', 'Temporizador terminado: música en pausa', 'スリープタイマー終了 — 一時停止しました'],
  ['Tema', 'Theme', 'Tema', 'テーマ'],
  ['Data diimpor, memuat ulang…', 'Data imported, reloading…', 'Datos importados, recargando…', 'データを読み込みました。再読み込み中…'],
  ['Atur sesuai seleramu', 'Make it yours', 'Personalízalo', 'お好みに設定'],
  ['Sembunyikan banner/iklan di halaman baca komik. Bisa juga diubah dari tombol perisai di reader.', 'Hide banners and ads in the comic reader. You can also toggle it with the shield button in the reader.', 'Oculta banners y anuncios al leer cómics. También puedes cambiarlo con el botón del escudo.', 'リーダーのバナーや広告を非表示にします。リーダー内の盾ボタンでも切り替えられます。'],
  ['Tampilan', 'Appearance', 'Apariencia', '外観'],
  ['Warna aksen', 'Accent color', 'Color de acento', 'アクセントカラー'],
  ['Timpa warna aksen tema', 'Override the theme accent', 'Reemplaza el acento del tema', 'テーマのアクセントを上書き'],
  ['Reset', 'Reset', 'Restablecer', 'リセット'],
  ['Animasi', 'Animations', 'Animaciones', 'アニメーション'],
  ['Matikan untuk hemat baterai', 'Turn off to save battery', 'Desactiva para ahorrar batería', 'オフにすると電池を節約できます'],
  ['Ukuran huruf', 'Text size', 'Tamaño de texto', '文字サイズ'],
  ['Kelengkungan sudut', 'Corner roundness', 'Redondez de esquinas', '角の丸み'],
  ['Intensitas blur kaca', 'Glass blur intensity', 'Intensidad del desenfoque', 'ガラスのぼかし強度'],
  ['Untuk tema Liquid Glass', 'For Liquid Glass themes', 'Para temas Liquid Glass', 'Liquid Glassテーマ用'],
  ['Kolom komik', 'Comic columns', 'Columnas de cómics', 'コミックの列数'],
  ['Gaya dock', 'Dock style', 'Estilo del dock', 'ドックのスタイル'],
  ['Melayang', 'Floating', 'Flotante', 'フローティング'],
  ['Menempel', 'Attached', 'Fijo', '固定'],
  ['Label dock', 'Dock labels', 'Etiquetas del dock', 'ドックのラベル'],
  ['Getar (haptic)', 'Haptics', 'Vibración háptica', '触覚フィードバック'],
  ['Umpan balik saat menekan', 'Feedback when tapping', 'Respuesta al tocar', 'タップ時のフィードバック'],
  ['Pembaca komik', 'Comic reader', 'Lector de cómics', 'コミックリーダー'],
  ['Lebar halaman', 'Page width', 'Ancho de página', 'ページ幅'],
  ['Penuh', 'Full', 'Completo', 'フル'],
  ['Sedang', 'Medium', 'Medio', '中'],
  ['Sempit', 'Narrow', 'Estrecho', '狭い'],
  ['Jarak antar halaman', 'Page spacing', 'Espacio entre páginas', 'ページ間隔'],
  ['Kecerahan gambar', 'Image brightness', 'Brillo de imagen', '画像の明るさ'],
  ['Layar penuh otomatis', 'Auto fullscreen', 'Pantalla completa automática', '自動フルスクリーン'],
  ['Langsung layar penuh saat membaca', 'Go fullscreen when reading', 'Pantalla completa al leer', '読む時に自動でフルスクリーン'],
  ['Layar tetap menyala', 'Keep screen on', 'Mantener pantalla encendida', '画面を点灯したままにする'],
  ['Cegah layar mati saat membaca', 'Prevent the screen from sleeping while reading', 'Evita que la pantalla se apague al leer', '読書中に画面が消えないようにします'],
  ['Kecepatan gulir otomatis', 'Auto-scroll speed', 'Velocidad de desplazamiento', '自動スクロール速度'],
  ['Kotak musik saat layar penuh', 'Music box in fullscreen', 'Cuadro de música en pantalla completa', 'フルスクリーン時のミュージックボックス'],
  ['Ukuran kotak musik', 'Music box size', 'Tamaño del cuadro de música', 'ミュージックボックスの大きさ'],
  ['Kecil', 'Small', 'Pequeño', '小'],
  ['Besar', 'Large', 'Grande', '大'],
  ['Putar otomatis', 'Autoplay', 'Reproducción automática', '自動再生'],
  ['Lanjut ke lagu berikutnya', 'Continue to the next song', 'Pasar a la siguiente canción', '次の曲へ自動で進む'],
  ['Mode ulang bawaan', 'Default repeat mode', 'Modo de repetición', '既定のリピート'],
  ['Mati', 'Off', 'Apagado', 'オフ'],
  ['Semua', 'All', 'Todo', 'すべて'],
  ['Satu', 'One', 'Una', '1曲'],
  ['Wilayah musik', 'Music region', 'Región de música', '音楽の地域'],
  ['Memengaruhi hasil pencarian', 'Affects search results', 'Afecta los resultados de búsqueda', '検索結果に影響します'],
  ['Amerika', 'United States', 'Estados Unidos', 'アメリカ'],
  ['Inggris', 'United Kingdom', 'Reino Unido', 'イギリス'],
  ['Jepang', 'Japan', 'Japón', '日本'],
  ['Korea', 'Korea', 'Corea', '韓国'],
  ['Brasil', 'Brazil', 'Brasil', 'ブラジル'],
  ['Timer tidur', 'Sleep timer', 'Temporizador', 'スリープタイマー'],
  ['Jeda musik otomatis', 'Pause music automatically', 'Pausa la música automáticamente', '音楽を自動で一時停止'],
  ['Strike api', 'Fire streak', 'Racha de fuego', 'ファイアストリーク'],
  ['Tampilkan api strike', 'Show streak flame', 'Mostrar la llama de racha', 'ストリークの炎を表示'],
  ['Target harian', 'Daily goal', 'Meta diaria', '1日の目標'],
  ['Aktivitas (chapter / lagu ≥1 mnt) per hari agar api menyala', 'Activities per day (chapter / song ≥1 min) to keep the flame lit', 'Actividades al día (capítulo / canción ≥1 min) para mantener la llama', '炎を灯す1日の活動数（チャプター／1分以上の曲）'],
  ['Data', 'Data', 'Datos', 'データ'],
  ['Ekspor data', 'Export data', 'Exportar datos', 'データを書き出す'],
  ['Simpan library, playlist & pengaturan', 'Save library, playlists & settings', 'Guarda biblioteca, listas y ajustes', 'ライブラリ・プレイリスト・設定を保存'],
  ['Ekspor', 'Export', 'Exportar', '書き出し'],
  ['Backup diunduh', 'Backup downloaded', 'Copia descargada', 'バックアップをダウンロードしました'],
  ['Impor data', 'Import data', 'Importar datos', 'データを読み込む'],
  ['Pulihkan dari file backup', 'Restore from a backup file', 'Restaurar desde una copia', 'バックアップから復元'],
  ['Impor', 'Import', 'Importar', '読み込み'],
  ['Hapus riwayat & progres baca', 'Clear history & reading progress', 'Borrar historial y progreso', '履歴と読書の進捗を削除'],
  ['Hapus riwayat baca?', 'Clear reading history?', '¿Borrar el historial de lectura?', '閲覧履歴を削除しますか？'],
  ['Riwayat dihapus', 'History cleared', 'Historial borrado', '履歴を削除しました'],
  ['Reset semua', 'Reset everything', 'Restablecer todo', 'すべてリセット'],
  ['Kembalikan ke awal', 'Restore defaults', 'Volver al inicio', '初期状態に戻す'],
  ['Reset semua data?', 'Reset all data?', '¿Restablecer todos los datos?', 'すべてのデータをリセットしますか？'],
  ['Library, playlist, strike dan pengaturan akan terhapus.', 'Library, playlists, streaks and settings will be erased.', 'Se borrarán biblioteca, listas, rachas y ajustes.', 'ライブラリ、プレイリスト、ストリーク、設定が削除されます。'],
  ['File bukan backup aplikasi ini', 'This file is not a backup of this app', 'Este archivo no es una copia de esta app', 'このアプリのバックアップではありません'],
  ['Bahasa', 'Language', 'Idioma', '言語'],
  ['Bahasa antarmuka aplikasi', 'App interface language', 'Idioma de la interfaz', 'アプリの表示言語'],
  ['Gaya desain', 'Design style', 'Estilo de diseño', 'デザインスタイル'],
  ['Bentuk tampilan: Material atau iOS', 'Look and feel: Material or iOS', 'Apariencia: Material o iOS', '見た目：MaterialまたはiOS'],
  ['Bara', 'Ember', 'Brasa', '残り火'],
  ['Percikan', 'Spark', 'Chispa', '火花'],
  ['Api Menyala', 'Lit Flame', 'Llama encendida', '燃える炎'],
  ['Api Besar', 'Big Flame', 'Gran llama', '大きな炎'],
  ['Membara', 'Blazing', 'Ardiente', '燃え盛る'],
  ['Api Biru', 'Blue Flame', 'Llama azul', '青い炎'],
  ['Legenda', 'Legend', 'Leyenda', '伝説'],
  ['Strike membaca', 'Reading streak', 'Racha de lectura', '読書ストリーク'],
  ['hari beruntun', 'day streak', 'días seguidos', '日連続'],
  ['Target hari ini tercapai 🔥', "Today's goal reached 🔥", 'Meta de hoy cumplida 🔥', '今日の目標を達成 🔥'],
  ['Target hari ini', "Today's goal", 'Meta de hoy', '今日の目標'],
  ['Api tetap menyala, lanjutkan besok!', 'The flame is still burning, continue tomorrow!', '¡La llama sigue encendida, continúa mañana!', '炎は灯ったまま。明日も続けましょう！'],
  ['Rekor strike', 'Best streak', 'Mejor racha', '最長ストリーク'],
  ['Poin api', 'Fire points', 'Puntos de fuego', 'ファイアポイント'],
  ['Chapter dibaca', 'Chapters read', 'Capítulos leídos', '読んだチャプター'],
  ['Lagu didengar', 'Songs heard', 'Canciones escuchadas', '聴いた曲'],
  ['28 hari terakhir', 'Last 28 days', 'Últimos 28 días', '直近28日'],
  ['Tingkatan api', 'Flame levels', 'Niveles de llama', '炎のレベル'],
  ['Strike bertambah lewat membaca (chapter dibaca sampai separuh halaman) dan mendengarkan musik (satu lagu diputar minimal 1 menit). Semakin sering, semakin besar apinya dan semakin banyak poin yang didapat.', 'Your streak grows by reading (a chapter counts once you pass half of it) and by listening to music (a song counts after 1 minute). The more you do, the bigger the flame and the more points you earn.', 'La racha crece al leer (un capítulo cuenta al pasar la mitad) y al escuchar música (una canción cuenta tras 1 minuto). Cuanto más lo hagas, mayor será la llama y más puntos ganarás.', 'ストリークは読書（チャプターの半分まで読むと加算）と音楽鑑賞（1曲1分以上）で増えます。続けるほど炎が大きくなり、ポイントも増えます。'],
  ['Putar/jeda', 'Play/pause', 'Reproducir/pausar', '再生/一時停止'],
  ['Suka', 'Like', 'Me gusta', 'いいね'],
  ['Putar musik', 'Play music', 'Reproducir música', '音楽を再生'],
  ['Memuat musik…', 'Loading music…', 'Cargando música…', '音楽を読み込み中…'],
  ['Musik dimatikan', 'Music turned off', 'Música apagada', '音楽をオフにしました'],
  ['Matikan', 'Turn off', 'Apagar', 'オフにする'],
  ['Ulangi', 'Repeat', 'Repetir', 'リピート'],
  ['Timer', 'Timer', 'Temporizador', 'タイマー'],
  ['Antrean', 'Queue', 'Cola', 'キュー'],
  ['Matikan timer', 'Turn off timer', 'Apagar temporizador', 'タイマーをオフ'],
  ['Simpan ke playlist', 'Save to playlist', 'Guardar en lista', 'プレイリストに保存'],
  ['Nama playlist', 'Playlist name', 'Nombre de la lista', 'プレイリスト名'],
  ['Buat', 'Create', 'Crear', '作成'],
  ['Menu', 'Menu', 'Menú', 'メニュー'],
  ['Batal', 'Cancel', 'Cancelar', 'キャンセル'],
  ['Gagal memuat', 'Failed to load', 'Error al cargar', '読み込みに失敗しました'],
  ['Coba lagi', 'Try again', 'Reintentar', '再試行'],
  ['Server terlalu lama merespons (timeout)', 'The server took too long to respond (timeout)', 'El servidor tardó demasiado (tiempo agotado)', 'サーバーの応答が遅すぎます（タイムアウト）'],
  ['Tidak bisa terhubung ke server', 'Cannot connect to the server', 'No se puede conectar al servidor', 'サーバーに接続できません'],
  // nama tema (kata per kata, lihat THEME_WORDS)
  ['Material You', 'Material You', 'Material You', 'Material You'],
  ['Gradien & Unik', 'Gradients & Unique', 'Degradados y únicos', 'グラデーション＆ユニーク'],
  ['Klasik', 'Classic', 'Clásicos', 'クラシック'],
  ['iOS', 'iOS', 'iOS', 'iOS'],
  ['Material', 'Material', 'Material', 'Material'],
  ['Bahasa & gaya', 'Language & style', 'Idioma y estilo', '言語とスタイル'],
  ['Diagnosa', 'Diagnostics', 'Diagnóstico', '診断'],
  ['Cek koneksi server', 'Check server connection', 'Comprobar conexión del servidor', 'サーバー接続を確認'],
  ['Tes akses ke Komiku & YouTube Music dari server', 'Test server access to Komiku & YouTube Music', 'Prueba el acceso a Komiku y YouTube Music', 'KomikuとYouTube Musicへの接続をテスト'],
  ['Tes', 'Test', 'Probar', 'テスト'],
  ['Mode demo', 'Demo mode', 'Modo demo', 'デモモード'],
  ['Anime', 'Anime', 'Anime', 'アニメ'],
  ['Tonton', 'Watch', 'Ver', '観る'],
  ['Cari judul anime…', 'Search anime titles…', 'Buscar anime…', 'アニメを検索…'],
  ['Lanjut nonton', 'Continue watching', 'Seguir viendo', '続きを見る'],
  ['Belum ada anime', 'No anime yet', 'Aún no hay anime', 'アニメがありません'],
  ['Coba muat ulang.', 'Try reloading.', 'Prueba a recargar.', '再読み込みしてください。'],
  ['Muat ulang', 'Reload', 'Recargar', '再読み込み'],
  ['Mulai nonton', 'Start watching', 'Empezar a ver', '視聴を開始'],
  ['Daftar episode', 'Episode list', 'Lista de episodios', 'エピソード一覧'],
  ['Belum ada episode', 'No episodes yet', 'Aún no hay episodios', 'エピソードがありません'],
  ['Ep. 1 di atas', 'Ep. 1 on top', 'Ep. 1 arriba', '第1話が上'],
  ['Video tidak ditemukan', 'Video not found', 'Vídeo no encontrado', '動画が見つかりません'],
  ['Server ini tidak memberi tautan video otomatis.', 'This server gave no automatic video link.', 'Este servidor no dio un enlace de vídeo automático.', 'このサーバーは動画リンクを返しませんでした。'],
  ['Video gagal diputar. Coba server lain atau buka di situs asli.', 'Video failed to play. Try another server or open the original site.', 'No se pudo reproducir. Prueba otro servidor o abre el sitio original.', '再生できません。別のサーバーか元サイトをお試しください。'],
  ['Buka di situs asli', 'Open on original site', 'Abrir en el sitio original', '元のサイトで開く'],
  ['Domain Kuramanime sering berganti atau diblokir. Isi alamat situs yang aktif di Settings → Anime, atau jalankan server dengan KURAMA_PROXY.', 'Kuramanime domains often change or get blocked. Enter the active site address in Settings → Anime, or run the server with KURAMA_PROXY.', 'Los dominios de Kuramanime cambian o se bloquean a menudo. Introduce la dirección activa en Ajustes → Anime, o ejecuta el servidor con KURAMA_PROXY.', 'Kuramanimeのドメインはよく変わったりブロックされます。設定 → アニメに有効なアドレスを入力するか、KURAMA_PROXYでサーバーを起動してください。'],
  ['Buka Settings', 'Open Settings', 'Abrir Ajustes', '設定を開く'],
  ['Alamat situs Kuramanime', 'Kuramanime site address', 'Dirección de Kuramanime', 'Kuramanimeのアドレス'],
  ['Kosongkan untuk memakai alamat bawaan. Isi jika domain berganti atau diblokir.', 'Leave empty to use the default address. Fill in if the domain changed or is blocked.', 'Déjalo vacío para usar la predeterminada. Rellénalo si el dominio cambió o está bloqueado.', '空欄なら既定のアドレスを使います。ドメインが変わったりブロックされた場合に入力してください。'],
  ['Alamat disimpan', 'Address saved', 'Dirección guardada', 'アドレスを保存しました'],
  ['Situs anime bisa berganti domain, diblokir, atau memasang pengaman Cloudflare. Isi alamat situs yang aktif di Settings → Anime, atau jalankan server dengan ANIME_PROXY.', 'The anime site may change domain, be blocked, or use Cloudflare protection. Enter the active site address in Settings → Anime, or run the server with ANIME_PROXY.', 'El sitio de anime puede cambiar de dominio, bloquearse o usar protección de Cloudflare. Introduce la dirección activa en Ajustes → Anime, o ejecuta el servidor con ANIME_PROXY.', 'アニメサイトはドメイン変更、ブロック、Cloudflare保護がある場合があります。設定 → アニメに有効なアドレスを入力するか、ANIME_PROXYでサーバーを起動してください。'],
  ['Alamat situs anime', 'Anime site address', 'Dirección del sitio de anime', 'アニメサイトのアドレス'],
  ['Halaman ini tidak memberi tautan video.', 'This page gave no video link.', 'Esta página no dio un enlace de vídeo.', 'このページには動画リンクがありません。'],
  ['Bedah halaman anime', 'Inspect anime page', 'Inspeccionar página de anime', 'アニメページを調べる'],
  ['Melihat struktur halaman avanime lewat server. Kirim hasilnya jika episode/video tidak muncul.', 'Inspect the avanime page structure via the server. Send the result if episodes/videos do not appear.', 'Inspecciona la estructura de la página. Envía el resultado si no aparecen episodios o vídeos.', 'サーバー経由でページ構造を確認します。エピソードや動画が出ない場合は結果を送ってください。'],
  ['Bedah', 'Inspect', 'Inspeccionar', '調べる'],
  ['Struktur halaman', 'Page structure', 'Estructura de la página', 'ページ構造'],
  ['Tidak bisa diputar di sini. Pakai tautan unduh di bawah.', 'Cannot play here. Use the download links below.', 'No se puede reproducir aquí. Usa los enlaces de descarga.', 'ここでは再生できません。下のダウンロードリンクをご利用ください。'],
  ['Tidak ada pilihan', 'No options', 'Sin opciones', '選択肢がありません'],
];

// pola dengan angka / teks dinamis: [regex sumber, en, es, ja] — $1, $2 = grup tangkapan
const P = [
  [/^(\d+) chapter$/, '$1 chapters', '$1 capítulos', '$1 チャプター'],
  [/^(\d+) lagu$/, '$1 songs', '$1 canciones', '$1 曲'],
  [/^(\d+) mnt lalu$/, '$1 min ago', 'hace $1 min', '$1分前'],
  [/^(\d+) jam lalu$/, '$1 h ago', 'hace $1 h', '$1時間前'],
  [/^(\d+) hari lalu$/, '$1 d ago', 'hace $1 d', '$1日前'],
  [/^Tidak ada komik untuk “(.*)”\.$/, 'No comics for “$1”.', 'No hay cómics para “$1”.', '「$1」のコミックはありません。'],
  [/^Coba kata kunci lain untuk “(.*)”\.$/, 'Try another keyword for “$1”.', 'Prueba otra palabra para “$1”.', '「$1」の別のキーワードをお試しください。'],
  [/^Hasil untuk “(.*)”$/, 'Results for “$1”', 'Resultados de “$1”', '「$1」の結果'],
  [/^Hapus “(.*)”\?$/, 'Delete “$1”?', '¿Eliminar “$1”?', '「$1」を削除しますか？'],
  [/^Lanjut (Ch\. .*)$/, 'Continue $1', 'Seguir $1', '$1 から続ける'],
  [/^(🛡️ )?(\d+) iklan diblokir$/, '$1$2 ads blocked', '$1$2 anuncios bloqueados', '$1$2 件の広告をブロック'],
  [/^Timer tidur: (\d+) menit$/, 'Sleep timer: $1 minutes', 'Temporizador: $1 minutos', 'スリープタイマー：$1分'],
  [/^(\d+) menit$/, '$1 minutes', '$1 minutos', '$1分'],
  [/^Cari (\d+) tema…$/, 'Search $1 themes…', 'Buscar $1 temas…', '$1 個のテーマを検索…'],
  [/^Komik & Musik · (\d+) tema$/, 'Comics & Music · $1 themes', 'Cómics y Música · $1 temas', 'コミック＆ミュージック · $1 テーマ'],
  [/^Dihapus dari (.+)$/, 'Removed from $1', 'Eliminado de $1', '$1 から削除しました'],
  [/^Ditambahkan ke (.+)$/, 'Added to $1', 'Añadido a $1', '$1 に追加しました'],
  [/^\+1 chapter · Strike (\d+) hari(.*)$/, '+1 chapter · $1-day streak$2', '+1 capítulo · racha de $1 días$2', '+1 チャプター · $1日連続$2'],
  [/^🔥 Target hari ini tercapai lewat musik · Strike (\d+) hari$/, "🔥 Today's goal reached via music · $1-day streak", '🔥 Meta de hoy cumplida con música · racha de $1 días', '🔥 音楽で今日の目標を達成 · $1日連続'],
  [/^\((\d+)\/(\d+) hari ini\)$/, '($1/$2 today)', '($1/$2 hoy)', '(今日 $1/$2)'],
  [/^(\d+) hari lagi$/, '$1 days to go', 'faltan $1 días', 'あと$1日'],
  [/^Menuju (.+)$/, 'Towards $1', 'Hacia $1', '次：$1'],
  [/^Baca chapter atau dengarkan lagu (\d+) kali lagi agar api menyala\.$/, 'Read a chapter or listen to a song $1 more time(s) to light the flame.', 'Lee un capítulo o escucha una canción $1 vez/veces más para encender la llama.', 'あと$1回、チャプターを読むか曲を聴くと炎が灯ります。'],
  [/^(.+): (\d+) chapter$/, '$1: $2 chapters', '$1: $2 capítulos', '$1：$2 チャプター'],
  [/^Server error (\d+)$/, 'Server error $1', 'Error del servidor $1', 'サーバーエラー $1'],
  [/^(.+) — lanjut ke berikutnya$/, '$1 — skipping to next', '$1 — pasando a la siguiente', '$1 — 次の曲へ'],
  [/^Mulai nonton Ep\. (\d+)$/, 'Start watching Ep. $1', 'Empezar Ep. $1', 'Ep. $1 から視聴'],
  [/^Lanjut Ep\. (\d+)$/, 'Continue Ep. $1', 'Seguir Ep. $1', 'Ep. $1 から続ける'],
  [/^(\d+) episode$/, '$1 episodes', '$1 episodios', '$1 エピソード'],
  [/^Tidak ada anime untuk “(.*)”\.$/, 'No anime for “$1”.', 'No hay anime para “$1”.', '「$1」のアニメはありません。'],
  [/^Episode (\d+)$/, 'Episode $1', 'Episodio $1', 'エピソード $1'],
  [/^Lanjut ke (.+)$/, 'Continue to $1', 'Continuar a $1', '$1 へ続ける'],
];

// kata-kata nama tema -> Inggris (bahasa lain memakai nama Inggris)
const THEME_WORDS = {
  Hitam: 'Black', Putih: 'White', Terang: 'Light', Gelap: 'Dark', Ungu: 'Purple', Biru: 'Blue', Hijau: 'Green', Merah: 'Red',
  Oranye: 'Orange', Kuning: 'Yellow', Cokelat: 'Brown', Samudra: 'Ocean', Senja: 'Sunset', Mawar: 'Rose', Grafit: 'Graphite',
  Cahaya: 'Light', Embun: 'Dew', Permen: 'Candy', Murni: 'Pure', Streaming: 'Streaming', Musik: 'Music', Pink: 'Pink', Cyan: 'Cyan',
  Gelap_: 'Dark',
};

const exact = new Map(D.map((r) => [r[0], r]));
THEMES.forEach((t) => { const e = themeWords(t.name); if (!exact.has(t.name)) exact.set(t.name, [t.name, e, e, e]); });
let lang = 'id';

function themeWords(s) {
  if (!/[A-Za-z]/.test(s)) return s;
  let hit = false;
  const out = s.replace(/[A-Za-zÉé]+/g, (w) => { if (THEME_WORDS[w]) { hit = true; return THEME_WORDS[w]; } return w; });
  return hit ? out : s;
}

export function tr(src, code = lang) {
  if (code === 'id' || !src) return src;
  const i = IDX[code] ?? 1;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(src);
  const core = m[2];
  if (!core) return src;
  const row = exact.get(core);
  if (row && row[i]) return m[1] + row[i] + m[3];
  for (const p of P) {
    const x = p[0].exec(core);
    if (x) return m[1] + p[i].replace(/\$(\d)/g, (_, n) => x[+n] ?? '') + m[3];
  }
  return src;
}

// ---------------------------------------------------------------- penerapan ke DOM
const textOrig = new WeakMap(); // node -> {src, out}
const attrOrig = new WeakMap(); // element -> {attr: {src, out}}
const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE']);

function doText(n) {
  const p = n.parentNode;
  if (!p || SKIP.has(p.nodeName)) return;
  const rec = textOrig.get(n);
  const cur = n.data;
  const src = rec && cur === rec.out ? rec.src : cur;
  const out = tr(src);
  if (out !== cur) n.data = out;
  if (out !== src || rec) textOrig.set(n, { src, out });
}
function doAttrs(el) {
  let rec = attrOrig.get(el);
  for (const a of ATTRS) {
    if (!el.hasAttribute || !el.hasAttribute(a)) continue;
    const cur = el.getAttribute(a);
    const r = rec && rec[a];
    const src = r && cur === r.out ? r.src : cur;
    const out = tr(src);
    if (out !== cur) el.setAttribute(a, out);
    if (out !== src || r) { rec = rec || {}; rec[a] = { src, out }; attrOrig.set(el, rec); }
  }
}
function walk(root) {
  if (root.nodeType === 3) return doText(root);
  if (root.nodeType !== 1 || SKIP.has(root.nodeName)) return;
  doAttrs(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n;
  while ((n = w.nextNode())) { if (n.nodeType === 3) doText(n); else if (!SKIP.has(n.nodeName)) doAttrs(n); }
}

let mo, busy = false;
function observe() {
  mo = new MutationObserver((list) => {
    if (busy || lang === 'id') return;
    busy = true;
    for (const m of list) {
      if (m.type === 'childList') m.addedNodes.forEach(walk);
      else if (m.type === 'characterData') doText(m.target);
      else if (m.type === 'attributes') doAttrs(m.target);
    }
    busy = false;
    mo.takeRecords();
  });
  mo.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

export function applyLang() {
  const code = LANGS.some((l) => l.code === S.settings.lang) ? S.settings.lang : 'id';
  lang = code;
  document.documentElement.lang = code;
  busy = true;
  walk(document.body);
  busy = false;
  if (!mo) observe();
}

export function setLang(code) { setSetting('lang', code); applyLang(); }
export const getLang = () => lang;
