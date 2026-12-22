import dns from "node:dns";
import fs from "node:fs";

dns.setDefaultResultOrder("ipv4first");

function getSessionConfig() {
  // konfigurasi: situs publik, tidak ada token/session/csrf di capture. Search ditemukan sebagai hx-get di HTML komiku.org.
  return {
    base: "https://komiku.org",
    api: "https://api.komiku.org",
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36",
    acceptLanguage: "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
  };
}

const config = getSessionConfig();
const TIMEOUT_MS = 30000;
const RETRIES = 2;

class HttpError extends Error {
  constructor(status, url, body) {
    super(`HTTP ${status} untuk ${url}: ${body.replace(/\s+/g, " ").trim().slice(0, 200)}`);
    this.status = status;
  }
}

class InputError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function decodeEntities(value) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

async function requestText(url, referer) {
  let lastError;
  for (let attempt = 0; attempt <= RETRIES; attempt += 1) {
    try {
      const response = await fetch(url, {
        redirect: "follow",
        headers: {
          "user-agent": config.userAgent,
          accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "accept-language": config.acceptLanguage,
          ...(referer ? { referer } : {}),
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const text = await response.text();
      if (!response.ok) {
        const error = new HttpError(response.status, url, text);
        if ([429, 500, 502, 503, 504].includes(response.status) && attempt < RETRIES) {
          lastError = error;
          await sleep(700 * (attempt + 1));
          continue;
        }
        throw error;
      }
      return { url: response.url, status: response.status, text };
    } catch (error) {
      if (error instanceof HttpError) throw error;
      lastError = error;
      if (attempt < RETRIES) {
        await sleep(700 * (attempt + 1));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

function absolute(href, base) {
  return new URL(decodeEntities(href), base).href;
}

function stripTags(value) {
  return decodeEntities(value.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
}

function parseSearch(html, base) {
  if (/class="no-results"/.test(html)) return [];
  const results = [];
  for (const block of html.split('<div class="bge">').slice(1)) {
    const titleMatch = block.match(/<a\s+href="([^"]+)"[^>]*>\s*<h3>([\s\S]*?)<\/h3>/);
    if (!titleMatch) continue;

    const updateMatch = block.match(/<p>\s*([\s\S]*?)\s*<\/p>/);
    const thumbnailMatch = block.match(/<img\b[^>]*\b(?:data-src|src)="([^"]+)"/);
    const infoMatch = block.match(/<div class="tpe1_inf">([\s\S]*?)<\/div>/);
    const typeMatch = infoMatch ? infoMatch[1].match(/<b>([\s\S]*?)<\/b>/) : null;
    const genreText = infoMatch ? stripTags(infoMatch[1].replace(/<b>[\s\S]*?<\/b>/, "")) : "";

    results.push({
      url: absolute(titleMatch[1], base),
      title: stripTags(titleMatch[2]),
      type: typeMatch ? stripTags(typeMatch[1]) : null,
      genres: genreText ? genreText.split(",").map((value) => value.trim()).filter(Boolean) : [],
      thumbnail: thumbnailMatch ? absolute(thumbnailMatch[1], base) : null,
      update: updateMatch ? stripTags(updateMatch[1]) : null,
    });
  }
  if (results.length === 0 && /class="bge"/.test(html)) {
    throw new Error("Struktur hasil search komiku berubah: blok .bge ada tetapi tautan <h3> tidak ditemukan.");
  }
  return results;
}

function readJsonString(source, key) {
  const match = source.match(new RegExp(`\\b${key}:"((?:\\\\.|[^"\\\\])*)"`));
  if (!match) return null;
  return JSON.parse(`"${match[1]}"`);
}

function parseChapter(html, pageUrl, base) {
  const chapterData = html.match(/var chapterData=(\{[\s\S]*?\});/);
  if (!chapterData) {
    throw new Error(`Struktur halaman baca berubah: chapterData tidak ditemukan di ${pageUrl}`);
  }
  const series = readJsonString(chapterData[1], "series");
  const seriesPath = readJsonString(chapterData[1], "link_series");
  if (!seriesPath) {
    throw new Error(`Struktur halaman baca berubah: link_series tidak ditemukan di ${pageUrl}`);
  }

  const images = [];
  for (const tag of html.matchAll(/<img\b[^>]*>/g)) {
    const value = tag[0];
    if (!/\bclass="[^"]*\bklazy\b/.test(value)) continue;
    const source = value.match(/\bdata-src="([^"]+)"/) ?? value.match(/\bsrc="([^"]+)"/);
    if (source) images.push(decodeEntities(source[1]));
  }
  if (images.length === 0) {
    throw new Error(`Struktur halaman baca berubah: URL gambar tidak ditemukan di ${pageUrl}`);
  }

  return { series, seriesUrl: absolute(seriesPath, base), images };
}

function parseInfoTable(html) {
  const table = html.match(/<table class="inftable">([\s\S]*?)<\/table>/);
  const info = {};
  if (!table) return info;
  for (const row of table[1].matchAll(/<tr>\s*<td>([\s\S]*?)<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>\s*<\/tr>/g)) {
    const key = stripTags(row[1]).replace(/:$/, "");
    const list = [...row[2].matchAll(/<li\b[^>]*>[\s\S]*?<span>([\s\S]*?)<\/span>/g)].map((match) => stripTags(match[1]));
    info[key] = list.length > 0 ? list : stripTags(row[2]);
  }
  return info;
}

function parseDetail(html, pageUrl, base) {
  const table = html.match(/<table[^>]*id="Daftar_Chapter"[\s\S]*?<\/table>/);
  if (!table) {
    throw new Error(`Struktur halaman detail berubah: tabel Daftar_Chapter tidak ditemukan di ${pageUrl}`);
  }
  const chapters = [];
  for (const match of table[0].matchAll(/<a\b[^>]*href="([^"]+)"[^>]*itemprop="url"/g)) {
    chapters.push(absolute(match[1], base));
  }
  if (chapters.length === 0) {
    throw new Error(`Struktur halaman detail berubah: daftar chapter kosong di ${pageUrl}`);
  }

  const mangaData = html.match(/var mangaData=(\{[\s\S]*?\});/);
  const data = mangaData ? mangaData[1] : "";
  const titleFallback = html.match(/<h1>[\s\S]*?<span itemprop="name"[^>]*>([\s\S]*?)<\/span>[\s\S]*?<\/h1>/);
  const title = readJsonString(data, "judul") ?? (titleFallback ? stripTags(titleFallback[1]) : null);
  const id = data.match(/\bid:'([^']*)'/) ?? html.match(/data-series-id="(\d+)"/);
  const infoSection = html.match(/<section id="Informasi">([\s\S]*?)<\/section>/);
  const thumbnailTag = infoSection ? infoSection[1].match(/<img\b[^>]*>/) : null;
  const thumbnailSource = thumbnailTag ? thumbnailTag[0].match(/\bdata-src="([^"]+)"/) ?? thumbnailTag[0].match(/\bsrc="([^"]+)"/) : null;
  const cover = data.match(/\bcover:'([^']+)'/);
  const initialChapters = [];
  if (infoSection) {
    for (const match of infoSection[1].matchAll(/<div class="new1[^"]*">\s*<a\s+href="([^"]+)"[^>]*>\s*<span>([^<]*)<\/span>\s*<span>([^<]*)<\/span>/g)) {
      initialChapters.push({
        label: stripTags(match[2]).replace(/:$/, ""),
        chapter: stripTags(match[3]),
        url: absolute(match[1], base),
      });
    }
  }

  return {
    url: pageUrl,
    id: id ? id[1] : null,
    title,
    synopsis: html.match(/<p class="desc"[^>]*>([\s\S]*?)<\/p>/) ? stripTags(html.match(/<p class="desc"[^>]*>([\s\S]*?)<\/p>/)[1]) : null,
    thumbnail: thumbnailSource ? absolute(thumbnailSource[1], base) : cover ? cover[1] : null,
    metadata: parseInfoTable(html),
    published: html.match(/<meta itemprop="datePublished" content="([^"]+)"/)?.[1] ?? null,
    modified: html.match(/<meta itemprop="dateModified" content="([^"]+)"/)?.[1] ?? null,
    language: html.match(/<meta itemprop="inLanguage" content="([^"]+)"/)?.[1] ?? null,
    firstChapter: initialChapters.find((item) => /awal/i.test(item.label))?.url ?? null,
    latestChapter: initialChapters.find((item) => /terbaru/i.test(item.label))?.url ?? null,
    chapterCount: chapters.length,
    chapters,
  };
}

async function runSearch(keyword) {
  const searchUrl = `${config.api}/?${new URLSearchParams({ post_type: "manga", s: keyword })}`;
  const search = await requestText(searchUrl, `${config.base}/`);
  return parseSearch(search.text, config.base);
}

async function runDetail(mangaUrl) {
  const url = new URL(mangaUrl, config.base).href;
  const detail = await requestText(url, `${config.base}/`);
  return parseDetail(detail.text, url, config.base);
}

async function runRead(chapterUrl) {
  const url = new URL(chapterUrl, config.base).href;
  const chapter = await requestText(url, `${config.base}/`);
  return parseChapter(chapter.text, url, config.base).images;
}

function readInputs(args) {
  const values = [];
  for (const arg of args) {
    if (fs.existsSync(arg) && fs.statSync(arg).isFile()) {
      for (const line of fs.readFileSync(arg, "utf8").split(/\r?\n/)) {
        const value = line.trim();
        if (value) values.push(value);
      }
    } else {
      values.push(arg);
    }
  }
  return [...new Set(values)];
}

const USAGE = `Pemakaian:
  node komiku.mjs search "kata kunci" ["kata kunci lain"...]
  node komiku.mjs detail "https://komiku.org/manga/<slug>/" ["URL lain"...]
  node komiku.mjs read "https://komiku.org/<slug>-chapter-<n>/" ["URL lain"...]
  node komiku.mjs --help

Setiap argumen boleh berupa teks biasa atau path file yang ada.
File dibaca satu nilai per baris.

Mode:
  search  daftar manga/manhwa + metadata (url, title, type, genres, thumbnail, update)
  detail  satu objek per manga (sinopsis, metadata, chapter, dll)
  read    daftar URL gambar dari halaman baca

Output: satu objek JSON { status, code, input, result }.`;

async function main() {
  const args = process.argv.slice(2);
  const mode = args[0];
  const inputs = readInputs(args.slice(1));
  const input = args.slice(1).join(" ");

  if (mode === "--help" || mode === "-h" || mode === "help") {
    console.log(USAGE);
    return;
  }

  if (!["search", "detail", "read"].includes(mode) || inputs.length === 0) {
    console.error(USAGE);
    console.log(JSON.stringify({ status: false, code: 400, input, result: null }, null, 2));
    process.exitCode = 1;
    return;
  }

  const result = [];
  for (const value of inputs) {
    if (mode === "search") result.push(...(await runSearch(value)));
    if (mode === "detail") result.push(await runDetail(value));
    if (mode === "read") result.push(...(await runRead(value)));
  }

  const seen = new Set();
  const unique = result.filter((item) => {
    const key = typeof item === "string" ? item : item.url;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  console.log(JSON.stringify({ status: true, code: 200, input, result: unique }, null, 2));
}

main().catch((error) => {
  console.error(error.cause?.code ? `${error.message} (${error.cause.code})` : error.message);
  const code = error.status ?? (error.cause || error.name === "TimeoutError" ? 0 : 500);
  console.log(JSON.stringify({ status: false, code, input: process.argv.slice(3).join(" "), result: null }, null, 2));
  process.exitCode = 1;
});
