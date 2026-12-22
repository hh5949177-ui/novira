"""Data demo (MOCK=1) — hanya untuk mencoba tampilan tanpa internet.

Semua gambar dibuat sebagai SVG di server. Tidak ada konten asli.
"""
from __future__ import annotations

import colorsys
import random

ADJ = ["Bayangan", "Pedang", "Langit", "Naga", "Bintang", "Samudra", "Api", "Rembulan", "Badai", "Ksatria"]
NOUN = ["Terakhir", "Abadi", "Merah", "Kegelapan", "Kerajaan", "Takdir", "Pahlawan", "Senja", "Legenda", "Cahaya"]
GENRE = ["Action", "Fantasy", "Romance", "Comedy", "Isekai", "Drama", "Horror"]


def _title(i: int) -> str:
    r = random.Random(i)
    return f"{r.choice(ADJ)} {r.choice(NOUN)} {i % 7 + 1}"


def _hue(i: int) -> float:
    return random.Random(i * 7).random()


def comic(i: int) -> dict:
    return {
        "title": _title(i),
        "description": "Komik demo untuk menguji tampilan aplikasi.",
        "latest_chapter": f"Chapter {i % 40 + 12}",
        "thumbnail": f"/mock/cover/{i}.svg",
        "param": f"demo-{i}",
    }


def comics(seed: str | None, n: int = 36) -> list[dict]:
    r = random.Random(seed)
    ids = r.sample(range(1, 121), n)
    return [comic(i) for i in ids]


def detail(param: str) -> dict:
    i = int(param.split("-")[-1])
    c = comic(i)
    n = i % 40 + 12
    r = random.Random(i)
    return {
        "title": c["title"],
        "param": param,
        "thumbnail": c["thumbnail"],
        "genre": r.sample(GENRE, 3),
        "synopsis": "Ini adalah komik demo. Aktifkan scraper asli dengan menjalankan tanpa MOCK=1 "
        "pada jaringan yang bisa mengakses komiku.org.",
        "author": "Penulis Demo",
        "status": "Berlanjut",
        "type": "Manga",
        "chapters": [
            {"chapter": f"Chapter {k}", "number": float(k), "param": f"demo-{i}-chapter-{k}", "release": f"{k} hari lalu"}
            for k in range(1, n + 1)
        ],
        "similars": [
            {"title": comic(j)["title"], "thumbnail": comic(j)["thumbnail"], "synopsis": "", "param": f"demo-{j}"}
            for j in r.sample(range(1, 121), 6)
        ],
    }


def chapter(param: str) -> list[dict]:
    pages = [{"src": f"/mock/page/{param}/{k}.svg", "ad": False} for k in range(1, 9)]
    pages.insert(0, {"src": "/mock/ad.svg", "ad": True})  # contoh iklan untuk menguji pemblokir
    return pages


def _rgb(h, s, v):
    r, g, b = colorsys.hsv_to_rgb(h, s, v)
    return f"#{int(r*255):02x}{int(g*255):02x}{int(b*255):02x}"


def cover_svg(i: int) -> str:
    h = _hue(i)
    a, b = _rgb(h, 0.65, 0.85), _rgb((h + 0.15) % 1, 0.8, 0.45)
    t = _title(i)
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 420">'
        f'<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{a}"/>'
        f'<stop offset="1" stop-color="{b}"/></linearGradient></defs>'
        '<rect width="300" height="420" fill="url(#g)"/>'
        '<circle cx="230" cy="90" r="70" fill="#fff" opacity=".18"/>'
        '<circle cx="60" cy="330" r="110" fill="#000" opacity=".15"/>'
        f'<text x="24" y="360" font-family="sans-serif" font-weight="800" font-size="26" fill="#fff">{t[:18]}</text>'
        '</svg>'
    )


def page_svg(param: str, k: int) -> str:
    h = random.Random(param + str(k)).random()
    a, b = _rgb(h, 0.35, 0.95), _rgb((h + 0.2) % 1, 0.45, 0.8)
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1200">'
        f'<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{a}"/>'
        f'<stop offset="1" stop-color="{b}"/></linearGradient></defs>'
        '<rect width="800" height="1200" fill="url(#g)"/>'
        '<rect x="40" y="40" width="720" height="500" fill="#fff" opacity=".55" rx="12"/>'
        '<rect x="40" y="580" width="340" height="580" fill="#fff" opacity=".55" rx="12"/>'
        '<rect x="420" y="580" width="340" height="280" fill="#fff" opacity=".55" rx="12"/>'
        '<rect x="420" y="880" width="340" height="280" fill="#fff" opacity=".55" rx="12"/>'
        f'<text x="400" y="320" text-anchor="middle" font-family="sans-serif" font-size="120" font-weight="800" fill="#000" opacity=".25">{k}</text>'
        '</svg>'
    )


# ----------------------------------------------------------------- musik
def _track(i: int) -> dict:
    r = random.Random(i)
    return {
        "id": f"mock{i:03d}",
        "title": f"{r.choice(ADJ)} {r.choice(NOUN)}",
        "artist": r.choice(["Nara", "Bayu Kelana", "Aluna", "The Senja", "DJ Fajar", "Mira Ayu"]),
        "duration": r.randint(150, 300),
        "cover": f"/mock/cover/{i}.svg",
        "views": f"{r.randint(1, 900)} rb x ditonton",
    }


def tracks(seed: str, n: int = 14) -> list[dict]:
    r = random.Random(seed)
    return [_track(i) for i in r.sample(range(1, 200), n)]


def shelves(cats: list[dict], seed: str | None) -> list[dict]:
    r = random.Random(seed)
    return [
        {"id": c["id"], "title": c["title"], "color": c["color"], "items": tracks(f"{c['id']}{r.random()}")}
        for c in r.sample(cats, 6)
    ]


def ad_svg() -> str:
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 160"><rect width="800" height="160" fill="#1d4ed8"/>'
        '<text x="400" y="90" text-anchor="middle" font-family="sans-serif" font-size="40" font-weight="800" fill="#fff">IKLAN DEMO</text></svg>'
    )


# ------------------------------------------------------------------- anime (demo)
def anime_card(i: int) -> dict:
    return {"id": 9000 + i, "slug": str(9000 + i), "title": _title(i), "image": f"/mock/cover/{i}.svg",
            "episode": f"TV · {2000 + i}", "score": f"{7 + (i % 20) / 10:.2f}", "status": ""}


def anime_list(page: int) -> list[dict]:
    return [anime_card(i) for i in range(18)] if page == 1 else []


def anime_detail(aid: int) -> dict:
    i = aid - 9000
    return {"id": aid, "slug": str(aid), "title": _title(i), "altTitle": "Demo", "image": f"/mock/cover/{i}.svg", "score": "8.20",
            "synopsis": "Ini adalah sinopsis demo untuk menguji tampilan halaman detail anime. " * 3,
            "genres": ["Action", "Fantasy"], "metadata": {"type": "TV"}, "url": "https://avanime.id/",
            "episodes": [{"number": n} for n in range(1, 13)]}


def anime_episode(aid: int, ep: int) -> dict:
    return {"id": aid, "episode": ep, "title": _title(aid - 9000), "pageUrl": "https://avanime.id/", "subtitles": [],
            "streams": [{"id": "0", "server": "Demo", "quality": "720p", "label": "Demo 720p", "kind": "iframe", "url": f"/mock/embed?ep={ep}"},
                        {"id": "1", "server": "Demo", "quality": "480p", "label": "Demo 480p", "kind": "iframe", "url": f"/mock/embed?ep={ep}b"}]}
