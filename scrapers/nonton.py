"""Scraper nontonanime.id — port Python dari vendor/nonton-anime.js (Rin imup).

id anime = slug (mis. "one-piece"); episode dirujuk dengan NOMOR (dicari dari daftar episode di halaman detail).
"""
from __future__ import annotations

import os
import re
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote, urljoin, urlparse

import requests
from bs4 import BeautifulSoup

from . import avanime as _av  # helper umum: cache, SSRF guard, HLS rewrite, daftar kata kunci
from .avanime import GENERIC, SEEDS, cached, is_public, public_base, rewrite_m3u8  # noqa: F401

BASES = [b.strip().rstrip("/") for b in (os.getenv("NONTON_URLS") or "https://nontonanime.id").split(",") if b.strip()]
UAS = [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
]
_s = requests.Session()
if os.getenv("ANIME_PROXY"):
    _s.proxies.update({"http": os.environ["ANIME_PROXY"], "https": os.environ["ANIME_PROXY"]})
_good: list[str] = []


def _card_of(a):
    """Elemen kartu terdekat (article/li/.card/.item); jika tak ada, induk langsung."""
    p = a.parent
    for _ in range(6):
        if p is None or p.name in ("body", "html", "main"):
            break
        cls = " ".join(p.get("class") or []).lower()
        if p.name in ("article", "li") or "card" in cls or "item" in cls:
            return p
        p = p.parent
    return a.parent


def default_base() -> str:
    return (_good[:1] or BASES)[0]


def _bases(extra):
    first = [extra] if extra else []
    return first + [b for b in (_good[:1] + BASES) if b not in first]


def fetch(path: str, *, json_mode: bool = False, base: str | None = None, timeout: int = 25):
    """GET dengan UA bergilir + percobaan ulang; mengembalikan (teks, basis)."""
    errs = []
    for b in _bases(base):
        url = path if path.startswith("http") else b + path
        for attempt in range(3):
            try:
                r = _s.get(
                    url,
                    headers={
                        "User-Agent": UAS[attempt % len(UAS)],
                        "Accept": "application/json, text/plain, */*" if json_mode else "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                        "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
                        "Referer": b + "/",
                        "Origin": b,
                    },
                    timeout=timeout,
                )
                low = r.text[:4000].lower() if not json_mode else ""
                if r.status_code >= 400 or "just a moment" in low or "cf-chl" in low or "checking your browser" in low:
                    errs.append(f"{b} → " + (f"HTTP {r.status_code}" if r.status_code >= 400 else "diblokir Cloudflare (tantangan browser)"))
                    if r.status_code == 404:
                        break
                    time.sleep(0.8 * (attempt + 1))
                    continue
                _good[:] = [b]
                return r.text, b
            except requests.RequestException as e:
                msg = re.sub(r"\s+", " ", str(e))
                m = re.search(r"(certificate verify failed[^)]*|Name or service not known|timed out|Connection refused|reset by peer)", msg)
                errs.append(f"{b} → {e.__class__.__name__}" + (f" ({m.group(1)[:70]})" if m else ""))
                time.sleep(0.8 * (attempt + 1))
    raise RuntimeError("nontonanime tidak bisa diakses dari server. " + "; ".join(dict.fromkeys(errs))[:400])


def _abs(u, b):
    u = (u or "").strip()
    if not u or u in ("/storage/posters", "/default-og-image.jpg") or u.startswith(("data:", "javascript:", "#")):
        return None
    return urljoin(b + "/", u)


def _txt(el) -> str:
    return re.sub(r"\s+", " ", el.get_text(" ")).strip() if el else ""


def _slug(u: str | None) -> str | None:
    parts = [p for p in urlparse(u or "").path.split("/") if p]
    return parts[-1] if parts else None


def _pretty(slug: str) -> str:
    return re.sub(r"\s+", " ", slug.replace("-", " ")).strip().title()


def _norm_title(t: str) -> str:
    t = re.sub(r"\b(subtitle indonesia|sub indo|sub indonesia|subtitle|sub|indo|batch|bd)\b", " ", (t or "").lower())
    return re.sub(r"[^a-z0-9]+", "", t)


def _dedupe(cards: list[dict]) -> list[dict]:
    best: dict[str, dict] = {}
    for c in cards:
        k = _norm_title(c["title"]) or c["id"]
        cur = best.get(k)
        if not cur:
            best[k] = c
        elif not cur.get("image") and c.get("image"):
            cur["image"] = c["image"]
    return list(best.values())


def _card(slug, title, image, sub=None, score=None) -> dict:
    return {"id": slug, "slug": slug, "title": title, "image": image, "episode": sub, "score": score, "status": ""}


def _jget(path, base):
    import json

    try:
        t, _ = fetch(path, json_mode=True, base=base)
        return json.loads(t)
    except Exception:  # noqa: BLE001
        return None


# ------------------------------------------------------------------ parsing kartu
def _img_of(card, ub):
    im = card.find("img") if card else None
    if im:
        for k in ("data-src", "data-lazy-src", "data-original", "src"):
            v = _abs(im.get(k), ub)
            if v:
                return v
        ss = (im.get("srcset") or "").split(",")[0].strip().split(" ")[0]
        if ss and _abs(ss, ub):
            return _abs(ss, ub)
    if card:
        for k in ("data-poster", "data-thumbnail", "data-image"):
            if _abs(card.get(k), ub):
                return _abs(card.get(k), ub)
        m = re.search(r"url\(['\"]?([^'\")]+)", card.get("style") or "")
        if m:
            return _abs(m.group(1), ub)
    return None


def _cards_from_html(soup, ub, poster_map=None) -> list[dict]:
    seen, out = set(), []
    for a in soup.select("a[href]"):
        url = _abs(a.get("href"), ub)
        if not url or "/anime/" not in url or url in seen:
            continue
        slug = _slug(url)
        card = _card_of(a)
        head = card.select_one("h2, h3, h4, [class*=title]") if card else None
        title = re.sub(r"\s+", " ", (a.get("data-title") or a.get("title") or _txt(head) or _txt(a))).strip()
        if not title or len(title) < 2 or GENERIC.match(title):
            title = _txt(head) if head and not GENERIC.match(_txt(head)) else _pretty(slug or "")
        if not slug or not title:
            continue
        seen.add(url)
        out.append(_card(slug, title, _img_of(card, ub) or (poster_map or {}).get(slug)))
    return out


def _live(q: str, base):
    d = _jget(f"/live-search?q={quote(q)}", base)
    return d.get("data") if isinstance(d, dict) and isinstance(d.get("data"), list) else []


def _from_live(item, ub):
    slug = item.get("slug")
    if not slug:
        return None
    meta = " · ".join(str(x) for x in (item.get("type"), item.get("release_year")) if x)
    rt = item.get("rating")
    return _card(slug, item.get("title") or _pretty(slug), _abs(item.get("poster"), ub), meta or None, str(rt) if rt else None)


# ------------------------------------------------------------------ daftar / pencarian
def search(q: str, base: str | None = None) -> list[dict]:
    def go():
        ub = base or default_base()
        out, seen = [], set()
        for it in _live(q, base):
            c = _from_live(it, ub)
            if c and c["id"] not in seen:
                seen.add(c["id"])
                out.append(c)
        if out:
            return _dedupe(out)
        text, ub = fetch(f"/search?q={quote(q)}", base=base)
        return _dedupe(_cards_from_html(BeautifulSoup(text, "html.parser"), ub))

    return cached(f"n:search:{base}:{q.lower()}", 900, go)


def home(page: int = 1, base: str | None = None) -> list[dict]:
    """Halaman 1: beranda (rilis terbaru + daftar anime). Berikutnya: pencarian kata kunci populer."""

    def go():
        if page == 1:
            text, ub = fetch("/", base=base)
            soup = BeautifulSoup(text, "html.parser")
            pm: dict[str, str] = {}
            sch = _jget("/schedule/data/mon", base)
            for arr in ((sch or {}).get("timeline") or {}).values():
                for ep in arr or []:
                    s = ep.get("anime_slug")
                    if s and (ep.get("anime_cover") or ep.get("anime_banner")):
                        pm.setdefault(str(s), _abs(ep.get("anime_cover") or ep.get("anime_banner"), ub))
            for it in _live("one", base):
                if it.get("slug") and it.get("poster"):
                    pm.setdefault(str(it["slug"]), _abs(it["poster"], ub))
            cards: dict[str, dict] = {}
            # rilis terbaru: tautan /<slug>-episode-N  → anime induknya pasti punya episode
            for a in soup.select("a[href]"):
                url = _abs(a.get("href"), ub)
                if not url or not url.startswith(ub):
                    continue
                path = urlparse(url).path
                m = re.match(r"^/([^/]+?)-episode-(\d+)", path)
                if not m or "/anime/" in path:
                    continue
                card = _card_of(a)
                al = card.select_one("a[href*='/anime/']") if card else None
                s = (_slug(_abs(al.get("href"), ub)) if al else None) or m.group(1)
                if s in cards:
                    continue
                head = card.select_one("h2, h3, h4, [class*=title]") if card else None
                t = _txt(head) if head and not GENERIC.match(_txt(head)) else _pretty(s)
                cards[s] = _card(s, t, _img_of(card, ub) or pm.get(s), "Ep " + m.group(2))
            for c in _cards_from_html(soup, ub, pm):
                cards.setdefault(c["id"], c)
            raw = _dedupe(list(cards.values()))[:40]

            def fill(c):
                if not c["image"]:
                    try:
                        c["image"] = detail(c["id"], base)["image"]
                    except Exception:  # noqa: BLE001
                        pass
                return c

            with ThreadPoolExecutor(6) as ex:
                raw = list(ex.map(fill, raw))
            if raw:
                return raw
        seed = SEEDS[(page - 1) % len(SEEDS)] if page > 1 else SEEDS[0]
        res = search(seed, base)
        if not res and page == 1:
            raise RuntimeError("Daftar anime kosong (struktur halaman nontonanime mungkin berubah)")
        return res

    if page > len(SEEDS) + 1:
        return []
    return cached(f"n:home:{page}:{base}", 900, go)


# ------------------------------------------------------------------ detail
def _ep_number(slug: str, label: str) -> int | None:
    m = re.search(r"episode[-\s]*(\d+)", slug or "", re.I) or re.search(r"(?:episode|eps?|ep)\.?\s*(\d+)", label or "", re.I)
    return int(m.group(1)) if m else None


def _resolve_slug(slug: str, base):
    """Slug turunan kadang beda dengan slug halaman anime: cari lewat pencarian, HANYA terima kecocokan yang ketat."""
    words = [w for w in slug.split("-") if w]
    want = set(words)
    for q in dict.fromkeys([" ".join(words[:3]), " ".join(words[:2])]):
        if len(q) < 3:
            continue
        for it in _live(q, base):
            c = it.get("slug") or ""
            cw = set(c.split("-"))
            if c == slug or c.startswith(slug + "-") or slug.startswith(c + "-") or (len(want) >= 2 and (want <= cw or cw <= want) and len(want & cw) >= 2):
                return c
    return None


def _anchor_eps(soup, ub: str, slug: str) -> list[dict]:
    found, seen = [], set()
    for a in soup.select("a[href]"):
        url = _abs(a.get("href"), ub)
        if not url or not url.startswith(ub):
            continue
        p = urlparse(url).path
        if "episode" not in p or p.startswith("/anime/") or url in seen:
            continue
        seen.add(url)
        es = _slug(url) or ""
        found.append({"slug": es, "url": url, "title": _txt(a) or es})
    mine = [e for e in found if e["slug"].startswith(slug)]
    return mine or found


def _eps_from_text(text: str, slug: str, ub: str) -> list[dict]:
    t = text.replace("\\/", "/")
    out, seen = [], set()
    for m in re.finditer(r"(?:https?://[^\s\"'<>]*?)?/?(" + re.escape(slug) + r"[\w.-]*?-episode-\d+[\w.-]*)", t, re.I):
        es = m.group(1)
        if es not in seen:
            seen.add(es)
            out.append({"slug": es, "url": f"{ub}/{es}", "title": es})
    return out


def detail(slug: str, base: str | None = None, _retry: bool = True) -> dict:
    def go():
        if not re.fullmatch(r"[\w.-]+", slug or ""):
            raise ValueError("Slug anime tidak valid")
        try:
            text, ub = fetch(f"/anime/{slug}", base=base)
        except RuntimeError:
            real = _resolve_slug(slug, base) if _retry else None
            if real and real != slug:
                return detail(real, base, False)
            raise
        soup = BeautifulSoup(text, "html.parser")
        og = lambda p: (soup.find("meta", attrs={"property": p}) or {}).get("content")  # noqa: E731
        title = _txt(soup.find("h1")) or og("og:title") or _txt(soup.find("title"))
        syn = (soup.find("meta", attrs={"name": "description"}) or {}).get("content") or next(
            (_txt(p) for p in soup.find_all("p") if len(_txt(p)) > 60), "")
        img = None
        for im in soup.select("img[alt*=poster i], .anime-poster img, main img"):
            img = _abs(im.get("data-src") or im.get("src"), ub)
            if img:
                break
        img = img or _abs(og("og:image"), ub)
        genres: list[str] = []
        for el in soup.select("a[href*='genre='], [data-genre], .genre, .genres a, .genre-tag"):
            m = re.search(r"[?&]genre=([^&]+)", el.get("href") or "")
            g = re.sub(r"[-+]", " ", m.group(1)).strip() if m else (el.get("data-genre") or _txt(el))
            g = re.sub(r"\s+", " ", g or "").strip()
            if g and len(g) < 40 and g.lower() not in [x.lower() for x in genres]:
                genres.append(g.title() if m else g)
        found = _anchor_eps(soup, ub, slug)
        how = "tautan"
        if not found:  # data episode tertanam di script / atribut (Alpine, JSON)
            found, how = _eps_from_text(text, slug, ub), "teks-halaman"
        if not found:  # endpoint daftar episode yang umum
            for path in (f"/anime/{slug}/episodes", f"/api/anime/{slug}/episodes", f"/anime/{slug}/episode"):
                try:
                    t2, _ = fetch(path, base=base, timeout=15)
                except RuntimeError:
                    continue
                found = _eps_from_text(t2, slug, ub)
                if found:
                    how = "endpoint " + path
                    break
        eps, used = [], set()
        for e in found:
            n = _ep_number(e["slug"], e["title"])
            if n is None or n in used:
                continue
            used.add(n)
            eps.append({"number": n, "title": e["title"], "slug": e["slug"], "url": e["url"]})
        rest = [e for e in found if _ep_number(e["slug"], e["title"]) is None]  # film/OVA tanpa nomor
        n = max(used, default=0)
        for e in rest:
            n += 1
            eps.append({"number": n, "title": e["title"], "slug": e["slug"], "url": e["url"]})
        if eps and len(eps) <= 3:  # daftar penuh biasanya ada di halaman episode (sidebar/daftar)
            try:
                t3, _ = fetch(eps[0]["url"], base=base, timeout=20)
                more = _anchor_eps(BeautifulSoup(t3, "html.parser"), ub, slug) or _eps_from_text(t3, slug, ub)
                have = {e["number"] for e in eps}
                for e in more:
                    n2 = _ep_number(e["slug"], e["title"])
                    if n2 is not None and n2 not in have:
                        have.add(n2)
                        eps.append({"number": n2, "title": e["title"], "slug": e["slug"], "url": e["url"]})
                if len(eps) > 1:
                    how += " + halaman episode"
            except RuntimeError:
                pass
        if eps:  # lengkapi nomor yang hilang memakai jumlah episode dari pencarian (pola URL dari episode yang ada)
            m = re.match(r"^(.*?episode-)(\d+)(.*)$", eps[0]["slug"])
            cnt = 0
            if m:
                for it in _live(" ".join(slug.split("-")[:3]), base) + _live(title or "", base):
                    if it.get("slug") == slug:
                        mm = re.search(r"\d+", str(it.get("episodes") or ""))
                        cnt = int(mm.group()) if mm else 0
                        break
                have = {e["number"] for e in eps}
                if 0 < cnt <= 2000 and max(have) < cnt:
                    for i in range(1, cnt + 1):
                        if i not in have:
                            es = f"{m.group(1)}{i}{m.group(3)}"
                            eps.append({"number": i, "title": f"Episode {i}", "slug": es, "url": f"{ub}/{es}"})
                    how += f" + nomor 1–{cnt} dari pencarian"
        if not eps:  # terakhir: jumlah episode dari pencarian → URL berpola /<slug>-episode-N
            words = " ".join(slug.split("-")[:3])
            for it in _live(words, base) + _live(title or "", base):
                if it.get("slug") == slug:
                    try:
                        cnt = int(re.search(r"\d+", str(it.get("episodes") or "")).group())
                    except (AttributeError, ValueError):
                        cnt = 0
                    if 0 < cnt <= 2000:
                        eps = [{"number": i, "title": f"Episode {i}", "slug": f"{slug}-episode-{i}", "url": f"{ub}/{slug}-episode-{i}"} for i in range(1, cnt + 1)]
                        how = f"jumlah episode dari pencarian ({cnt})"
                    break
        eps.sort(key=lambda e: e["number"])
        if not title and not eps:
            raise RuntimeError("Detail anime tidak ditemukan (struktur halaman berubah atau diblokir)")
        d = {"id": slug, "slug": slug, "title": title, "altTitle": "", "synopsis": syn, "image": img, "score": None,
             "genres": genres, "metadata": {}, "episodes": eps, "url": f"{ub}/anime/{slug}", "episodeSource": how if eps else ""}
        if not eps:  # bantuan diagnosa yang tampil di layar
            hrefs = [a.get("href", "") for a in soup.select("a[href]")]
            d["debug"] = {"url": f"{ub}/anime/{slug}", "html": len(text), "judul": _txt(soup.find("title"))[:80],
                          "tautan": len(hrefs), "tautan_episode": [h for h in hrefs if "episode" in h.lower()][:6],
                          "x_data": "x-data" in text, "wire": "wire:" in text, "cuplikan_script": [m[:110] for m in re.findall(r"[^\n]{0,50}episode[^\n]{0,60}", text, re.I)[:4]]}
        return d

    return cached(f"n:detail:{slug}:{base}", 1800, go)


# ------------------------------------------------------------------ stream
JUNK_HOST = re.compile(r"(google|gstatic|googletagmanager|doubleclick|facebook|twitter|instagram|cloudflare|cdnjs|jsdelivr|unpkg|fonts\.|gravatar|histats|whatsapp|telegram|t\.me)", re.I)
JUNK_EXT = re.compile(r"\.(js|css|png|jpe?g|gif|webp|svg|ico|woff2?|ttf|json|xml|txt)(\?|$)", re.I)


def _quality(text: str) -> str:
    m = re.search(r"\b(360p|480p|720p|1080p|2k|4k|fhd|hd|sd)\b", text or "", re.I)
    return m.group(1).upper() if m else ""


def _kind(u: str) -> str:
    p = urlparse(u).path.lower()
    return "hls" if p.endswith(".m3u8") else "mp4" if re.search(r"\.(mp4|webm|m4v)$", p) else "iframe"


def _peek(url: str, ub: str) -> str:
    """Ambil halaman embed sekali (tanpa retry) dengan Referer situs."""
    p = urlparse(url)
    if p.scheme not in ("http", "https") or not p.hostname or not is_public(p.hostname):
        return ""
    try:
        r = _s.get(url, headers={"User-Agent": UAS[0], "Referer": ub + "/", "Accept-Language": "id-ID,id;q=0.9"}, timeout=10)
        return r.text if r.status_code < 400 else ""
    except requests.RequestException:
        return ""


MEDIA_RE = re.compile(r"https?:\\?/\\?/(?:[^\s\"'<>\\]|\\/)+?(?:\.m3u8|\.mp4)(?:[^\s\"'<>\\]|\\/)*", re.I)


def episode(slug: str, ep: int, base: str | None = None) -> dict:
    def go():
        d = detail(slug, base)
        cur = next((e for e in d["episodes"] if e["number"] == ep), None)
        if not cur:
            have = ", ".join(str(e["number"]) for e in d["episodes"][:30]) or "-"
            raise RuntimeError(f"Episode {ep} tidak ada di halaman anime. Tersedia: {have}")
        text, ub = fetch(cur["url"], base=base)
        soup = BeautifulSoup(text, "html.parser")
        streams, seen = [], set()

        def add(url, server, quality):
            u = _abs((url or "").replace("\\/", "/"), ub)
            if not u or u in seen or not u.startswith("http") or u.rstrip("/") == cur["url"].rstrip("/"):
                return
            host = urlparse(u).hostname or ""
            if JUNK_EXT.search(urlparse(u).path) and _kind(u) == "iframe":
                return
            if JUNK_HOST.search(host) and _kind(u) == "iframe":
                return
            seen.add(u)
            srv = (server or "").strip()
            if not srv or len(srv) >= 40:
                srv = host.replace("www.", "") or "Server"
            q = quality or _quality(srv + " " + u)
            lab = srv if (not q or q.lower() in srv.lower()) else f"{srv} {q}"
            streams.append({"server": srv, "quality": q, "label": lab.strip(), "kind": _kind(u), "url": u})

        for el in soup.select("iframe, video, source"):
            src = el.get("src") or el.get("data-src")
            par = _txt(el.parent)[:60]
            add(src, el.get("data-server") or el.get("name") or el.get("title") or "",
                el.get("data-quality") or el.get("data-res") or _quality(f"{src} {par}"))
        for el in soup.select("[data-stream], [data-embed], [data-url], [data-video]"):
            cand = el.get("data-stream") or el.get("data-embed") or el.get("data-url") or el.get("data-video")
            lab = _txt(el)
            add(cand, lab if lab and len(lab) < 40 else "", el.get("data-quality") or el.get("data-res") or _quality(lab))
        for m in re.findall(r"https?:\\?/\\?/(?:[^\s\"'<>\\]|\\/)+?(?:\.m3u8|\.mp4)(?:[^\s\"'<>\\]|\\/)*", text, re.I):
            add(m, "", _quality(m))
        # iframe milik situs sendiri (halaman pemutar internal): buka & ambil sumber aslinya
        site = urlparse(ub).hostname
        resolved = []
        for st in streams:
            if st["kind"] == "iframe" and urlparse(st["url"]).hostname == site and len(resolved) < 8:
                try:
                    t4, _ = fetch(st["url"], base=base, timeout=15)
                    s4 = BeautifulSoup(t4, "html.parser")
                    sub = []
                    for el in s4.select("iframe[src], video[src], source[src]"):
                        sub.append(_abs(el.get("src"), ub))
                    sub += [m.replace("\\/", "/") for m in re.findall(r"https?:\\?/\\?/(?:[^\s\"'<>\\]|\\/)+?(?:\.m3u8|\.mp4)(?:[^\s\"'<>\\]|\\/)*", t4, re.I)]
                    sub = [x for x in dict.fromkeys(sub) if x and urlparse(x).hostname != site and not JUNK_HOST.search(urlparse(x).hostname or "")]
                    if sub:
                        for x in sub[:3]:
                            resolved.append({**st, "kind": _kind(x), "url": x, "server": urlparse(x).hostname.replace("www.", ""), "label": urlparse(x).hostname.replace("www.", "")})
                        continue
                except RuntimeError:
                    pass
                st["internal"] = True
            resolved.append(st)
        streams = [x for i, x in enumerate(resolved) if x["url"] not in {y["url"] for y in resolved[:i]}]
        # embed eksternal: coba ambil sumber video langsungnya (m3u8/mp4) agar bisa diputar dengan pemutar sendiri
        ext = [st for st in streams if st["kind"] == "iframe" and urlparse(st["url"]).hostname != site][:6]
        with ThreadPoolExecutor(6) as ex:
            pages_ = list(ex.map(lambda st: _peek(st["url"], ub), ext))
        direct = []
        for st, html in zip(ext, pages_):
            for m in dict.fromkeys(x.replace("\\/", "/") for x in MEDIA_RE.findall(html or "")):
                if JUNK_HOST.search(urlparse(m).hostname or ""):
                    continue
                h2 = (urlparse(st["url"]).hostname or "").replace("www.", "")
                direct.append({"server": h2, "quality": _quality(m), "label": f"{h2} (langsung)", "kind": _kind(m), "url": m, "ref": st["url"]})
                break
        streams = [x for i, x in enumerate(direct + streams) if x["url"] not in {y["url"] for y in (direct + streams)[:i]}]
        order = {"hls": 0, "mp4": 0, "iframe": 1}  # video langsung dulu (bisa tahan-2× & kontrol kustom)
        streams.sort(key=lambda s: (order[s["kind"]], 1 if s.get("internal") else 0))
        for i, s in enumerate(streams[:14]):
            s["id"] = str(i)
        streams = streams[:14]
        if not streams:
            raise RuntimeError("Link stream tidak ditemukan di halaman episode")
        t = _txt(soup.find("h1")) or d["title"]
        dbg = {"halaman": cur["url"], "iframe": [i.get("src") for i in soup.select("iframe")][:8],
               "data_atribut": [{k: v for k, v in el.attrs.items() if k.startswith("data-") and isinstance(v, str)} for el in soup.select("[data-stream],[data-embed],[data-url],[data-video],[data-server]")][:8],
               "streams": [(x["label"], x["kind"], x["url"][:90]) for x in streams]}
        return {"id": slug, "episode": ep, "title": t, "streams": streams, "subtitles": [], "pageUrl": cur["url"], "base": ub, "debug": dbg}

    return cached(f"n:ep:{slug}:{ep}:{base}", 600, go)


def open_media(url: str, range_header: str | None = None, base: str | None = None, ref: str | None = None):
    p = urlparse(url)
    if p.scheme not in ("http", "https") or not p.hostname or not is_public(p.hostname):
        raise ValueError("URL tidak diizinkan")
    b = base or default_base()
    referer, origin = b + "/", b
    if ref:
        rp = urlparse(ref)
        if rp.scheme in ("http", "https") and rp.hostname:
            referer, origin = ref, f"{rp.scheme}://{rp.netloc}"
    h = {"User-Agent": UAS[0], "Referer": referer, "Origin": origin}
    if range_header:
        h["Range"] = range_header
    return _s.get(url, headers=h, stream=True, timeout=30, allow_redirects=True)


def inspect(path: str, base: str | None = None) -> dict:
    text, ub = fetch(path if path.startswith("/") else "/" + path, base=base)
    soup = BeautifulSoup(text, "html.parser")
    hrefs = list(dict.fromkeys(a.get("href", "") for a in soup.select("a[href]") if a.get("href", "").startswith(("/", "http"))))
    return {"url": ub + path, "panjang_html": len(text), "judul": _txt(soup.select_one("title"))[:100],
            "tautan_total": len(hrefs), "tautan_anime": [h for h in hrefs if "/anime/" in h][:25],
            "tautan_episode": [h for h in hrefs if "episode" in h][:25], "iframe": [i.get("src") for i in soup.select("iframe")][:10],
            "teks_awal": _txt(soup.body)[:300] if soup.body else ""}
