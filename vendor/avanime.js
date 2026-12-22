import dns from "node:dns";
import fs from "node:fs";

dns.setDefaultResultOrder("ipv4first");

function getSessionConfig() {
  // Konfigurasi sesi avanime.id. Tidak ada token/nonce statis: URL /play/... dan signed URL
  // streaming dibuat server per request, jadi selalu diambil ulang saat dijalankan.
  // Ganti userAgent / timeoutMs kalau server menolak atau terlalu lambat.
  return {
    baseUrl: "https://avanime.id",
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36",
    acceptLanguage: "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
    timeoutMs: 30000,
    retries: 2,
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchText(url, session, accept) {
  let lastError;
  for (let attempt = 0; attempt <= session.retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": session.userAgent,
          Accept: accept || "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": session.acceptLanguage,
        },
        redirect: "follow",
        signal: AbortSignal.timeout(session.timeoutMs),
      });
      const body = await res.text();
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status} ${res.statusText}: ${url}`);
        err.status = res.status;
        err.body = body;
        throw err;
      }
      return body;
    } catch (err) {
      if (err.status) throw err;
      lastError = err;
      if (attempt < session.retries) await sleep(1500 * (attempt + 1));
    }
  }
  throw lastError;
}

async function fetchJson(url, session) {
  const body = await fetchText(url, session, "application/json");
  try {
    return JSON.parse(body);
  } catch {
    const err = new Error(`Response bukan JSON: ${url}`);
    err.body = body;
    throw err;
  }
}

function decodeEntities(value) {
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return String(value).replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity) => {
    if (entity[0] === "#") {
      const hex = entity[1].toLowerCase() === "x";
      const code = parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return named[entity.toLowerCase()] ?? match;
  });
}

function stripTags(html) {
  return decodeEntities(
    String(html)
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/\s+/g, " ")
    .trim();
}

function matchOne(html, regex) {
  const match = html.match(regex);
  return match ? match[1] : null;
}

function absoluteUrl(value, session) {
  if (!value) return null;
  try {
    return new URL(decodeEntities(value), session.baseUrl).href;
  } catch {
    return value;
  }
}

function extractScriptJson(html, id) {
  const key = html.indexOf(`id="${id}"`);
  if (key === -1) return null;
  const start = html.lastIndexOf("<script", key);
  const end = html.indexOf("</script>", key);
  if (start === -1 || end === -1) return null;
  const raw = html.slice(html.indexOf(">", start) + 1, end).trim();
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function splitList(value) {
  return [...new Set(String(value).split(",").map((part) => part.trim()).filter(Boolean))];
}

function animeIdFromUrl(url) {
  const match = String(url).match(/\/anime\/id\/(\d+)/);
  return match ? Number(match[1]) : null;
}

async function searchKeyword(keyword, session) {
  const data = await fetchJson(
    `${session.baseUrl}/cari-cepat?q=${encodeURIComponent(keyword)}`,
    session
  );
  return (data.results || []).map((item) => ({
    id: animeIdFromUrl(item.url),
    title: item.title,
    alt: item.alt || null,
    format: item.format || null,
    year: item.year ?? null,
    score: item.score ?? null,
    poster: item.poster || null,
    url: absoluteUrl(item.url, session),
  }));
}

function parseEpisodes(html, animeId, session) {
  const episodesData = extractScriptJson(html, "episodes-data") || [];
  const railLinks = new Map();
  for (const match of html.matchAll(/<a\b[^>]*class="episode-btn"[^>]*>/g)) {
    const tag = match[0];
    const href = matchOne(tag, /href="([^"]+)"/);
    const number = matchOne(tag, /data-episode="(\d+)"/);
    if (href && number) railLinks.set(Number(number), href);
  }

  return episodesData.map((ep) => {
    const qualities = {};
    for (const [key, value] of Object.entries(ep.qualities || {})) {
      qualities[key] = absoluteUrl(value, session);
    }
    return {
      episode: ep.episode,
      url: absoluteUrl(
        railLinks.get(ep.episode) || `/anime/id/${animeId}/episode/${ep.episode}`,
        session
      ),
      qualities,
      subtitle_qualities: ep.subtitle_qualities || null,
      subtitles: (ep.subtitles || []).map((sub) => ({
        label: sub.label,
        lang: sub.lang,
        url: absoluteUrl(sub.url, session),
      })),
    };
  });
}

function parseAnimePage(html, url, session) {
  const view = extractScriptJson(html, "anime-view-data") || {};
  const animeId = view.id ?? animeIdFromUrl(url);

  const metadata = {};
  const statsHtml = matchOne(html, /<dl class="mal-stats">([\s\S]*?)<\/dl>/);
  if (statsHtml) {
    const fields = {
      rating: "rating_score",
      tipe: "type",
      genre: "genres",
      produser: "producers",
      durasi: "duration",
      "tanggal rilis": "aired",
      studio: "studios",
      episode: "episode_count",
      status: "status",
    };
    for (const match of statsHtml.matchAll(
      /<div>\s*<dt>([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>\s*<\/div>/g
    )) {
      const label = stripTags(match[1]).toLowerCase();
      const key = fields[label];
      if (!key) continue;
      const value = stripTags(match[2]);
      metadata[key] = ["genres", "producers", "studios"].includes(key)
        ? splitList(value)
        : value;
    }
  }

  const ratingAverage = matchOne(html, /<p class="detail-rating-text">[^0-9]*([\d.]+)/);
  if (ratingAverage) metadata.rating_average = Number(ratingAverage);

  for (const match of html.matchAll(/<span class="genre-tag">([\s\S]*?)<\/span>/g)) {
    const value = stripTags(match[1]);
    if (/^(Winter|Spring|Summer|Fall) \d{4}$/.test(value)) metadata.season = value;
  }

  const displayName = stripTags(
    matchOne(html, /<p class="eyebrow detail-nama"[^>]*>([\s\S]*?)<\/p>/) || ""
  );
  const yearMatch = displayName.match(/(\d{4})\s*$/);

  return {
    type: "anime",
    id: animeId,
    title: view.title || stripTags(matchOne(html, /<title>([^<]*)<\/title>/) || ""),
    alt_title: view.alt || null,
    display_name: displayName || null,
    year: yearMatch ? Number(yearMatch[1]) : null,
    url,
    cover: absoluteUrl(view.cover, session),
    synopsis: stripTags(
      matchOne(html, /<p class="detail-synopsis">([\s\S]*?)<\/p>/) ||
        matchOne(html, /<meta name="description" content="([^"]*)"/) ||
        ""
    ) || null,
    metadata,
    episodes: parseEpisodes(html, animeId, session),
  };
}

const SERVER_ORDER = ["Vault", "EarnVid", "Streamtape", "MixDrop", "Filemoon", "Shard"];

function parseQualityKey(key) {
  const trimmed = String(key).trim();
  const server = SERVER_ORDER.find((name) => trimmed === name || trimmed.startsWith(name + " "));
  if (!server) {
    const parts = trimmed.split(" ");
    return { server: parts[0], quality: parts.slice(1).join(" ") || "Default" };
  }
  return { server, quality: trimmed.slice(server.length).trim() || "Default" };
}

async function getStream(episodeUrl, session) {
  const match = episodeUrl.match(/\/anime\/id\/(\d+)\/episode\/(\d+)/);
  if (!match) throw new Error(`URL episode tidak valid: ${episodeUrl}`);

  const animeId = Number(match[1]);
  const episodeNumber = Number(match[2]);
  const html = await fetchText(episodeUrl, session);
  const view = extractScriptJson(html, "anime-view-data") || {};
  const episodes = extractScriptJson(html, "episodes-data") || [];
  const episode = episodes.find((ep) => ep.episode === episodeNumber);
  if (!episode) {
    const available = episodes.map((ep) => ep.episode);
    throw new Error(
      `Episode ${episodeNumber} tidak ada di data halaman. Episode tersedia: ${available.join(", ") || "-"}`
    );
  }

  const qualities = [];
  for (const [key, value] of Object.entries(episode.qualities || {})) {
    const { server, quality } = parseQualityKey(key);
    const target = absoluteUrl(value, session);
    let parsed;
    try {
      parsed = new URL(target);
    } catch {
      parsed = null;
    }
    const isInternalPlay =
      parsed && parsed.origin === session.baseUrl && parsed.pathname.startsWith("/play/");

    if (isInternalPlay) {
      const token = await fetchJson(target, session);
      qualities.push({
        server,
        quality,
        play_url: target,
        stream_url: token.url,
        type: token.type || null,
        expires_at: token.expires_at ?? null,
      });
    } else {
      qualities.push({ server, quality, play_url: null, stream_url: target, type: "embed" });
    }
  }

  return {
    anime_id: animeId,
    anime_title: view.title || null,
    episode: episodeNumber,
    url: episodeUrl,
    qualities,
    subtitles: (episode.subtitles || []).map((sub) => ({
      label: sub.label,
      lang: sub.lang,
      url: absoluteUrl(sub.url, session),
    })),
  };
}

function readInputs(args) {
  const inputs = [];
  for (const arg of args) {
    let isFile = false;
    try {
      isFile = fs.existsSync(arg) && fs.statSync(arg).isFile();
    } catch {
      isFile = false;
    }
    if (isFile) {
      for (const line of fs.readFileSync(arg, "utf8").split(/\r?\n/)) {
        const value = line.trim();
        if (value) inputs.push(value);
      }
    } else {
      inputs.push(arg);
    }
  }
  return inputs;
}

function resolveAnimeUrl(value, session) {
  const raw = value.trim();
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("/")) return session.baseUrl + raw;
  if (/^\d+$/.test(raw)) return `${session.baseUrl}/anime/id/${raw}`;
  throw new Error(`URL anime tidak valid: ${value}`);
}

function resolveEpisodeUrl(value, session) {
  const raw = value.trim();
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("/")) return session.baseUrl + raw;
  if (/^\d+\/\d+$/.test(raw)) {
    const [animeId, episode] = raw.split("/");
    return `${session.baseUrl}/anime/id/${animeId}/episode/${episode}`;
  }
  throw new Error(`URL episode tidak valid: ${value}`);
}

const COMMANDS = ["search", "detail", "stream"];
const USAGE = [
  "Pemakaian:",
  '  node avanime.mjs search "kata kunci" ["kata kunci lain"...]',
  "  node avanime.mjs detail <url-anime|id> [url-anime|id...]",
  "  node avanime.mjs stream <url-episode|id/episode> [url-episode...]",
  "Argumen berupa path file yang ada dibaca satu baris per input.",
].join("\n");

async function main() {
  const args = process.argv.slice(2);
  const [command, ...rest] = args;
  if (!command || !COMMANDS.includes(command) || !rest.length) {
    console.error(USAGE);
    process.exitCode = 1;
    return;
  }

  const session = getSessionConfig();
  const inputs = readInputs(rest);
  const inputLabel = rest.join(" ");
  const result = [];

  try {
    const seen = new Set();
    if (command === "search") {
      for (const keyword of inputs) {
        for (const item of await searchKeyword(keyword, session)) {
          const key = item.url;
          if (seen.has(key)) continue;
          seen.add(key);
          result.push({ ...item, query: keyword });
        }
      }
    } else if (command === "detail") {
      for (const raw of inputs) {
        const url = resolveAnimeUrl(raw, session);
        if (seen.has(url)) continue;
        seen.add(url);
        const html = await fetchText(url, session);
        result.push(parseAnimePage(html, url, session));
      }
    } else {
      for (const raw of inputs) {
        const url = resolveEpisodeUrl(raw, session);
        if (seen.has(url)) continue;
        seen.add(url);
        result.push(await getStream(url, session));
      }
    }

    console.log(JSON.stringify({ status: true, code: 200, input: inputLabel, result }, null, 2));
  } catch (err) {
    if (err.cause?.code) console.error(`Network error cause: ${err.cause.code}`);
    console.error(err.message);
    if (err.body) console.error(String(err.body).slice(0, 4000));
    console.log(
      JSON.stringify(
        { status: false, code: err.status || 0, input: inputLabel, result: null },
        null,
        2
      )
    );
    process.exitCode = 1;
  }
}

main();
