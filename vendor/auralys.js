/*
usage:
  node auralys.mjs search "golden brown"
  node auralys.mjs detail "golden brown"
  node auralys.mjs detail BTnM71u_v2I
  node auralys.mjs detail "https://music.youtube.com/watch?v=BTnM71u_v2I"
  node auralys.mjs lyric "golden brown"
  node auralys.mjs detail "golden brown" "hypnotic data"   (banyak target = banyak argumen)
  node auralys.mjs lyric daftar.txt                         (file = satu target per baris)
  mode kosong = search
  detail selalu berisi audio { itag, mimeType, bitrate, codecs, durationMs, contentLength, url, expireEpoch };
  audio.url langsung bisa diunduh (berlaku +-6 jam, terikat IP): curl -L -A "okhttp/5.5.0" -o lagu.webm "$URL"
  output: satu JSON { status, code, input, result } di stdout, error ke stderr; exit 1 kalau gagal total
*/
import dns from "node:dns";
import fs from "node:fs";

dns.setDefaultResultOrder("ipv4first");

const YTM_BASE = "https://music.youtube.com";
const WEB_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36";
// ASUMSI: UA player VISIONOS disalin dari capture request youtubei/v1/player x-youtube-client-name 101 (Safari macOS).
const VISIONOS_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";
const NATIVE_USER_AGENT = "Auralys (Android)";
const KTOR_USER_AGENT = "ktor-client";
const BOIDU_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";

async function fetchRetry(url, opts = {}, retries = 3) {
  let lastErr;
  for (let i = 0; i < retries; i++) {
    try {
      return await fetch(url, { ...opts, signal: opts.signal ?? AbortSignal.timeout(15000) });
    } catch (err) {
      lastErr = err;
      if (i < retries - 1) await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  }
  throw lastErr;
}

function collectCookies(headers) {
  if (typeof headers.getSetCookie === "function") {
    return headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .filter(Boolean)
      .join("; ");
  }
  const raw = headers.get("set-cookie");
  return raw
    ? raw
        .split(/,(?=\s*[^;=,\s]+=)/)
        .map((c) => c.split(";")[0].trim())
        .join("; ")
    : "";
}

function extractYtcfg(html) {
  const merged = {};
  const marker = "ytcfg.set(";
  let idx = 0;
  let found = false;

  while ((idx = html.indexOf(marker, idx)) !== -1) {
    let start = idx + marker.length;
    while (start < html.length && /\s/.test(html[start])) start++;
    if (html[start] !== "{") {
      idx = start;
      continue;
    }
    let depth = 0;
    let inStr = false;
    let escaped = false;
    let end = -1;
    for (let i = start; i < html.length; i++) {
      const ch = html[i];
      if (escaped) escaped = false;
      else if (ch === "\\") {
        if (inStr) escaped = true;
      } else if (ch === '"') inStr = !inStr;
      else if (!inStr) {
        if (ch === "{") depth++;
        else if (ch === "}") {
          depth--;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
    }
    if (end !== -1) {
      try {
        Object.assign(merged, JSON.parse(html.slice(start, end)));
        found = true;
      } catch {}
      idx = end;
    } else {
      idx = start + 1;
    }
  }

  if (!found || !merged.INNERTUBE_CONTEXT?.client) {
    throw Object.assign(new Error("Gagal mengekstrak konfigurasi ytcfg dari HTML YouTube Music"), { code: 500 });
  }
  return merged;
}

async function getSessionConfig() {
  const res = await fetchRetry(`${YTM_BASE}/`, {
    headers: {
      accept:
        "text/html,application/xhtml+xml,application/xml;q=0.9,image/jxl,image/avif,image/webp,image/apng,*/*;q=0.8",
      "accept-language": "en-US,en;q=0.9",
      "user-agent": WEB_USER_AGENT
    }
  });
  if (!res.ok) {
    throw Object.assign(new Error(`GET ${YTM_BASE}/ HTTP ${res.status}`), { code: res.status });
  }
  const cookie = collectCookies(res.headers);
  const html = await res.text();
  const ytcfg = extractYtcfg(html);
  return { ytcfg, cookie };
}

function runsText(obj) {
  if (!obj) return null;
  if (typeof obj.simpleText === "string") return obj.simpleText;
  if (Array.isArray(obj.runs)) return obj.runs.map((r) => r.text || "").join("") || null;
  return null;
}

function parseDurationText(text) {
  if (!text) return null;
  const parts = String(text)
    .trim()
    .split(":")
    .map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

function pickBestThumb(thumbnails) {
  if (!Array.isArray(thumbnails) || thumbnails.length === 0) return null;
  return thumbnails[thumbnails.length - 1]?.url || thumbnails[0]?.url || null;
}

function buildItemUrl(videoId, browseId, pageType) {
  if (videoId) return `${YTM_BASE}/watch?v=${videoId}`;
  if (!browseId) return null;
  if (pageType === "MUSIC_PAGE_TYPE_PLAYLIST" || browseId.startsWith("VL")) {
    const listId = browseId.startsWith("VL") ? browseId.slice(2) : browseId;
    return `${YTM_BASE}/playlist?list=${listId}`;
  }
  if (pageType === "MUSIC_PAGE_TYPE_ARTIST" || pageType === "MUSIC_PAGE_TYPE_USER_CHANNEL") {
    return `${YTM_BASE}/channel/${browseId}`;
  }
  return `${YTM_BASE}/browse/${browseId}`;
}

function buildWebClient(ytcfg) {
  const baseClient = ytcfg.INNERTUBE_CONTEXT.client;
  // ASUMSI: field perangkat/viewport yang tidak tersedia di ytcfg publik disalin dari capture youtubei/v1/search
  // (clientName WEB_REMIX, gl US, hl en, request.internalExperimentFlags [], useSsl true, user.lockedSafetyMode false).
  return {
    clientName: baseClient.clientName || "WEB_REMIX",
    clientVersion: ytcfg.INNERTUBE_CONTEXT_CLIENT_VERSION || baseClient.clientVersion || "1.20260707.12.00",
    gl: baseClient.gl || "US",
    hl: baseClient.hl || "en",
    visitorData: ytcfg.VISITOR_DATA || baseClient.visitorData || ""
  };
}

function innertubeHeaders(session, client, extra = {}) {
  const { ytcfg, cookie } = session;
  return {
    "content-type": "application/json",
    accept: "*/*",
    "accept-language": "en-US,en;q=0.9",
    origin: YTM_BASE,
    referer: `${YTM_BASE}/`,
    "user-agent": WEB_USER_AGENT,
    "x-goog-api-format-version": "1",
    "x-youtube-client-name": String(ytcfg.INNERTUBE_CONTEXT_CLIENT_NAME ?? 67),
    "x-youtube-client-version": String(client.clientVersion),
    "x-youtube-bootstrap-logged-in": String(Boolean(ytcfg.LOGGED_IN)),
    "x-goog-visitor-id": client.visitorData,
    ...(cookie ? { cookie } : {}),
    ...extra
  };
}

async function postInnertube(endpoint, headers, body) {
  const res = await fetchRetry(`${YTM_BASE}${endpoint}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    throw Object.assign(new Error(`POST ${endpoint} HTTP ${res.status}: ${errBody.slice(0, 300)}`), {
      code: res.status
    });
  }
  return res.json();
}

function parseResponsiveItem(item, query) {
  const cols = (item.flexColumns || [])
    .map((fc) => runsText(fc.musicResponsiveListItemFlexColumnRenderer?.text))
    .filter(Boolean);
  const nav =
    item.navigationEndpoint ||
    item.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint;
  const videoId = nav?.watchEndpoint?.videoId || item.playlistItemData?.videoId || null;
  const browseId = nav?.browseEndpoint?.browseId || null;
  const pageType =
    nav?.browseEndpoint?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType || null;
  const subParts = cols[1] ? cols[1].split(" • ").map((s) => s.trim()) : [];
  // ASUMSI: kolom subtitle hasil YouTube Music berbentuk "Song • Artis • 4.8M plays", "Single • Artis • 1981",
  // "Video • Channel • 2.1M views", atau "Artist • 514M monthly audience"; runner kedua adalah nama artis/channel
  // kecuali angka tahun (dianggap year) atau angka bulanan (tidak dianggap artis).
  const second = subParts[1] || null;
  const isYear = /^\d{4}$/.test(second || "");
  const isStat = /\b(plays?|views?|monthly audience|songs?)$/i.test(second || "");
  const yearPart = subParts.slice(1).find((p) => /^\d{4}$/.test(p)) || null;
  return {
    topResult: false,
    type: subParts[0] ? subParts[0].toLowerCase() : null,
    title: cols[0] || null,
    artist: second && !isYear && !isStat ? second : null,
    year: yearPart ? Number(yearPart) : null,
    videoId,
    browseId,
    url: buildItemUrl(videoId, browseId, pageType),
    thumbnail: pickBestThumb(item.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails)
  };
}

function parseCardShelf(card, query) {
  const titleRun = card.title?.runs?.[0];
  const nav = titleRun?.navigationEndpoint || card.onTap;
  const videoId = nav?.watchEndpoint?.videoId || null;
  const browseId = nav?.browseEndpoint?.browseId || null;
  const pageType =
    nav?.browseEndpoint?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType || null;
  const subtitle = runsText(card.subtitle) || "";
  const parts = subtitle.split(" • ").map((s) => s.trim());
  const durationText = parts.find((p) => /^\d+:\d{2}$/.test(p)) || null;
  return {
    topResult: true,
    type: parts[0] ? parts[0].toLowerCase() : null,
    title: runsText(card.title),
    artist: parts[1] && parts[1] !== durationText ? parts[1] : null,
    year: /^\d{4}$/.test(parts[1] || "") ? Number(parts[1]) : null,
    durationSeconds: durationText ? parseDurationText(durationText) : null,
    videoId,
    browseId,
    url: buildItemUrl(videoId, browseId, pageType),
    thumbnail: pickBestThumb(card.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails)
  };
}

function parseYtMusicSearch(data, query) {
  const tabs = data?.contents?.tabbedSearchResultsRenderer?.tabs || [];
  const sections = tabs[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];
  const results = [];
  for (const sec of sections) {
    if (sec.musicCardShelfRenderer) results.push(parseCardShelf(sec.musicCardShelfRenderer, query));
    else if (sec.itemSectionRenderer) {
      for (const entry of sec.itemSectionRenderer.contents || []) {
        if (entry.musicResponsiveListItemRenderer) results.push(parseResponsiveItem(entry.musicResponsiveListItemRenderer, query));
      }
    } else if (sec.musicShelfRenderer) {
      for (const entry of sec.musicShelfRenderer.contents || []) {
        if (entry.musicResponsiveListItemRenderer) results.push(parseResponsiveItem(entry.musicResponsiveListItemRenderer, query));
      }
    }
  }
  return results.filter((r) => r.videoId || r.browseId);
}

async function searchYtMusic(session, query) {
  const client = buildWebClient(session.ytcfg);
  const payload = {
    context: {
      client,
      request: { internalExperimentFlags: [], useSsl: true },
      user: { lockedSafetyMode: false }
    },
    query
  };
  const data = await postInnertube(
    "/youtubei/v1/search?prettyPrint=false",
    innertubeHeaders(session, client),
    payload
  );
  return parseYtMusicSearch(data, query);
}

function extractVideoId(input) {
  const raw = String(input).trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(raw)) return raw;
  try {
    const u = new URL(raw);
    if (u.hostname === "youtu.be") {
      const id = u.pathname.replace(/^\/+/, "").split("/")[0];
      if (/^[A-Za-z0-9_-]{11}$/.test(id)) return id;
    }
    const v = u.searchParams.get("v");
    if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
    const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{11})/);
    if (m) return m[1];
  } catch {
    // ASUMSI: bukan URL valid -> bukan videoId
  }
  return null;
}

async function resolveDetailTarget(session, input) {
  const videoId = extractVideoId(input);
  if (videoId) return { videoId, title: null, artist: null };
  const results = await searchYtMusic(session, input);
  const first = results.find((r) => r.videoId);
  if (!first) throw Object.assign(new Error(`Tidak ada hasil YouTube Music untuk: ${input}`), { code: 404 });
  const parts = (first.artist || "").split(/[&,]/).map((s) => s.trim()).filter(Boolean);
  return { videoId: first.videoId, title: first.title, artist: parts[0] || first.artist || null };
}

// ASUMSI: fetchVisionosPlayer meniru request player app (youtubei/v1/player, client VISIONOS 0.1, visitorData fresh
// dari ytcfg HTML music.youtube.com). Jaringan tertentu sesekali membalas 400 FAILED_PRECONDITION / UNPLAYABLE
// "Sign in to confirm you're not a bot"; retry singkat + ambil visitorData baru.
async function fetchVisionosPlayer(session, videoId, attempts = 4) {
  let current = session;
  let lastStatus = null;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const client = buildWebClient(current.ytcfg);
    const headers = {
      "content-type": "application/json",
      accept: "application/json",
      "accept-language": "en-US,en;q=0.9",
      origin: YTM_BASE,
      "x-origin": YTM_BASE,
      referer: `${YTM_BASE}/`,
      "user-agent": VISIONOS_USER_AGENT,
      "x-goog-api-format-version": "1",
      "x-youtube-client-name": "101",
      "x-youtube-client-version": "0.1",
      "x-goog-visitor-id": client.visitorData,
      "cache-control": "no-cache",
      ...(current.cookie ? { cookie: current.cookie } : {})
    };
    const body = {
      context: {
        client: {
          clientName: "VISIONOS",
          clientVersion: "0.1",
          osName: "VISION_OS",
          osVersion: "1.3",
          deviceMake: "Apple",
          deviceModel: "RealityDevice14,1",
          platform: "MOBILE",
          gl: "US",
          hl: "en",
          visitorData: client.visitorData
        },
        request: { internalExperimentFlags: [], useSsl: true },
        user: { lockedSafetyMode: false }
      },
      videoId,
      contentCheckOk: true,
      racyCheckOk: true
    };
    try {
      const res = await fetchRetry(`${YTM_BASE}/youtubei/v1/player?prettyPrint=false`, {
        method: "POST",
        headers,
        body: JSON.stringify(body)
      });
      if (res.ok) {
        const data = await res.json();
        lastStatus = data?.playabilityStatus?.status || null;
        if (data?.streamingData?.adaptiveFormats?.length) return data;
      } else {
        await res.text().catch(() => "");
        lastStatus = res.status;
      }
    } catch (err) {
      lastStatus = err?.cause?.code || err?.message || "network";
    }
    if (attempt < attempts - 1) {
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      current = await getSessionConfig();
    }
  }
  return { playabilityStatus: { status: lastStatus || "UNKNOWN" } };
}

async function fetchYtMusicDetail(session, input, withAudio = false) {
  const { videoId, title: searchTitle, artist: searchArtist } = await resolveDetailTarget(session, input);
  const client = buildWebClient(session.ytcfg);
  const headers = innertubeHeaders(session, client);

  // ASUMSI: request youtubei/v1/player di capture (362/381/386/388/396/398) memakai client VISIONOS 0.1
  // (x-youtube-client-name 101, x-youtube-client-version 0.1, UA Safari macOS) dengan body {context, videoId,
  // contentCheckOk:true, racyCheckOk:true}. Respons OK berisi streamingData.adaptiveFormats audio dengan url polos
  // (tanpa signatureCipher), sedangkan WEB_REMIX saat ini hanya memberi signatureCipher yang butuh decipher.
  const playerData = await fetchVisionosPlayer(session, videoId);

  // ASUMSI: request youtubei/v1/next di capture ber-params "wAEB" dan client WEB_REMIX, isAudioOnly true.
  const nextBody = {
    enablePersistentPlaylistPanel: true,
    tunerSettingValue: "AUTOMIX_SETTING_NORMAL",
    videoId,
    params: "wAEB",
    isAudioOnly: true,
    context: {
      client: {
        ...client,
        ...(session.ytcfg.SERIALIZED_CLIENT_CONFIG_DATA ? { configInfo: { coldConfigData: session.ytcfg.SERIALIZED_CLIENT_CONFIG_DATA } } : {}),
        musicAppInfo: {
          pwaInstallabilityStatus: "PWA_INSTALLABILITY_STATUS_CAN_BE_INSTALLED",
          webDisplayMode: "WEB_DISPLAY_MODE_BROWSER",
          storeDigitalGoodsApiSupportStatus: {
            playStoreDigitalGoodsApiSupportStatus: "DIGITAL_GOODS_API_SUPPORT_STATUS_UNSUPPORTED"
          }
        }
      },
      user: { lockedSafetyMode: false },
      request: { internalExperimentFlags: [], useSsl: true }
    }
  };

  const nextData = await postInnertube("/youtubei/v1/next?prettyPrint=false", headers, nextBody);

  const vd = playerData?.videoDetails || {};
  const tabs =
    nextData?.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer?.watchNextTabbedResultsRenderer
      ?.tabs || [];
  const queueItems =
    tabs[0]?.tabRenderer?.content?.musicQueueRenderer?.content?.playlistPanelRenderer?.contents || [];
  const panel =
    queueItems.find((x) => x.playlistPanelVideoRenderer)?.playlistPanelVideoRenderer || {};
  const bylineParts = (runsText(panel.longBylineText) || "").split(" • ").map((s) => s.trim()).filter(Boolean);
  const artistRun = panel.longBylineText?.runs?.[0];
  const artistBrowseId =
    artistRun?.navigationEndpoint?.browseEndpoint?.browseId || vd.channelId || null;
  const thumbs = panel.thumbnail?.thumbnails || vd.thumbnail?.thumbnails || [];

  return {
    videoId: vd.videoId || panel.videoId || videoId,
    url: `${YTM_BASE}/watch?v=${vd.videoId || videoId}`,
    title: vd.title || runsText(panel.title) || searchTitle,
    artist: vd.author || runsText(panel.shortBylineText) || bylineParts[0] || searchArtist,
    channelId: artistBrowseId,
    artistUrl: artistBrowseId ? `${YTM_BASE}/channel/${artistBrowseId}` : null,
    durationSeconds: vd.lengthSeconds ? Number(vd.lengthSeconds) : parseDurationText(runsText(panel.lengthText)),
    durationText: runsText(panel.lengthText) || null,
    views: vd.viewCount ? Number(vd.viewCount) : null,
    thumbnail: pickBestThumb(thumbs) || null,
    audio: extractAudioInfo(playerData)
  };
}

function extractAudioInfo(playerData) {
  const formats = playerData?.streamingData?.adaptiveFormats || [];
  const audio = formats.filter((f) => (f.mimeType || "").startsWith("audio/"));
  const best = audio.sort((a, b) => Number(b.bitrate || 0) - Number(a.bitrate || 0))[0];
  if (!best) return null;
  const info = {
    itag: best.itag ?? null,
    mimeType: best.mimeType || null,
    bitrate: best.bitrate != null ? Number(best.bitrate) : null,
    codecs: best.mimeType?.match(/codecs="([^"]+)"/)?.[1] || null,
    durationMs: best.approxDurationMs != null ? Number(best.approxDurationMs) : null,
    contentLength: best.contentLength != null ? Number(best.contentLength) : null
  };
  // ASUMSI: url audio adalah googlevideo URL polos dari streamingData.adaptiveFormats VISIONOS (tanpa signatureCipher);
  // URL berlaku sementara (expire) sesuai parameter yang dibawa respons youtubei/v1/player.
  info.url = best.url || null;
  info.expireEpoch = null;
  try {
    info.expireEpoch = best.url ? Number(new URL(best.url).searchParams.get("expire")) || null : null;
  } catch {}
  return info;
}



async function getJson(url, headers) {
  const res = await fetchRetry(url, { headers });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw Object.assign(new Error(`GET ${url} HTTP ${res.status}: ${body.slice(0, 200)}`), { code: res.status });
  }
  return res.json();
}

async function getText(url, headers) {
  const res = await fetchRetry(url, { headers });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw Object.assign(new Error(`GET ${url} HTTP ${res.status}: ${body.slice(0, 200)}`), { code: res.status });
  }
  return res.text();
}

async function resolveLyricTarget(session, input) {
  const videoId = extractVideoId(input);
  if (videoId) {
    const detail = await fetchYtMusicDetail(session, videoId);
    return {
      title: detail.title || "",
      artist: detail.artist || "",
      durationSeconds: detail.durationSeconds,
      videoId
    };
  }
  const results = await searchYtMusic(session, input);
  const first = results.find((r) => r.videoId);
  if (!first) throw Object.assign(new Error(`Tidak ada hasil YouTube Music untuk: ${input}`), { code: 404 });
  const artistParts = (first.artist || "").split(/[&,]/).map((s) => s.trim()).filter(Boolean);
  return {
    title: first.title || "",
    artist: artistParts[0] || first.artist || "",
    durationSeconds: first.durationSeconds,
    videoId: first.videoId
  };
}

function parsePlainTtml(xml) {
  const out = [];
  const pRe = /<p\b([^>]*)>([\s\S]*?)<\/p>/g;
  let m;
  while ((m = pRe.exec(xml))) {
    const begin = /begin="([^"]+)"/.exec(m[1])?.[1] || null;
    const text = m[2]
      .replace(/<span\b[^>]*>/g, "")
      .replace(/<\/span>/g, "")
      .replace(/<br\s*\/?>/g, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/\s+/g, " ")
      .trim();
    if (text) out.push({ at: begin, text });
  }
  return out;
}

function parseLrcRedTtml(xml) {
  // ASUMSI: TTML lrc.red menaruh baris lirik di <p begin="..">..</p> (terverifikasi dari capture lrc.red/s/*.ttml)
  return parsePlainTtml(xml);
}

async function tryLrclib(title, artist, durationSeconds) {
  // ASUMSI: nama artis hasil detail YouTube sering berakhiran " - Topic" (artis auto-generated);
  // akhiran itu dibuang untuk pencarian lirik supaya cocok dengan database lirik.
  const cleanArtist = String(artist || "").replace(/\s*-\s*Topic$/i, "").trim();
  // ASUMSI: filter artis hanya diterapkan bila query lrclib memang mengembalikan field artistName;
  // pencocokan judul/artis dihitung case-insensitive dan dinormalisasi ke alfanumerik + spasi.
  const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const nt = norm(title);
  const na = norm(cleanArtist);
  const params = new URLSearchParams();
  params.set("track_name", title);
  if (cleanArtist) params.set("artist_name", cleanArtist);
  const url = `https://lrclib.net/api/search?${params.toString()}`;
  const data = await getJson(url, {
    accept: "application/json",
    "user-agent": KTOR_USER_AGENT
  });
  if (!Array.isArray(data) || data.length === 0) return null;
  let best = null;
  let bestScore = -1;
  for (const item of data) {
    const it = norm(item.trackName);
    const ia = norm(item.artistName);
    let score = 0;
    if (it === nt) score += 3;
    else if (it.startsWith(nt) || nt.startsWith(it) || it.includes(nt) || nt.includes(it)) score += 1;
    if (na && ia === na) score += 2;
    else if (na && (ia.startsWith(na) || ia.includes(na))) score += 1;
    if (durationSeconds && typeof item.duration === "number") {
      score -= Math.min(3, Math.abs(item.duration - durationSeconds) / 10);
    }
    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }
  if (!best || bestScore < 1) return null;
  const lyrics = best.plainLyrics || best.syncedLyrics || "";
  if (!String(lyrics).trim()) return null;
  return {
    provider: "lrclib.net",
    id: best.id ?? null,
    title: best.trackName || title,
    artist: best.artistName || artist,
    album: best.albumName || null,
    durationSeconds: best.duration != null ? Number(best.duration) : null,
    synced: Boolean(best.syncedLyrics),
    plainLyrics: best.plainLyrics || null,
    syncedLyrics: best.syncedLyrics || null,
    lines: best.syncedLyrics
      ? String(best.syncedLyrics)
          .split(/\r?\n/)
          .map((l) => l.replace(/^\[\d{2}:\d{2}(?:[.:]\d{1,3})?\]\s*/g, "").trim())
          .filter(Boolean)
      : String(lyrics).split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  };
}

async function tryLrcRed(title, artist, durationSeconds) {
  const cleanArtist = String(artist || "").replace(/\s*-\s*Topic$/i, "").trim();
  const params = new URLSearchParams();
  params.set("track", title);
  params.set("artist", cleanArtist);
  if (durationSeconds) params.set("duration", String(Math.round(durationSeconds)));
  const url = `https://lrc.red/api/v1?${params.toString()}`;
  const data = await getJson(url, {
    accept: "application/json",
    "user-agent": NATIVE_USER_AGENT
  });
  const results = data?.results || [];
  if (!results.length) return null;
  const nrm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const nt2 = nrm(title);
  const na2 = nrm(cleanArtist);
  let pick = null;
  let bestScore = -1;
  for (const r of results) {
    const rt = nrm(r.track_name);
    const ra = nrm(r.artist_name);
    let score = 0;
    if (rt === nt2) score += 3;
    else if (rt.startsWith(nt2) || rt.includes(nt2) || nt2.includes(rt)) score += 1;
    if (na2 && ra === na2) score += 2;
    else if (na2 && (ra.includes(na2) || na2.includes(ra))) score += 1;
    if (durationSeconds && r.duration) score -= Math.min(3, Math.abs(Number(r.duration) - durationSeconds) / 10);
    if (score > bestScore) {
      bestScore = score;
      pick = r;
    }
  }
  if (!pick || bestScore < 1) return null;
  const ttmlUrl = pick.lyricsUrl || (pick.isrc ? `https://lrc.red/s/${pick.isrc}.ttml` : null);
  if (!ttmlUrl) return null;
  const xml = await getText(ttmlUrl, {
    accept: "application/xml, text/xml, */*",
    "user-agent": NATIVE_USER_AGENT
  });
  if (!xml || !xml.includes("<tt")) return null;
  const lines = parseLrcRedTtml(xml).map((l) => l.text);
  if (!lines.length) return null;
  return {
    provider: "lrc.red",
    id: pick.id ?? null,
    title: pick.track_name || title,
    artist: pick.artist_name || artist,
    album: pick.album_name || null,
    durationSeconds: pick.duration != null ? Number(pick.duration) : null,
    synced: true,
    timingType: pick.timing_type || null,
    lines
  };
}

async function fetchLyric(session, input) {
  const target = await resolveLyricTarget(session, input);
  const attempts = [];
  for (const [name, fn] of [
    ["lrclib.net", () => tryLrclib(target.title, target.artist, target.durationSeconds)],
    ["lrc.red", () => tryLrcRed(target.title, target.artist, target.durationSeconds)]
  ]) {
    try {
      const hit = await fn();
      if (hit) {
        return {
          videoId: target.videoId,
          title: hit.title || target.title,
          artist: hit.artist || target.artist,
          ...hit
        };
      }
      attempts.push(`${name}: kosong`);
    } catch (err) {
      attempts.push(`${name}: ${err?.message || err}`);
    }
  }
  throw Object.assign(new Error(`Lirik tidak ditemukan (${attempts.join("; ")})`), { code: 404 });
}

async function searchYtWithKugou(session, query) {
  const [yt, kugou] = await Promise.all([
    searchYtMusic(session, query),
    searchKugou(query, 5).catch(() => [])
  ]);
  return [...yt, ...kugou];
}

async function searchKugou(query, retries = 4) {
  const keyword = new URLSearchParams({ keyword: query }).toString();
  const url = `https://mobileservice.kugou.com/api/v3/search/song?version=9108&plat=0&pagesize=8&showtype=0&${keyword}`;
  // ASUMSI: keyword Kugou di capture berbentuk "Title - Artist"; untuk query bebas dipakai query apa adanya.
  const res = await fetchRetry(
    url,
    {
      headers: {
        accept: "application/json,text/html,text/plain",
        "user-agent": KTOR_USER_AGENT
      }
    },
    retries
  );
  if (!res.ok) return [];
  const data = await res.json();
  const info = data?.data?.info || [];
  return info.map((it) => ({
    source: "kugou",
    title: it.songname || null,
    artist: it.singername || null,
    album: it.album_name || null,
    durationSeconds: it.duration != null ? Number(it.duration) : null,
    hash: it.hash || null,
    audioId: it.audio_id ?? null,
    albumId: it.album_id ?? null
  }));
}

function clean(obj) {
  return JSON.parse(
    JSON.stringify(obj, (k, v) => {
      if (v && typeof v === "object" && !Array.isArray(v)) {
        for (const key of Object.keys(v)) if (v[key] === null) delete v[key];
      }
      return v;
    })
  );
}

function printOutput(payload) {
  console.log(JSON.stringify(clean(payload), null, 2));
}

function resolveInputs(args) {
  const cleaned = args.map((s) => s.trim()).filter(Boolean);
  if (cleaned.length === 1 && fs.existsSync(cleaned[0]) && fs.statSync(cleaned[0]).isFile()) {
    const lines = fs
      .readFileSync(cleaned[0], "utf8")
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    return { inputLabel: cleaned[0], targets: lines };
  }
  return { inputLabel: cleaned.join(" "), targets: cleaned };
}

async function main() {
  const args = process.argv.slice(2);
  const mode = (args[0] || "").toLowerCase();
  const validMode = ["search", "detail", "lyric"].includes(mode);
  const useMode = validMode ? mode : "search";
  const rest = validMode ? args.slice(1) : args;
  // ASUMSI: field audio (termasuk audio.url googlevideo sementara) selalu disertakan di mode detail; flag --audio
  // tetap diterima supaya pemanggilan lama tidak error.
  const withAudio = rest.includes("--audio");
  const { inputLabel, targets } = resolveInputs(rest.filter((s) => s !== "--audio"));
  if (!inputLabel || targets.length === 0) {
    printOutput({ status: false, code: 400, input: inputLabel, result: null });
    process.exit(1);
  }

  try {
    const session = await getSessionConfig();
    const result = [];
    for (const target of targets) {
      try {
        if (useMode === "search") result.push(...(await searchYtWithKugou(session, target)));
        else if (useMode === "detail") result.push(await fetchYtMusicDetail(session, target, withAudio));
        else result.push(await fetchLyric(session, target));
      } catch (err) {
        const code = typeof err?.code === "number" ? err.code : 500;
        const cause = err?.cause?.code ? ` (${err.cause.code})` : "";
        const msg = err?.message || String(err);
        console.error(`${target}: ${msg}${cause}`);
        result.push({ input: target, status: false, code, error: msg });
      }
    }
    printOutput({ status: true, code: 200, input: inputLabel, result });
  } catch (err) {
    const code = typeof err?.code === "number" ? err.code : 500;
    const cause = err?.cause?.code ? ` (${err.cause.code})` : "";
    console.error(`${err?.message || String(err)}${cause}`);
    printOutput({ status: false, code, input: inputLabel, result: null });
    process.exit(1);
  }
}

main();
