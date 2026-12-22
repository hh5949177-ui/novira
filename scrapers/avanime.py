"""Scraper avanime.id — port dari avanime.js ke Python (requests + BeautifulSoup).

Data utama ada di <script id="anime-view-data"> dan <script id="episodes-data"> (JSON). URL streaming
internal (/play/...) menghasilkan tautan bertanda tangan per permintaan, jadi diambil saat dipilih.
"""
from __future__ import annotations

import ipaddress
import json
import os
import re
import socket
import time
from threading import Lock
from urllib.parse import quote, urljoin, urlparse

import requests
from bs4 import BeautifulSoup

BASES = [b.strip().rstrip("/") for b in (os.getenv("ANIME_URLS") or "https://avanime.id").split(",") if b.strip()]
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
SERVER_ORDER = ["Vault", "EarnVid", "Streamtape", "MixDrop", "Filemoon", "Shard"]
SEEDS = ["isekai", "love", "academy", "hero", "dragon", "magic", "demon", "sword", "school", "game", "girl", "world"]

_s = requests.Session()
if os.getenv("ANIME_PROXY"):
    _s.proxies.update({"http": os.environ["ANIME_PROXY"], "https": os.environ["ANIME_PROXY"]})
_cache: dict[str, tuple[float, object]] = {}
_lock = Lock()
_good: list[str] = []


def cached(key, ttl, fn):
    now = time.time()
    with _lock:
        hit = _cache.get(key)
        if hit and now - hit[0] < ttl:
            return hit[1]
    v = fn()
    with _lock:
        _cache[key] = (now, v)
        if len(_cache) > 300:
            for k in sorted(_cache, key=lambda x: _cache[x][0])[:60]:
                _cache.pop(k, None)
    return v


def is_public(host: str) -> bool:
    try:
        for info in socket.getaddrinfo(host, None):
            ip = ipaddress.ip_address(info[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
                return False
    except socket.gaierror:
        return True  # tidak ter-resolve di sini: biarkan koneksi yang melaporkan
    return True


def public_base(u: str | None) -> str | None:
    if not u:
        return None
    u = u.strip().rstrip("/")
    if "://" not in u:
        u = "https://" + u
    p = urlparse(u)
    if p.scheme not in ("http", "https") or not p.hostname:
        raise ValueError("Alamat situs tidak valid")
    if not is_public(p.hostname):
        raise ValueError("Alamat situs mengarah ke jaringan lokal")
    return f"{p.scheme}://{p.netloc}"


def _bases(extra):
    first = [extra] if extra else []
    return first + [b for b in (_good[:1] + BASES) if b not in first]


def fetch(path: str, *, json_mode: bool = False, base: str | None = None, timeout: int = 30):
    """GET dengan percobaan ulang; mengembalikan (teks, basis)."""
    errs = []
    for b in _bases(base):
        url = path if path.startswith("http") else b + path
        for attempt in range(3):
            try:
                r = _s.get(
                    url,
                    headers={
                        "User-Agent": UA,
                        "Accept": "application/json" if json_mode else "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                        "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
                    },
                    timeout=timeout,
                )
                if r.status_code >= 400:
                    errs.append(f"{b} → HTTP {r.status_code}")
                    break
                if not json_mode and "just a moment" in r.text[:4000].lower():
                    errs.append(f"{b} → diblokir Cloudflare (tantangan browser)")
                    break
                _good[:] = [b]
                return r.text, b
            except requests.RequestException as e:
                msg = re.sub(r"\s+", " ", str(e))
                m = re.search(r"(certificate verify failed[^)]*|Name or service not known|timed out|Connection refused|reset by peer)", msg)
                errs.append(f"{b} → {e.__class__.__name__}" + (f" ({m.group(1)[:70]})" if m else ""))
                time.sleep(1.2 * (attempt + 1))
    raise RuntimeError("avanime tidak bisa diakses dari server. " + "; ".join(dict.fromkeys(errs))[:400])


def _jload(t: str):
    try:
        return json.loads(t)
    except ValueError:
        return None


def _abs(u, b):
    u = (u or "").strip()
    return urljoin(b + "/", u) if u else None


def _txt(el) -> str:
    return re.sub(r"\s+", " ", el.get_text(" ")).strip() if el else ""


def _script_json(soup, sid: str):
    el = soup.find("script", id=sid)
    return _jload(el.string or el.get_text()) if el else None


def _aid(url: str | None):
    m = re.search(r"/anime/id/(\d+)", url or "")
    return int(m.group(1)) if m else None


def _card(aid, title, image, sub=None, score=None) -> dict:
    return {"id": aid, "slug": str(aid), "title": title, "image": image, "episode": sub, "score": score, "status": ""}


# ------------------------------------------------------------------ daftar / pencarian
def search(q: str, base: str | None = None) -> list[dict]:
    def go():
        text, ub = fetch(f"/cari-cepat?q={quote(q)}", json_mode=True, base=base)
        data = _jload(text) or {}
        out, seen = [], set()
        for it in data.get("results", []) if isinstance(data, dict) else []:
            aid = _aid(it.get("url"))
            if not aid or aid in seen:
                continue
            seen.add(aid)
            meta = " · ".join(str(x) for x in (it.get("format"), it.get("year")) if x)
            out.append(_card(aid, it.get("title") or str(aid), _abs(it.get("poster"), ub), meta or None, str(it["score"]) if it.get("score") else None))
        return watchable(out[:30], base)

    return cached(f"search:{base}:{q.lower()}", 900, go)


def watchable(cards: list[dict], base: str | None = None) -> list[dict]:
    """Buang anime katalog yang belum punya episode (hanya ada rating/info) supaya yang tampil bisa ditonton."""
    from concurrent.futures import ThreadPoolExecutor

    def ok(c):
        try:
            return bool(detail(c["id"], base)["episodes"])
        except Exception:  # noqa: BLE001
            return True  # gagal cek -> tetap tampilkan

    if not cards:
        return cards
    with ThreadPoolExecutor(8) as ex:
        flags = list(ex.map(ok, cards))
    kept = [c for c, f in zip(cards, flags) if f]
    return kept or cards  # semua kosong = kemungkinan struktur halaman tak terbaca, jangan kosongkan daftar


GENERIC = re.compile(r"^(tonton|nonton|watch|lihat|detail|selengkapnya|baca|play|putar|mulai|lanjut|more|info|sekarang|episode|eps?|\d+|new|baru|hd|sub)\b[\s\w.-]{0,24}$", re.I)


def _img_url(img, ub):
    if not img:
        return None
    for k in ("data-src", "data-lazy-src", "data-original", "src"):
        v = (img.get(k) or "").strip()
        if v and not v.startswith("data:"):
            return _abs(v, ub)
    ss = (img.get("srcset") or img.get("data-srcset") or "").split(",")[0].strip().split(" ")[0]
    return _abs(ss, ub) if ss else None


def _bg_url(el, ub):
    for k in ("data-bg", "data-background", "data-image"):
        if el.get(k):
            return _abs(el[k], ub)
    m = re.search(r"url\(['\"]?([^'\")]+)", el.get("style") or "")
    return _abs(m.group(1), ub) if m else None


def _home_cards(soup, ub) -> list[dict]:
    """Kumpulkan semua tautan per id anime, lalu pilih judul & gambar terbaik (abaikan teks tombol seperti 'Tonton Sekarang')."""
    best: dict[int, dict] = {}
    order: list[int] = []
    for a in soup.select("a[href*='/anime/id/']"):
        href = a.get("href", "")
        aid = _aid(href)
        if not aid or "/episode/" in href:
            continue
        if aid not in best:
            best[aid] = {"title": "", "image": None}
            order.append(aid)
        b = best[aid]
        # gambar: dalam tautan, atau di leluhur terdekat yang hanya berisi anime ini
        node, image, title = a, None, ""
        for _ in range(4):
            ids = {_aid(x.get("href", "")) for x in node.select("a[href*='/anime/id/']") if "/episode/" not in x.get("href", "")}
            ids.discard(None)
            if len(ids - {aid}) > 0:
                break
            image = image or _img_url(node.find("img"), ub) or _bg_url(node, ub) or next((u for u in (_bg_url(x, ub) for x in node.select('[style*=url], [data-bg]')) if u), None)
            if not title:
                h = node.find(["h1", "h2", "h3", "h4", "h5"]) or node.select_one("[class*=title], [class*=judul]")
                title = _txt(h)
            if image and title:
                break
            if node.parent is None or node.parent.name in ("body", "html", "main", "section"):
                break
            node = node.parent
        cand = [title, (a.find("img").get("alt") if a.find("img") else ""), a.get("title"), a.get("aria-label"), _txt(a)]
        t = next((c.strip() for c in cand if c and len(c.strip()) > 1 and not GENERIC.match(c.strip())), "")
        if t and not b["title"]:
            b["title"] = t
        if image and not b["image"]:
            b["image"] = image
    return [{"id": i, **best[i]} for i in order]


def home(page: int = 1, base: str | None = None) -> list[dict]:
    """Halaman 1: tautan anime di beranda. Halaman berikutnya: hasil pencarian kata kunci populer."""

    def go():
        if page == 1:
            text, ub = fetch("/", base=base)
            raw = _home_cards(BeautifulSoup(text, "html.parser"), ub)
            if raw:
                # judul/gambar yang masih kosong dilengkapi dari halaman detail (paralel, di-cache)
                def fill(c):
                    if c["title"] and c["image"]:
                        return c
                    try:
                        d = detail(c["id"], base)
                        c["title"] = c["title"] or d["title"]
                        c["image"] = c["image"] or d["image"]
                    except Exception:  # noqa: BLE001
                        pass
                    return c

                from concurrent.futures import ThreadPoolExecutor

                with ThreadPoolExecutor(6) as ex:
                    raw = list(ex.map(fill, raw[:40]))
                return [_card(c["id"], c["title"], c["image"]) for c in raw if c["title"]]
        seed = SEEDS[(page - 1) % len(SEEDS)] if page > 1 else SEEDS[0]
        res = search(seed, base)
        if not res and page == 1:
            raise RuntimeError("Daftar anime kosong (struktur halaman avanime mungkin berubah)")
        return res

    if page > len(SEEDS) + 1:
        return []
    return cached(f"home:{page}:{base}", 900, go)


# ------------------------------------------------------------------ detail
def _meta(html: str, soup) -> dict:
    md: dict = {}
    fields = {"rating": "rating_score", "tipe": "type", "genre": "genres", "produser": "producers", "durasi": "duration",
              "tanggal rilis": "aired", "studio": "studios", "episode": "episode_count", "status": "status"}
    dl = soup.select_one("dl.mal-stats")
    if dl:
        for div in dl.find_all("div", recursive=False):
            dt, dd = div.find("dt"), div.find("dd")
            key = fields.get(_txt(dt).lower())
            if key and dd:
                v = _txt(dd)
                md[key] = [x.strip() for x in v.split(",") if x.strip()] if key in ("genres", "producers", "studios") else v
    m = re.search(r'<p class="detail-rating-text">[^0-9]*([\d.]+)', html)
    if m:
        md["rating_average"] = m.group(1)
    for sp in soup.select("span.genre-tag"):
        if re.match(r"^(Winter|Spring|Summer|Fall) \d{4}$", _txt(sp)):
            md["season"] = _txt(sp)
    return md


def detail(aid: int, base: str | None = None) -> dict:
    def go():
        text, ub = fetch(f"/anime/id/{aid}", base=base)
        soup = BeautifulSoup(text, "html.parser")
        view = _script_json(soup, "anime-view-data") or {}
        md = _meta(text, soup)
        title = view.get("title") or _txt(soup.select_one("title"))
        if not title:
            raise RuntimeError("Detail anime tidak ditemukan (struktur halaman berubah atau diblokir)")
        eps_raw = _script_json(soup, "episodes-data") or []
        nums = set()
        for e in eps_raw if isinstance(eps_raw, list) else []:
            m = re.match(r"^\s*(\d+)", str(e.get("episode", "") if isinstance(e, dict) else e))
            if m:
                nums.add(int(m.group(1)))
        if not nums:  # cadangan: tombol/tautan episode di HTML
            for a in soup.select("a.episode-btn[data-episode], [data-episode]"):
                m = re.match(r"^\s*(\d+)", a.get("data-episode") or "")
                if m:
                    nums.add(int(m.group(1)))
            for m in re.finditer(rf"/anime/id/{aid}/episode/(\d+)", text):
                nums.add(int(m.group(1)))
        eps = [{"number": n} for n in sorted(nums)]
        syn = _txt(soup.select_one("p.detail-synopsis")) or ((soup.find("meta", attrs={"name": "description"}) or {}).get("content") or "")
        return {
            "id": aid, "slug": str(aid), "title": title, "altTitle": view.get("alt") or "", "synopsis": syn,
            "image": _abs(view.get("cover"), ub), "score": md.get("rating_average") or md.get("rating_score"),
            "genres": md.get("genres") or [], "metadata": {k: v for k, v in md.items() if isinstance(v, str)},
            "episodes": eps, "url": f"{ub}/anime/id/{aid}",
        }

    return cached(f"detail:{aid}:{base}", 1800, go)


# ------------------------------------------------------------------ stream
def _parse_key(key: str) -> tuple[str, str]:
    k = str(key).strip()
    for s in SERVER_ORDER:
        if k == s or k.startswith(s + " "):
            return s, k[len(s):].strip() or "Default"
    parts = k.split(" ")
    return parts[0], " ".join(parts[1:]) or "Default"


def _qnum(q: str) -> int:
    m = re.search(r"(\d+)", q)
    return int(m.group(1)) if m else 0


def episode(aid: int, ep: int, base: str | None = None) -> dict:
    def go():
        text, ub = fetch(f"/anime/id/{aid}/episode/{ep}", base=base)
        soup = BeautifulSoup(text, "html.parser")
        view = _script_json(soup, "anime-view-data") or {}
        eps = _script_json(soup, "episodes-data") or []
        cur = next((e for e in eps if isinstance(e, dict) and re.match(r"^\s*0*" + str(ep) + r"(\.0+)?\s*$", str(e.get("episode", "")))), None)
        if not cur:
            have = ", ".join(str(e.get("episode")) for e in eps) or "-"
            raise RuntimeError(f"Episode {ep} tidak ada di data halaman. Tersedia: {have}")
        streams = []
        for key, val in (cur.get("qualities") or {}).items():
            server, quality = _parse_key(key)
            target = _abs(val, ub)
            if not target:
                continue
            p = urlparse(target)
            internal = f"{p.scheme}://{p.netloc}" == ub and p.path.startswith("/play/")
            streams.append({"server": server, "quality": quality, "label": f"{server} {quality}".strip(),
                            "kind": "play" if internal else "iframe", "url": target})
        order = {s: i for i, s in enumerate(SERVER_ORDER)}
        streams.sort(key=lambda s: (order.get(s["server"], 99), -_qnum(s["quality"])))
        for i, s in enumerate(streams):
            s["id"] = str(i)
        subs = [{"label": x.get("label"), "lang": x.get("lang"), "url": _abs(x.get("url"), ub)} for x in (cur.get("subtitles") or []) if x.get("url")]
        if not streams:
            raise RuntimeError("Episode ini belum punya sumber video di avanime")
        return {"id": aid, "episode": ep, "title": view.get("title"), "streams": streams, "subtitles": subs,
                "pageUrl": f"{ub}/anime/id/{aid}/episode/{ep}", "base": ub}

    return cached(f"ep:{aid}:{ep}:{base}", 600, go)


def play(url: str, base: str | None = None) -> dict:
    """Tukar URL /play/... menjadi tautan streaming bertanda tangan (tidak di-cache: berlaku singkat)."""
    p = urlparse(url)
    if p.scheme not in ("http", "https") or not p.path.startswith("/play/"):
        raise ValueError("URL play tidak valid")
    if not is_public(p.hostname or ""):
        raise ValueError("Host tidak diizinkan")
    text, _ = fetch(url, json_mode=True, base=base)
    tok = _jload(text) or {}
    if not tok.get("url"):
        raise RuntimeError("Server tidak memberi tautan streaming")
    t = (tok.get("type") or "").lower()
    link = tok["url"]
    kind = "hls" if ("m3u8" in link.lower() or "hls" in t) else "mp4" if ("mp4" in link.lower() or "mp4" in t or "video" in t) else "embed"
    return {"url": _abs(link, f"{p.scheme}://{p.netloc}"), "type": tok.get("type"), "kind": kind, "expires_at": tok.get("expires_at")}


# ------------------------------------------------------------------ proxy media (Referer + Range + HLS)
def open_media(url: str, range_header: str | None, base: str | None):
    p = urlparse(url)
    if p.scheme not in ("http", "https") or not p.hostname or not is_public(p.hostname):
        raise ValueError("URL tidak diizinkan")
    b = (_good[:1] or BASES or ["https://avanime.id"])[0] if not base else base
    h = {"User-Agent": UA, "Referer": b + "/", "Origin": b}
    if range_header:
        h["Range"] = range_header
    return _s.get(url, headers=h, stream=True, timeout=30, allow_redirects=True)


def rewrite_m3u8(text: str, base_url: str, wrap) -> str:
    out = []
    for line in text.splitlines():
        s = line.strip()
        if not s:
            out.append(line)
        elif s.startswith("#"):
            out.append(re.sub(r'URI="([^"]+)"', lambda m: f'URI="{wrap(urljoin(base_url, m.group(1)))}"', line))
        else:
            out.append(wrap(urljoin(base_url, s)))
    return "\n".join(out) + "\n"


def inspect(path: str, base: str | None = None) -> dict:
    text, ub = fetch(path if path.startswith("/") else "/" + path, base=base)
    soup = BeautifulSoup(text, "html.parser")
    hrefs = list(dict.fromkeys(a.get("href", "") for a in soup.select("a[href]") if a.get("href", "").startswith(("/", "http"))))
    return {"url": ub + path, "panjang_html": len(text), "judul": _txt(soup.select_one("title"))[:100],
            "anime_view_data": bool(soup.find("script", id="anime-view-data")), "episodes_data": bool(soup.find("script", id="episodes-data")),
            "tautan_total": len(hrefs), "tautan_anime": [h for h in hrefs if "/anime/id/" in h][:25], "tautan_contoh": hrefs[:25],
            "teks_awal": _txt(soup.body)[:300] if soup.body else ""}
