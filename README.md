# Komik & Musik

Web baca komik + pemutar musik (tanpa video) dengan scraper dari `mixscrap` (Komiku) dan `ytscrape` (YouTube).

## Menjalankan
```bash
pip install -r requirements.txt
python app.py            # buka http://localhost:5000
```
Coba tampilan tanpa internet/scraper: `MOCK=1 python app.py` (data demo, bukan konten asli).

Opsional: `PORT=8080`, `KOMIKU=https://komiku.org`, `HTTPS_PROXY=...` bila IP diblokir.

## Struktur
- `app.py` — server Flask + API (`/api/comics/*`, `/api/music/*`, `/api/img` proxy gambar)
- `scrapers/komiku.py` — port `komiku-service.js` (selector sama) ke Python
- `scrapers/music.py` — memakai `vendor/ytscrape` (tanpa API key); audio diputar lewat YouTube IFrame tersembunyi
- `static/` — frontend (ES modules, tanpa build)

## Fitur
Beranda komik acak tiap refresh · strike api (hari beruntun, level api, poin, kalender 28 hari) · dock 4 tombol ·
musik bergaya Spotify/YT Music (cari, rak, antrean, timer tidur) · library (lagu disukai, playlist sendiri, bookmark komik, riwayat) ·
chapter 1 di paling atas · reader layar penuh · pemutar mini di atas tengah (hilang saat scroll) · kotak musik melayang saat layar penuh
(geser bebas, lepas → menempel ke pinggir, tap → tombol matikan) · 28 pengaturan · 76 tema (default Material You hitam-putih).

## Catatan
- Jika musik "Gagal memuat": pesan error asli dari YouTube kini ditampilkan. Bila IP diblokir, jalankan dengan `YT_PROXY=http://user:pass@host:port python app.py`.
- Pemblokir iklan: kartu paling atas di Settings, dan tombol perisai di bar atas reader.

## Musik (scraper auralys)
`scrapers/music.py` adalah port Python dari `vendor/auralys.js`: pencarian lewat YouTube Music, audio langsung lewat client VISIONOS.
Audio dialirkan oleh server (`/api/music/stream/<id>`) ke elemen `<audio>` — tanpa video/iframe. Bila lagu gagal diputar, alasan aslinya muncul di toast.
Server dan perangkat sebaiknya satu jaringan/IP, karena URL googlevideo terikat IP yang meminta.

## Komik (scraper komiku.js)
`scrapers/komiku.py` kini mengikuti `vendor/komiku.js`: gambar chapter diambil dari `<img class="klazy">`, daftar chapter dari `#Daftar_Chapter a[itemprop=url]`, dan URL asli dari hasil pencarian dipakai untuk membuka detail/chapter.

## Strike
Membaca chapter (sampai separuh) **dan** mendengarkan lagu (≥ 1 menit per lagu) sama-sama menambah strike, poin, dan target harian.

## Catatan perbaikan terbaru
- Detail komik kini memakai URL asli hasil scrape (dikirim sebagai `?u=`), lalu mencoba beberapa pola URL, lalu pencarian fuzzy. Pesan error menampilkan URL yang dicoba.
- Cover musik: dicoba lewat proxy server, lalu URL langsung, lalu thumbnail ytimg.

## Bahasa, gaya iOS, diagnosa
- Settings → Bahasa: Indonesia, English, Español, 日本語 (kamus di `static/js/i18n.js`; tambah bahasa dengan satu kolom baru).
- Settings → Gaya desain: Material / iOS. Grup tema "iOS" (22 tema) otomatis menyalakan gaya iOS.
- Settings → Diagnosa → Tes, atau buka `/api/diag`: menunjukkan apakah server bisa mengakses Komiku & YouTube Music, beserta pesan errornya.

## Anime (avanime.id)
- Tab **Anime** di dock: beranda, pencarian, detail + daftar episode, pemutar dengan pilihan server/kualitas dan subtitle.
- Scraper: `scrapers/avanime.py` (port dari `vendor/avanime.js`). Data diambil dari JSON di halaman (`anime-view-data`, `episodes-data`); URL `/play/...` ditukar saat server dipilih; video diputar lewat proxy server (`/api/anime/proxy`, Referer + Range + HLS).
- Alamat situs: Settings → Anime, atau env `ANIME_URLS`. Proxy keluar: env `ANIME_PROXY`.
- Beranda avanime tidak punya API daftar: halaman 1 = tautan anime di beranda, halaman berikutnya = hasil pencarian kata kunci populer.

## Catatan terbaru
- Pemutar anime: tombol layar penuh sendiri ("mode bioskop") — tidak memicu pop-up "tarik dari atas layar" milik browser.
- Musik: lagu yang diputar di luar playlist akan lanjut ke lagu acak lain saat selesai; dari playlist/Lagu Disukai mengikuti antrean.
- Cover: ditampilkan utuh dengan latar blur dari gambar yang sama.

## Pemutar anime
- Kontrol kustom: ketuk = tampil/sembunyi, ketuk 2x kiri/kanan = ±10 dtk, **tahan layar = 2×** (lepas = normal).
- Layar penuh = "mode bioskop" (otomatis diputar ke landscape). Layar penuh asli browser: Settings → Anime.

## Ikon & splash
Ikon ada di `static/icons/`, manifest di `static/manifest.json`. Di Chrome Android: menu ⋮ → "Tambahkan ke layar utama" / "Instal aplikasi" agar memakai ikon ini, splash, dan tanpa bilah browser.

## Sumber anime: nontonanime.id
Scraper `scrapers/nonton.py` (port dari `vendor/nonton-anime.js`). ID anime = slug; episode diambil dari daftar di halaman detail. Alamat lain: env `NONTON_URLS` atau Settings → Anime.
