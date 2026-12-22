"""Scraper Komiku — port dari mixscrap (services/komiku-service.js) ke Python.

Selector HTML dan pola URL sama persis dengan versi Node.js. Semua hasil
di-cache di memori supaya tidak membebani situs sumber.
"""
from __future__ import annotations

import html
import json
import os
import random
import re
import time
from concurrent.futures import ThreadPoolExecutor
from threading import Lock
from urllib.parse import quote, urljoin, urlparse

import requests
from bs4 import BeautifulSoup

BASE = os.getenv("KOMIKU", "https://komiku.org").rstrip("/")
API = "https://api.komiku.org"
HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
    "Referer": BASE + "/",
}
GENRES = [
    "action", "adventure", "comedy", "drama", "fantasy", "horror", "romance",
    "school-life", "slice-of-life", "supernatural", "martial-arts", "isekai",
    "mystery", "sci-fi", "psychological", "sports", "historical", "harem",
]

_session = requests.Session()
_session.headers.update(HEADERS)
_cache: dict[str, tuple[float, object]] = {}
_hrefs: dict[str, str] = {}  # slug -> URL asli dari hasil scrape
_lock = Lock()


def cached(key: str, ttl: int, fn):
    now = time.time()
    with _lock:
        hit = _cache.get(key)
        if hit and now - hit[0] < ttl:
            return hit[1]
    value = fn()
    with _lock:
        _cache[key] = (now, value)
        if len(_cache) > 600:  # buang entri paling lama
            for k in sorted(_cache, key=lambda x: _cache[x][0])[:100]:
                _cache.pop(k, None)
    return value


_chap_urls: dict[str, str] = {}  # param chapter -> URL asli


def fetch_html(url: str) -> BeautifulSoup:
    last: Exception | None = None
    for attempt in range(3):
        try:
            r = _session.get(url, timeout=30)
            if r.status_code in (429, 500, 502, 503, 504) and attempt < 2:
                time.sleep(0.7 * (attempt + 1))
                continue
            r.raise_for_status()
            return BeautifulSoup(r.text, "html.parser")
        except (requests.ConnectionError, requests.Timeout) as e:
            last = e
            time.sleep(0.7 * (attempt + 1))
    raise last  # type: ignore[misc]


def _txt(el) -> str:
    return re.sub(r"\s+", " ", el.get_text(" ")).strip() if el else ""


def _img(el) -> str | None:
    if el is None:
        return None
    src = el.get("data-src") or el.get("src") or ""
    if src.startswith("data:") or not src:
        src = el.get("data-lazy-src") or el.get("data-src") or ""
    if src.startswith("//"):
        src = "https:" + src
    return src.split("?")[0] or None


def _slug(href: str | None) -> str:
    if not href:
        return ""
    m = re.search(r"/manga/([^/?#]+)", href)
    if m:
        return m.group(1)
    return urlparse(href).path.strip("/").split("/")[-1]


# --------------------------------------------------------------------- list
def _parse_cards(soup: BeautifulSoup) -> list[dict]:
    if soup.select_one(".no-results"):
        return []
    out = []
    for el in soup.select(".bge"):
        h3 = el.find("h3")
        a = (h3.find_parent("a") if h3 else None) or el.select_one(".kan a") or el.select_one("a")
        title = _txt(h3)
        href = a.get("href", "") if a else ""
        if href.startswith("//"):
            href = "https:" + href
        elif href.startswith("/"):
            href = BASE + href
        param = _slug(href)
        if not title or not param:
            continue
        info = el.select_one(".tpe1_inf")
        kind = _txt(info.find("b")) if info and info.find("b") else ""
        latest = ""
        new1 = el.select(".kan .new1")
        if new1:
            spans = new1[-1].select("span")
            latest = _txt(spans[-1]) if spans else ""
        p = el.find("p")
        update = _txt(p)
        _hrefs[param] = href
        out.append(
            {
                "title": title,
                "description": update,
                "latest_chapter": latest or update[:40],
                "type": kind,
                "thumbnail": _img(el.select_one(".bgei img")) or _img(el.select_one("img")),
                "param": param,
                "url": href,
            }
        )
    return out


def list_url(kind: str, arg: str = "hot", page: int = 1) -> str:
    page = max(1, int(page))
    if kind == "search":
        q = quote(arg)
        return (
            f"{API}/?post_type=manga&s={q}"
            if page == 1
            else f"{API}/page/{page}/?post_type=manga&s={q}"
        )
    if kind == "genre":
        return f"{API}/genre/{arg}" if page == 1 else f"{API}/genre/{arg}/page/{page}"
    if kind == "daftar":
        return f"{BASE}/daftar-komik/" if page == 1 else f"{BASE}/daftar-komik/page/{page}/"
    return f"{API}/other/{arg}/" if page == 1 else f"{API}/other/{arg}/page/{page}/"


def fetch_list(kind: str, arg: str = "hot", page: int = 1) -> list[dict]:
    url = list_url(kind, arg, page)
    return cached(f"list:{url}", 600, lambda: _parse_cards(fetch_html(url)))


def home(page: int = 1, genre: str | None = None, seed: str | None = None) -> list[dict]:
    """Kumpulan komik dari beberapa sumber, diacak setiap dipanggil."""
    rng = random.Random(seed)
    if genre:
        jobs = [("genre", genre, rng.randint(1, 4) + (page - 1) * 2),
                ("genre", genre, rng.randint(1, 4) + (page - 1) * 2 + 1)]
    else:
        jobs = [
            ("tag", "hot", rng.randint(1, 5) + (page - 1) * 2),
            ("daftar", "", rng.randint(1, 40)),
            ("daftar", "", rng.randint(1, 40)),
            ("genre", rng.choice(GENRES), rng.randint(1, 3)),
            ("genre", rng.choice(GENRES), rng.randint(1, 3)),
            ("genre", rng.choice(GENRES), rng.randint(1, 3)),
        ]

    def run(job):
        try:
            return fetch_list(*job)
        except Exception:  # satu sumber gagal tidak boleh menggagalkan semuanya
            return None

    with ThreadPoolExecutor(max_workers=6) as ex:
        results = list(ex.map(run, jobs))
    if all(r is None for r in results):
        raise RuntimeError("Semua sumber Komiku tidak bisa diakses")
    seen, merged = set(), []
    for r in results:
        for c in r or []:
            if c["param"] not in seen:
                seen.add(c["param"])
                merged.append(c)
    rng.shuffle(merged)
    return merged


def search(q: str, page: int = 1) -> list[dict]:
    return fetch_list("search", q, page)


# ------------------------------------------------------------------- detail
def _info(soup: BeautifulSoup, label: str) -> str:
    for tr in soup.select("table.inftable tr"):
        tds = tr.find_all("td")
        if len(tds) < 2:
            continue
        if label.lower() in _txt(tds[0]).lower():
            return _txt(tds[1])
    return ""


def _chap_num(text: str) -> float | None:
    m = re.search(r"(\d+(?:[.,]\d+)?)", text or "")
    return float(m.group(1).replace(",", ".")) if m else None


def _komiku_host(u: str) -> bool:
    try:
        p = urlparse(u)
        h = (p.hostname or "").lower()
        return p.scheme in ("http", "https") and any(h == d or h.endswith("." + d) for d in ("komiku.org", "komiku.id", "komiku.co.id"))
    except ValueError:
        return False


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", s.lower())


def _fetch_detail_page(param: str, hint: str | None = None, title: str | None = None) -> BeautifulSoup:
    """Coba URL asli dari hasil scrape, lalu beberapa pola URL, lalu cari lewat pencarian (fuzzy)."""
    urls = []
    if hint and _komiku_host(hint):
        urls.append(hint)
    if _hrefs.get(param, "").startswith("http"):
        urls.append(_hrefs[param])
    urls += [f"{BASE}/manga/{param}/", f"{BASE}/manga/{param}", f"{BASE}/{param}/", f"https://www.komiku.org/manga/{param}/"]
    attempts, tried = [], set()

    def page_title(soup) -> str:
        raw = soup.find(string=re.compile(r"var mangaData"))
        t = _js_str(str(raw), "judul") if raw else None
        return t or _info(soup, "Judul Komik") or _txt(soup.select_one("h1 [itemprop=name]")) or _txt(soup.select_one("h1"))

    def same(soup) -> bool:
        if not title:
            return True
        pt = _norm(page_title(soup))
        wt = _norm(title)
        return not pt or pt == wt or pt in wt or wt in pt

    def attempt(u: str):
        if not u or u in tried:
            return None
        tried.add(u)
        try:
            soup = fetch_html(u)
            if not same(soup):  # halaman milik komik lain -> jangan dipakai
                attempts.append(f"{u} → judul beda")
                return None
            return soup
        except requests.HTTPError as e:
            code = e.response.status_code if e.response is not None else "?"
            attempts.append(f"{u} → {code}")
            if code not in (404, 410, 403):
                raise
        except requests.RequestException as e:
            attempts.append(f"{u} → {e.__class__.__name__}")
        return None

    for u in urls:
        soup = attempt(u)
        if soup is not None:
            return soup
    # cadangan: cari berdasarkan judul, pilih slug paling mirip
    import difflib

    words = param.replace("-", " ").split()
    qs = ([title] if title else []) + [" ".join(words), " ".join(words[:3]), " ".join(words[:2])]
    for q in dict.fromkeys(qs):
        if not q:
            continue
        try:
            cands = search(q)
        except requests.RequestException:
            continue
        exact = [c for c in cands if title and _norm(c["title"]) == _norm(title)]
        best = exact[0] if exact else max(cands, key=lambda c: difflib.SequenceMatcher(None, _norm(c["param"]), _norm(param)).ratio(), default=None)
        if best and (exact or difflib.SequenceMatcher(None, _norm(best["param"]), _norm(param)).ratio() >= 0.6):
            soup = attempt(best.get("url") or _hrefs.get(best["param"], ""))
            if soup is not None:
                return soup
    raise RuntimeError("Komik tidak ditemukan di Komiku. Dicoba: " + "; ".join(attempts[:4]))


def _js_str(source: str, key: str) -> str | None:
    """Baca `key:"..."` dari objek JS (seperti readJsonString di komiku.js)."""
    m = re.search(r'\b' + key + r':"((?:\\.|[^"\\])*)"', source)
    if not m:
        return None
    try:
        return json.loads('"' + m.group(1) + '"')
    except ValueError:
        return m.group(1)


def _abs(href: str, base: str = BASE) -> str:
    return urljoin(base + "/", html.unescape(href))


def detail(param: str, hint: str | None = None, want_title: str | None = None) -> dict:
    def go():
        soup = _fetch_detail_page(param, hint, want_title)
        table = soup.select_one("#Daftar_Chapter")
        if not table:
            raise RuntimeError("Struktur halaman detail berubah: tabel Daftar_Chapter tidak ditemukan")
        chapters, seen = [], set()
        for a in table.select('a[itemprop="url"]') or table.select(".judulseries a"):
            url = _abs(a.get("href", ""))
            path = urlparse(url).path.strip("/")
            if path.startswith("ch/"):
                path = path[3:]
            if not path or path in seen:
                continue
            seen.add(path)
            tr = a.find_parent("tr")
            label = _txt(a) or _txt(tr.select_one(".judulseries") if tr else None)
            if not re.search(r"\d", label):
                label = re.sub(r"^.*?(chapter[-\s]*)", "Chapter ", path.replace("-", " "), flags=re.I) or path
            _chap_urls[path] = url
            chapters.append(
                {
                    "chapter": label,
                    "number": _chap_num(label) if _chap_num(label) is not None else _chap_num(path.rsplit("chapter", 1)[-1]),
                    "param": path,
                    "release": _txt(tr.select_one(".tanggalseries")) if tr else "",
                }
            )
        if not chapters:
            raise RuntimeError("Struktur halaman detail berubah: daftar chapter kosong")
        # Chapter 1 harus paling atas
        if all(c["number"] is not None for c in chapters):
            chapters.sort(key=lambda c: c["number"])
        else:
            chapters.reverse()

        raw = soup.decode()
        md = re.search(r"var mangaData=(\{[\s\S]*?\});", raw)
        data = md.group(1) if md else ""
        title = _js_str(data, "judul") or _info(soup, "Judul Komik") or _txt(soup.select_one("h1 [itemprop=name]")) or _txt(soup.select_one("h1")) or param
        info = soup.select_one("#Informasi")
        thumb = _img(info.find("img")) if info and info.find("img") else None
        cover = re.search(r"\bcover:'([^']+)'", data)
        genres = [_txt(x) for x in soup.select('.genre li span[itemprop="genre"]')] or [
            _txt(x) for x in soup.select("table.inftable li span")
        ]
        desc = soup.select_one("p.desc") or soup.select_one("#Sinopsis p")
        similars = []
        for g in soup.select("#Spoiler .grd"):
            a = g.select_one("a")
            similars.append({"title": _txt(g.select_one(".h4")), "thumbnail": _img(g.select_one("img")),
                             "synopsis": _txt(g.select_one("p")), "param": _slug(a.get("href") if a else "")})
        return {
            "title": title,
            "param": param,
            "thumbnail": thumb or (cover.group(1).split('?')[0] if cover else None),
            "genre": genres,
            "synopsis": _txt(desc),
            "author": _info(soup, "Pengarang"),
            "status": _info(soup, "Status"),
            "type": _info(soup, "Jenis Komik") or _info(soup, "Tipe"),
            "chapters": chapters,
            "similars": [s for s in similars if s["param"]],
        }

    return cached(f"detail2:{param}", 900, go)


AD_HINT = re.compile(
    r"(banner|iklan|/ads?[/_.\-]|[_.\-]ads?[_.\-]|adserver|doubleclick|googlesyndication|adsterra|popads|"
    r"histats|taboola|exoclick|propeller|juicyads|trafficjunky|kencang|slot|judi|togel|casino|sponsor)",
    re.I,
)


def _host(u: str) -> str:
    return (urlparse(u).hostname or "").lower()


def chapter_images(param: str) -> list[dict]:
    """Halaman chapter: [{src, ad}]. Gambar komik = <img class="klazy"> (sama dengan komiku.js)."""

    def go():
        param_ = param.strip("/")
        urls = [_chap_urls.get(param_), f"{BASE}/{param_}/", f"{BASE}/ch/{param_}/"]
        soup, err = None, None
        for u in [x for i, x in enumerate(urls) if x and x not in urls[:i]]:
            try:
                soup = fetch_html(u)
                if soup.select("img.klazy") or soup.select("#Baca_Komik img"):
                    break
            except requests.HTTPError as e:
                err = e
        if soup is None:
            raise err or RuntimeError("Halaman chapter tidak bisa dibuka")
        imgs = soup.select("img.klazy") or soup.select("#Baca_Komik img")
        items = []
        for im in imgs:
            src = im.get("data-src") or im.get("src") or im.get("data-lazy-src")
            if not src or src.startswith("data:"):
                continue
            src = html.unescape(src)
            if src.startswith("//"):
                src = "https:" + src
            src = src.replace("img.komiku.id", "cdn.komiku.co.id")
            klass = " ".join(im.get("class", []))
            ad = bool(AD_HINT.search(src) or AD_HINT.search(im.get("alt", "")) or "klazy" not in klass and AD_HINT.search(klass))
            items.append({"src": src, "ad": ad})
        if not items:
            raise RuntimeError("Struktur halaman baca berubah: gambar komik (img.klazy) tidak ditemukan")
        if len(items) >= 4:  # host yang berbeda dari mayoritas halaman = hampir pasti iklan
            from collections import Counter

            main, n = Counter(_host(i["src"]) for i in items).most_common(1)[0]
            if n / len(items) >= 0.6:
                for i in items:
                    if _host(i["src"]) != main:
                        i["ad"] = True
        return items

    return cached(f"chap3:{param}", 1800, go)


# ------------------------------------------------------------- image proxy
import ipaddress
import socket


def image_allowed(url: str) -> bool:
    """Boleh untuk host publik mana pun (CDN gambar komik bisa berganti), tapi blokir alamat internal (SSRF)."""
    try:
        u = urlparse(url)
        if u.scheme not in ("http", "https") or not u.hostname:
            return False
        for info in socket.getaddrinfo(u.hostname, None):
            ip = ipaddress.ip_address(info[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
                return False
        return True
    except (ValueError, OSError):
        return False


def fetch_image(url: str) -> tuple[bytes, str]:
    headers = {"Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8"}
    for _ in range(4):
        host = requests.utils.urlparse(url)
        ref = BASE + "/" if _komiku_host(url) else (f"https://avanime.id/" if "avanime" in (host.hostname or "") else f"{host.scheme}://{host.netloc}/")
        h = dict(headers, Referer=ref)
        r = requests.get(url, timeout=25, headers={"User-Agent": HEADERS["User-Agent"], **h}, allow_redirects=False)
        if r.is_redirect and r.headers.get("Location"):
            url = requests.compat.urljoin(url, r.headers["Location"])
            if not image_allowed(url):
                raise ValueError("redirect ditolak")
            continue
        r.raise_for_status()
        return r.content, r.headers.get("Content-Type", "image/jpeg")
    raise ValueError("terlalu banyak redirect")
