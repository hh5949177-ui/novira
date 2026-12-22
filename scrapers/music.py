"""Scraper musik — port Python dari auralys.js (YouTube Music InnerTube).

- pencarian lagu  : youtubei/v1/search (client WEB_REMIX)
- audio langsung  : youtubei/v1/player (client VISIONOS) -> URL googlevideo polos
Audio dialirkan lewat server ini (/api/music/stream/<id>) karena URL googlevideo
terikat ke IP yang meminta, dan tidak ada video yang ditampilkan.
"""
from __future__ import annotations

import json
import logging
import os
import random
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from urllib.parse import parse_qs, urlparse

import requests

log = logging.getLogger("music")

YTM = "https://music.youtube.com"
WEB_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36"
VISIONOS_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15"
STREAM_UA = "okhttp/5.5.0"
# filter "Songs" YouTube Music; bila ditolak otomatis jatuh ke pencarian biasa
SONG_PARAMS = "EgWKAQIIAWoMEA4QChADEAQQCRAF"

CATEGORIES = [
    ("pop-id", "Pop Indonesia", "lagu pop indonesia terbaru", "#e91e63"),
    ("hits", "Top Hits", "top hits 2026", "#ff5722"),
    ("galau", "Galau", "lagu galau indonesia", "#5c6bc0"),
    ("santai", "Santai", "lagu santai akustik", "#26a69a"),
    ("lofi", "Lo-fi", "lofi chill beats", "#7e57c2"),
    ("kpop", "K-Pop", "kpop hits", "#ec407a"),
    ("anime", "Anime", "anime opening song", "#29b6f6"),
    ("rock", "Rock", "rock classics", "#8d6e63"),
    ("edm", "EDM", "edm party", "#00e5ff"),
    ("jazz", "Jazz", "smooth jazz", "#ffa726"),
    ("dangdut", "Dangdut", "dangdut koplo terbaru", "#9ccc65"),
    ("indie", "Indie", "indie indonesia", "#78909c"),
    ("hiphop", "Hip-Hop", "hip hop rap hits", "#ffca28"),
    ("rnb", "R&B", "r&b soul songs", "#ab47bc"),
    ("focus", "Fokus", "focus study instrumental", "#4db6ac"),
    ("gym", "Gym", "workout gym motivation", "#ef5350"),
    ("sleep", "Tidur", "sleep relaxing piano", "#3949ab"),
    ("throwback", "Throwback", "lagu nostalgia 2000an", "#ff8a65"),
]


class MusicError(Exception):
    def __init__(self, msg: str, code: int = 502):
        super().__init__(msg)
        self.code = code


def _proxies() -> dict | None:
    p = os.getenv("YT_PROXY")
    return {"http": p, "https": p} if p else None


def _req(method: str, url: str, retries: int = 3, **kw) -> requests.Response:
    last: Exception | None = None
    for i in range(retries):
        try:
            return requests.request(method, url, timeout=kw.pop("timeout", 15), proxies=_proxies(), **kw)
        except requests.RequestException as e:
            last = e
            time.sleep(0.5 * (i + 1))
    raise MusicError(f"Tidak bisa terhubung ke {urlparse(url).hostname}: {last}")


# ------------------------------------------------------------------ sesi
def extract_ytcfg(html: str) -> dict:
    merged: dict = {}
    marker, idx, found = "ytcfg.set(", 0, False
    while True:
        idx = html.find(marker, idx)
        if idx == -1:
            break
        start = idx + len(marker)
        while start < len(html) and html[start].isspace():
            start += 1
        if start >= len(html) or html[start] != "{":
            idx = start
            continue
        depth, in_str, esc, end = 0, False, False, -1
        for i in range(start, len(html)):
            ch = html[i]
            if esc:
                esc = False
            elif ch == "\\":
                if in_str:
                    esc = True
            elif ch == '"':
                in_str = not in_str
            elif not in_str:
                if ch == "{":
                    depth += 1
                elif ch == "}":
                    depth -= 1
                    if depth == 0:
                        end = i + 1
                        break
        if end != -1:
            try:
                merged.update(json.loads(html[start:end]))
                found = True
            except ValueError:
                pass
            idx = end
        else:
            idx = start + 1
    if not found or not (merged.get("INNERTUBE_CONTEXT") or {}).get("client"):
        raise MusicError("Gagal membaca konfigurasi YouTube Music (kemungkinan halaman consent/captcha — IP diblokir?)")
    return merged


_sess: dict = {"t": 0.0, "v": None}
_sess_lock = threading.Lock()


def get_session(force: bool = False) -> dict:
    with _sess_lock:
        if not force and _sess["v"] and time.time() - _sess["t"] < 1500:
            return _sess["v"]
        r = _req("GET", YTM + "/", headers={
            "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
            "accept-language": "en-US,en;q=0.9",
            "user-agent": WEB_UA,
        })
        if r.status_code != 200:
            raise MusicError(f"GET {YTM}/ HTTP {r.status_code} — YouTube Music menolak permintaan dari IP ini")
        cookie = "; ".join(f"{k}={v}" for k, v in r.cookies.items())
        _sess["v"] = {"ytcfg": extract_ytcfg(r.text), "cookie": cookie}
        _sess["t"] = time.time()
        return _sess["v"]


def web_client(cfg: dict, gl: str | None = None) -> dict:
    base = cfg["INNERTUBE_CONTEXT"]["client"]
    return {
        "clientName": base.get("clientName") or "WEB_REMIX",
        "clientVersion": cfg.get("INNERTUBE_CONTEXT_CLIENT_VERSION") or base.get("clientVersion") or "1.20260707.12.00",
        "gl": gl or base.get("gl") or "US",
        "hl": "en",
        "visitorData": cfg.get("VISITOR_DATA") or base.get("visitorData") or "",
    }


def _headers(session: dict, client: dict) -> dict:
    cfg = session["ytcfg"]
    h = {
        "content-type": "application/json", "accept": "*/*", "accept-language": "en-US,en;q=0.9",
        "origin": YTM, "referer": YTM + "/", "user-agent": WEB_UA,
        "x-goog-api-format-version": "1",
        "x-youtube-client-name": str(cfg.get("INNERTUBE_CONTEXT_CLIENT_NAME", 67)),
        "x-youtube-client-version": str(client["clientVersion"]),
        "x-youtube-bootstrap-logged-in": str(bool(cfg.get("LOGGED_IN"))).lower(),
        "x-goog-visitor-id": client["visitorData"],
    }
    if session["cookie"]:
        h["cookie"] = session["cookie"]
    return h


def _post(path: str, headers: dict, body: dict) -> dict:
    r = _req("POST", YTM + path, headers=headers, data=json.dumps(body))
    if r.status_code != 200:
        raise MusicError(f"POST {path.split('?')[0]} HTTP {r.status_code}: {r.text[:200]}")
    return r.json()


# --------------------------------------------------------------- parsing
def _runs(o) -> str | None:
    if not o:
        return None
    if isinstance(o.get("simpleText"), str):
        return o["simpleText"]
    if isinstance(o.get("runs"), list):
        return "".join(x.get("text", "") for x in o["runs"]) or None
    return None


def _dur(text: str | None) -> int | None:
    if not text or not re.fullmatch(r"\d+(:\d{2}){1,2}", text.strip()):
        return None
    n = 0
    for p in text.strip().split(":"):
        n = n * 60 + int(p)
    return n


def _thumb(thumbs, vid: str | None) -> str | None:
    if isinstance(thumbs, list) and thumbs:
        url = (thumbs[-1] or thumbs[0]).get("url")
        if url:
            return re.sub(r"=w\d+-h\d+[^&?]*$", "=w544-h544-l90-rj", url) if "googleusercontent" in url or "ggpht" in url else url
    return f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg" if vid else None


_TYPES = {"song", "video", "single", "ep", "album", "playlist", "artist", "episode", "podcast", "profile"}
_STAT = re.compile(r"\b(plays?|views?|monthly audience|songs?|subscribers?)$", re.I)


def _split_sub(text: str) -> dict:
    parts = [p.strip() for p in (text or "").split(" • ") if p.strip()]
    kind, dur, rest = None, None, []
    for p in parts:
        if p.lower() in _TYPES and kind is None and not rest:
            kind = p.lower()
        elif _dur(p) is not None:
            dur = _dur(p)
        elif _STAT.search(p) or re.fullmatch(r"\d{4}", p):
            continue
        else:
            rest.append(p)
    return {"type": kind, "duration": dur, "artist": rest[0] if rest else None}


def _item(it: dict) -> dict | None:
    cols = [_runs((fc.get("musicResponsiveListItemFlexColumnRenderer") or {}).get("text")) for fc in it.get("flexColumns", [])]
    cols = [c for c in cols if c]
    nav = it.get("navigationEndpoint") or (((it.get("overlay") or {}).get("musicItemThumbnailOverlayRenderer") or {})
        .get("content", {}).get("musicPlayButtonRenderer", {}).get("playNavigationEndpoint"))
    vid = ((nav or {}).get("watchEndpoint") or {}).get("videoId") or (it.get("playlistItemData") or {}).get("videoId")
    if not vid or not cols:
        return None
    sub = _split_sub(cols[1] if len(cols) > 1 else "")
    thumbs = (((it.get("thumbnail") or {}).get("musicThumbnailRenderer") or {}).get("thumbnail") or {}).get("thumbnails")
    return {"vid": vid, "title": cols[0], "thumb": _thumb(thumbs, vid), **sub}


def _card(card: dict) -> dict | None:
    t = (card.get("title") or {}).get("runs", [{}])[0]
    nav = t.get("navigationEndpoint") or card.get("onTap") or {}
    vid = (nav.get("watchEndpoint") or {}).get("videoId")
    if not vid:
        return None
    sub = _split_sub(_runs(card.get("subtitle")) or "")
    thumbs = (((card.get("thumbnail") or {}).get("musicThumbnailRenderer") or {}).get("thumbnail") or {}).get("thumbnails")
    return {"vid": vid, "title": _runs(card.get("title")), "thumb": _thumb(thumbs, vid), **sub}


def parse_search(data: dict) -> list[dict]:
    tabs = (((data.get("contents") or {}).get("tabbedSearchResultsRenderer") or {}).get("tabs")) or []
    secs = ((((tabs[0] if tabs else {}).get("tabRenderer") or {}).get("content") or {}).get("sectionListRenderer") or {}).get("contents") or []
    out = []
    for sec in secs:
        if "musicCardShelfRenderer" in sec:
            r = _card(sec["musicCardShelfRenderer"])
            r and out.append(r)
        for key in ("itemSectionRenderer", "musicShelfRenderer"):
            for e in (sec.get(key) or {}).get("contents", []):
                if "musicResponsiveListItemRenderer" in e:
                    r = _item(e["musicResponsiveListItemRenderer"])
                    r and out.append(r)
    return out


def _search_raw(query: str, region: str, params: str | None) -> list[dict]:
    session = get_session()
    client = web_client(session["ytcfg"], region)
    body = {"context": {"client": client, "request": {"internalExperimentFlags": [], "useSsl": True}, "user": {"lockedSafetyMode": False}}, "query": query}
    if params:
        body["params"] = params
    return parse_search(_post("/youtubei/v1/search?prettyPrint=false", _headers(session, client), body))


_cache: dict[str, tuple[float, list]] = {}
_clock = threading.Lock()


def search(q: str, limit: int = 30, offset: int = 0, region: str = "ID", lang: str = "id") -> list[dict]:
    key = f"{region}:{q.lower().strip()}"
    with _clock:
        hit = _cache.get(key)
    if hit and time.time() - hit[0] < 900:
        items = hit[1]
    else:
        raw: list[dict] = []
        try:
            raw = _search_raw(q, region, SONG_PARAMS)
        except MusicError as e:
            log.warning("filter lagu gagal (%s), coba pencarian biasa", e)
        if not raw:
            try:
                raw = _search_raw(q, region, None)
            except MusicError:
                get_session(force=True)  # sesi mungkin kedaluwarsa
                raw = _search_raw(q, region, None)
        items, seen = [], set()
        for r in raw:
            if r["vid"] in seen or r.get("type") not in (None, "song", "video"):
                continue
            d = r.get("duration") or 0
            if d and (d < 45 or d > 12 * 60):
                continue
            seen.add(r["vid"])
            items.append({"id": r["vid"], "title": r["title"], "artist": r.get("artist") or "Artis",
                          "duration": d, "cover": r["thumb"], "views": ""})
        with _clock:
            _cache[key] = (time.time(), items)
            if len(_cache) > 300:
                for k in sorted(_cache, key=lambda x: _cache[x][0])[:60]:
                    _cache.pop(k, None)
    return items[offset: offset + limit]


def home(region: str = "ID", lang: str = "id", seed: str | None = None) -> list[dict]:
    rng = random.Random(seed)
    picks = rng.sample(CATEGORIES, 6)
    get_session()  # satu kali, bukan 6 kali paralel
    shelves, errors = [], []

    def run(c):
        return c, search(c[2], 14, 0, region, lang)

    with ThreadPoolExecutor(max_workers=4) as ex:
        futs = [ex.submit(run, c) for c in picks]
        try:
            for f in as_completed(futs, timeout=25):
                try:
                    c, items = f.result()
                    if items:
                        shelves.append({"id": c[0], "title": c[1], "color": c[3], "items": items})
                except Exception as e:  # noqa: BLE001
                    errors.append(e)
                    log.warning("rak gagal: %r", e)
        except Exception:  # noqa: BLE001  (timeout)
            errors.append(MusicError("YouTube Music terlalu lama merespons"))
    if not shelves:
        raise MusicError(str(errors[0]) if errors else "Tidak ada hasil dari YouTube Music")
    order = {c[0]: i for i, c in enumerate(picks)}
    return sorted(shelves, key=lambda s: order[s["id"]])


def categories() -> list[dict]:
    return [{"id": c[0], "title": c[1], "query": c[2], "color": c[3]} for c in CATEGORIES]


# ------------------------------------------------------------ audio langsung
def _visionos_player(video_id: str, attempts: int = 3) -> dict:
    session, last = get_session(), None
    for attempt in range(attempts):
        client = web_client(session["ytcfg"])
        headers = {
            "content-type": "application/json", "accept": "application/json", "accept-language": "en-US,en;q=0.9",
            "origin": YTM, "x-origin": YTM, "referer": YTM + "/", "user-agent": VISIONOS_UA,
            "x-goog-api-format-version": "1", "x-youtube-client-name": "101", "x-youtube-client-version": "0.1",
            "x-goog-visitor-id": client["visitorData"], "cache-control": "no-cache",
        }
        if session["cookie"]:
            headers["cookie"] = session["cookie"]
        body = {
            "context": {"client": {
                "clientName": "VISIONOS", "clientVersion": "0.1", "osName": "VISION_OS", "osVersion": "1.3",
                "deviceMake": "Apple", "deviceModel": "RealityDevice14,1", "platform": "MOBILE",
                "gl": "US", "hl": "en", "visitorData": client["visitorData"]},
                "request": {"internalExperimentFlags": [], "useSsl": True}, "user": {"lockedSafetyMode": False}},
            "videoId": video_id, "contentCheckOk": True, "racyCheckOk": True,
        }
        try:
            r = _req("POST", YTM + "/youtubei/v1/player?prettyPrint=false", headers=headers, data=json.dumps(body))
            if r.status_code == 200:
                data = r.json()
                ps = data.get("playabilityStatus") or {}
                last = ps.get("reason") or ps.get("status")
                if (data.get("streamingData") or {}).get("adaptiveFormats"):
                    return data
            else:
                last = f"HTTP {r.status_code}"
        except MusicError as e:
            last = str(e)
        if attempt < attempts - 1:
            time.sleep(1.2 * (attempt + 1))
            session = get_session(force=True)
    raise MusicError(f"Audio tidak tersedia ({last or 'UNKNOWN'})")


_audio: dict[str, dict] = {}
_alock = threading.Lock()


def audio_info(video_id: str, fresh: bool = False) -> dict:
    if not re.fullmatch(r"[A-Za-z0-9_-]{11}", video_id):
        raise MusicError("videoId tidak valid", 400)
    with _alock:
        hit = _audio.get(video_id)
    if hit and not fresh and hit["expire"] - time.time() > 300:
        return hit
    data = _visionos_player(video_id)
    fmts = [f for f in (data.get("streamingData") or {}).get("adaptiveFormats", [])
            if (f.get("mimeType") or "").startswith("audio/") and f.get("url")]
    if not fmts:
        raise MusicError("Tidak ada format audio dengan URL langsung")
    # m4a (AAC) lebih kompatibel di semua browser/iOS; webm/opus sebagai cadangan
    mp4 = [f for f in fmts if f["mimeType"].startswith("audio/mp4")]
    best = max(mp4 or fmts, key=lambda f: int(f.get("bitrate") or 0))
    q = parse_qs(urlparse(best["url"]).query)
    info = {"url": best["url"], "mime": best["mimeType"].split(";")[0], "bitrate": int(best.get("bitrate") or 0),
            "length": int(best["contentLength"]) if best.get("contentLength") else None,
            "expire": int((q.get("expire") or [time.time() + 3600])[0])}
    with _alock:
        _audio[video_id] = info
        if len(_audio) > 400:
            for k in sorted(_audio, key=lambda x: _audio[x]["expire"])[:100]:
                _audio.pop(k, None)
    return info


def open_stream(video_id: str, range_header: str | None):
    """Buka koneksi upstream ke googlevideo (dengan Range dari browser)."""
    for attempt in range(2):
        info = audio_info(video_id, fresh=attempt > 0)
        h = {"User-Agent": STREAM_UA}
        if range_header:
            h["Range"] = range_header
        r = requests.get(info["url"], headers=h, stream=True, timeout=20, proxies=_proxies())
        if r.status_code in (200, 206):
            return r
        r.close()
        if r.status_code not in (403, 410):
            break
    raise MusicError(f"googlevideo HTTP {r.status_code}")
