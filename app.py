"""Server Komik & Musik.

Jalankan:   python app.py            (scraper asli)
            MOCK=1 python app.py     (data demo tanpa internet)
"""
from __future__ import annotations

import os
import random
import secrets
from pathlib import Path

import requests as _rq
from flask import Flask, Response, jsonify, request, send_from_directory, stream_with_context

MOCK = os.getenv("MOCK") == "1"
ROOT = Path(__file__).resolve().parent

app = Flask(__name__, static_folder=str(ROOT / "static"), static_url_path="")
app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 0  # selalu ambil CSS/JS terbaru
app.json.ensure_ascii = False


@app.after_request
def _no_cache(resp):
    """Selalu ambil file terbaru (JS/CSS) agar pembaruan langsung terlihat di HP."""
    if not request.path.startswith("/api/img") and not request.path.startswith("/api/music/stream"):
        if request.path == "/" or request.path.endswith((".js", ".css", ".html")):
            resp.headers["Cache-Control"] = "no-store, max-age=0"
    return resp

if MOCK:
    from scrapers import mock
else:
    from scrapers import komiku, music, nonton

if MOCK:  # music.py butuh ytscrape; di mode demo cukup daftar kategori
    CATS = [
        {"id": "pop", "title": "Pop", "query": "pop", "color": "#e91e63"},
        {"id": "lofi", "title": "Lo-fi", "query": "lofi", "color": "#7e57c2"},
        {"id": "rock", "title": "Rock", "query": "rock", "color": "#8d6e63"},
        {"id": "edm", "title": "EDM", "query": "edm", "color": "#00e5ff"},
        {"id": "jazz", "title": "Jazz", "query": "jazz", "color": "#ffa726"},
        {"id": "indie", "title": "Indie", "query": "indie", "color": "#78909c"},
        {"id": "anime", "title": "Anime", "query": "anime", "color": "#29b6f6"},
    ]


def ok(data, **extra):
    resp = jsonify({"data": data, **extra})
    resp.headers["Cache-Control"] = "no-store"
    return resp


def fail(err: Exception, code: int = 502):
    app.logger.error("API error: %r", err)
    return jsonify({"error": str(err) or err.__class__.__name__}), code


def seed() -> str:
    return request.args.get("seed") or secrets.token_hex(4)


# ------------------------------------------------------------------ halaman
@app.get("/")
def index():
    return send_from_directory(app.static_folder, "index.html")


@app.get("/api/diag")
def diag():
    """Cek cepat koneksi ke Komiku & YouTube Music dari server (untuk menemukan penyebab error)."""
    import time as _t
    out = {}

    def probe(name, fn):
        t0 = _t.time()
        try:
            r = fn()
            out[name] = {"ok": True, "ms": int((_t.time() - t0) * 1000), "info": r}
        except Exception as e:  # noqa: BLE001
            out[name] = {"ok": False, "ms": int((_t.time() - t0) * 1000), "error": f"{e.__class__.__name__}: {e}"[:300]}

    if MOCK:
        return ok({"mock": True})
    first = {}

    def home():
        items = komiku.search("a")
        first["c"] = items[0] if items else None
        return f"{len(items)} komik"

    probe("komiku_pencarian", home)
    if first.get("c"):
        c = first["c"]
        probe("komiku_detail", lambda: f"{len(komiku.detail(c['param'], c.get('url'), c.get('title'))['chapters'])} chapter ({c['title']})")
    probe("anime_daftar", lambda: f"{len(nonton.home(1))} anime")
    probe("musik_pencarian", lambda: f"{len(music.search('lofi'))} lagu")
    return ok(out)


@app.get("/api/health")
def health():
    return ok({"mock": MOCK})


# -------------------------------------------------------------------- anime
def _base():
    b = (request.args.get("base") or "").strip()
    if "avanime" in b:  # alamat lama dari sumber sebelumnya: abaikan
        b = ""
    return nonton.public_base(b)


@app.get("/api/anime/list")
def anime_list():
    page = max(1, request.args.get("page", 1, type=int))
    try:
        return ok(mock.anime_list(page) if MOCK else nonton.home(page, _base()))
    except Exception as e:  # noqa: BLE001
        return fail(e)


@app.get("/api/anime/search")
def anime_search():
    q = (request.args.get("q") or "").strip()
    if len(q) < 2:
        return ok([])
    try:
        if MOCK:
            return ok([a for a in mock.anime_list(1) + mock.anime_list(2) if q.lower() in a["title"].lower()])
        return ok(nonton.search(q, _base()))
    except Exception as e:  # noqa: BLE001
        return fail(e)


@app.get("/api/anime/detail/<aid>")
def anime_detail(aid):
    try:
        return ok(mock.anime_detail(int(aid) if aid.isdigit() else 0) if MOCK else nonton.detail(aid, _base()))
    except Exception as e:  # noqa: BLE001
        return fail(e)


@app.get("/api/anime/inspect")
def anime_inspect():
    path = request.args.get("path", "/")
    try:
        return ok({"mock": True} if MOCK else nonton.inspect(path, _base()))
    except Exception as e:  # noqa: BLE001
        return fail(e)


@app.get("/api/anime/episode/<aid>/<int:ep>")
def anime_episode(aid, ep):
    try:
        return ok(mock.anime_episode(int(aid) if aid.isdigit() else 0, ep) if MOCK else nonton.episode(aid, ep, _base()))
    except Exception as e:  # noqa: BLE001
        return fail(e)


@app.get("/api/anime/play")
def anime_play():
    """Tukar URL /play/... menjadi tautan streaming bertanda tangan (dipanggil saat server dipilih)."""
    try:
        if MOCK:
            return ok({"url": "", "kind": "embed"})
        raise ValueError("Tidak dipakai pada sumber ini")
    except Exception as e:  # noqa: BLE001
        return fail(e)


@app.get("/api/anime/proxy")
def anime_proxy():
    """Proxy media (mp4/HLS/subtitle) dengan Referer situs asli + Range; playlist HLS ditulis ulang."""
    from urllib.parse import quote as _q

    url = request.args.get("u", "")
    try:
        ref = request.args.get("ref") or None
        up = nonton.open_media(url, request.headers.get("Range"), _base(), ref)
    except Exception as e:  # noqa: BLE001
        return fail(e)
    ctype = up.headers.get("Content-Type", "application/octet-stream")
    if up.status_code >= 400:
        up.close()
        return Response(f"Sumber menolak (HTTP {up.status_code})", status=up.status_code)
    if "mpegurl" in ctype.lower() or url.split("?")[0].lower().endswith(".m3u8"):
        body = nonton.rewrite_m3u8(up.text, up.url, lambda u: "/api/anime/proxy?u=" + _q(u, safe="") + ("&ref=" + _q(ref, safe="") if ref else ""))
        return Response(body, mimetype="application/vnd.apple.mpegurl", headers={"Cache-Control": "no-store"})
    hdr = {k: v for k, v in up.headers.items() if k.lower() in ("content-length", "content-range", "accept-ranges", "content-type")}
    hdr.setdefault("Accept-Ranges", "bytes")
    return Response(up.iter_content(64 * 1024), status=up.status_code, headers=hdr)


# -------------------------------------------------------------------- komik
@app.get("/api/comics/home")
def comics_home():
    page = max(1, request.args.get("page", 1, type=int))
    genre = request.args.get("genre") or None
    try:
        if MOCK:
            return ok(mock.comics(seed()))
        return ok(komiku.home(page, genre, seed()))
    except Exception as e:  # noqa: BLE001
        return fail(e)


@app.get("/api/comics/search")
def comics_search():
    q = (request.args.get("q") or "").strip()
    if not q:
        return ok([])
    try:
        if MOCK:
            return ok([c for c in mock.comics("s", 60) if q.lower() in c["title"].lower()])
        return ok(komiku.search(q, request.args.get("page", 1, type=int)))
    except Exception as e:  # noqa: BLE001
        return fail(e)


@app.get("/api/comics/genres")
def comics_genres():
    return ok(mock_genres() if MOCK else komiku.GENRES)


def mock_genres():
    return ["action", "fantasy", "romance", "comedy", "isekai", "drama", "horror"]


@app.get("/api/comics/detail/<param>")
def comics_detail(param):
    try:
        return ok(mock.detail(param) if MOCK else komiku.detail(param, request.args.get('u'), request.args.get('t')))
    except Exception as e:  # noqa: BLE001
        return fail(e)


@app.get("/api/comics/chapter/<path:param>")
def comics_chapter(param):
    try:
        return ok(mock.chapter(param) if MOCK else komiku.chapter_images(param))
    except Exception as e:  # noqa: BLE001
        return fail(e)


@app.get("/api/img")
def img_proxy():
    """Proxy gambar komik (situs sumber memblokir hotlink tanpa Referer)."""
    url = request.args.get("url", "")
    if MOCK or not komiku.image_allowed(url):
        return ("", 400)
    try:
        body, ctype = komiku.fetch_image(url)
    except Exception as e:  # noqa: BLE001
        app.logger.warning("img proxy gagal %s: %r", url, e)
        return ("", 502)
    return Response(body, content_type=ctype, headers={"Cache-Control": "public, max-age=604800"})


# -------------------------------------------------------------------- musik
def _region() -> str:
    r = (request.args.get("region", "ID") or "ID")[:2].upper()
    return r if r.isalpha() else "ID"


@app.get("/api/music/home")
def music_home():
    try:
        if MOCK:
            return ok(mock.shelves(CATS, seed()))
        return ok(music.home(_region(), "id", seed()))
    except Exception as e:  # noqa: BLE001
        return fail(e)


@app.get("/api/music/categories")
def music_categories():
    return ok(CATS if MOCK else music.categories())


@app.get("/api/music/search")
def music_search():
    q = (request.args.get("q") or "").strip()
    if not q:
        return ok([])
    limit = min(request.args.get("limit", 30, type=int), 50)
    offset = max(request.args.get("offset", 0, type=int), 0)
    try:
        if MOCK:
            return ok(mock.tracks(f"{q}{offset}", limit))
        return ok(music.search(q, limit, offset, _region()))
    except Exception as e:  # noqa: BLE001
        return fail(e)


@app.get("/api/music/audio/<vid>")
def music_audio(vid):
    """Cek apakah audio tersedia (dipakai UI untuk menampilkan alasan error yang jelas)."""
    try:
        i = music.audio_info(vid)
        return ok({"mime": i["mime"], "bitrate": i["bitrate"], "length": i["length"]})
    except Exception as e:  # noqa: BLE001
        return fail(e, getattr(e, "code", 502))


@app.get("/api/music/stream/<vid>")
def music_stream(vid):
    """Alirkan audio googlevideo ke browser (mendukung Range/seek)."""
    if MOCK:
        return ("", 404)
    try:
        up = music.open_stream(vid, request.headers.get("Range"))
    except Exception as e:  # noqa: BLE001
        app.logger.warning("stream %s gagal: %r", vid, e)
        return jsonify({"error": str(e)}), getattr(e, "code", 502)
    h = {"Accept-Ranges": "bytes", "Cache-Control": "no-store"}
    for k in ("Content-Type", "Content-Length", "Content-Range"):
        if up.headers.get(k):
            h[k] = up.headers[k]

    def gen():
        try:
            for chunk in up.iter_content(64 * 1024):
                yield chunk
        except (_rq.RequestException, GeneratorExit):
            pass
        finally:
            up.close()

    return Response(stream_with_context(gen()), status=up.status_code, headers=h)


# --------------------------------------------------------------- aset demo
if MOCK:

    @app.get("/mock/cover/<int:i>.svg")
    def mock_cover(i):
        return Response(mock.cover_svg(i), mimetype="image/svg+xml")

    @app.get("/mock/embed")
    def mock_embed():
        ep = request.args.get("ep", "1")
        return Response(f"<body style='margin:0;display:grid;place-items:center;height:100vh;background:#111;color:#fff;font:600 20px system-ui'>Pemutar demo · Episode {ep}</body>", mimetype="text/html")

    @app.get("/mock/ad.svg")
    def mock_ad():
        return Response(mock.ad_svg(), mimetype="image/svg+xml")

    @app.get("/mock/page/<path:param>/<int:k>.svg")
    def mock_page(param, k):
        return Response(mock.page_svg(param, k), mimetype="image/svg+xml")


if __name__ == "__main__":
    port = int(os.getenv("PORT", "5000"))
    print(f"\n  Komik & Musik berjalan di http://localhost:{port}  (mock={MOCK})\n")
    app.run(host=os.getenv("HOST", "0.0.0.0"), port=port, debug=False, threaded=True)
