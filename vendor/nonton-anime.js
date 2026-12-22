/**
ᘎ 𝗡𝗮𝗺𝗲 : nontonanime scraper
ᘎ 𝗖𝗿𝗲𝗮𝘁𝗼𝗿 : Rin imup
ᘎ 𝗕𝗮𝘀𝗲 : https://nontonanime(.)id
ᘎ 𝗦𝘂𝗺𝗯𝗲𝗿 : https://whatsapp.com/channel/0029Vb8SClgHQbRwhvyMDo0m
✎ 𝗡𝗼𝘁𝗲 : Eror? fix sendiri ya
‎**/

const axios = require('axios');
const cheerio = require('cheerio');

const creator = 'Rin imup';
const source = 'https://whatsapp.com/channel/0029Vb8SClgHQbRwhvyMDo0m';
const BASE_URL = 'https://nontonanime.id';

const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const okRes = (data) => ({ ok: true, status: 200, creator, source, data });
const errRes = (message) => ({ ok: false, status: 500, creator, source, data: { message: String(message || 'gagal') } });

function absUrl(href) {
  if (!href) return null;
  const s = String(href).trim();
  if (!s || s === '/storage/posters' || s === '/default-og-image.jpg') return null;
  try {
    return new URL(s, BASE_URL).href;
  } catch {
    return null;
  }
}

function slugFromUrl(u) {
  if (!u) return null;
  try {
    const pathname = new URL(u, BASE_URL).pathname.replace(/\/+$/, '');
    const parts = pathname.split('/').filter(Boolean);
    return parts.length ? parts[parts.length - 1] : null;
  } catch {
    return null;
  }
}

function isChallengeOrErrorHtml(html, status) {
  if (!html || typeof html !== 'string') return true;
  if (status >= 400) return true;
  const lower = html.toLowerCase();
  if (lower.includes('just a moment') || lower.includes('cf-chl') || lower.includes('checking your browser')) {
    return true;
  }
  return false;
}

async function fetchPage(url, accept = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8') {
  const targetUrl = absUrl(url) || (String(url).startsWith('http') ? url : `${BASE_URL}${String(url).startsWith('/') ? '' : '/'}${url}`);
  if (!targetUrl) throw new Error('URL tidak valid');

  let lastErr = null;
  const cookies = new Map();

  for (let attempt = 0; attempt < 3; attempt++) {
    const ua = USER_AGENTS[attempt % USER_AGENTS.length];
    const cookieHeader = Array.from(cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');

    try {
      const headers = {
        'User-Agent': ua,
        'Accept': accept,
        'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
        'Referer': BASE_URL + '/',
        'Origin': BASE_URL,
        'Sec-Fetch-Dest': accept.includes('application/json') ? 'empty' : 'document',
        'Sec-Fetch-Mode': accept.includes('application/json') ? 'cors' : 'navigate',
        'Sec-Fetch-Site': 'same-origin'
      };
      if (cookieHeader) headers.Cookie = cookieHeader;

      const res = await axios.get(targetUrl, {
        headers,
        timeout: 20000,
        maxRedirects: 5,
        validateStatus: () => true
      });

      const setCookies = res.headers && res.headers['set-cookie'];
      if (Array.isArray(setCookies)) {
        for (const c of setCookies) {
          const pair = String(c).split(';')[0];
          const eq = pair.indexOf('=');
          if (eq > 0) {
            cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
          }
        }
      }

      if (res.status >= 400 || (typeof res.data === 'string' && isChallengeOrErrorHtml(res.data, res.status))) {
        lastErr = new Error(`HTTP ${res.status} pada ${targetUrl}`);
        if (attempt < 2) await sleep(800 * (attempt + 1));
        continue;
      }

      return { status: res.status, data: res.data, url: targetUrl };
    } catch (e) {
      lastErr = e;
      if (attempt < 2) await sleep(800 * (attempt + 1));
    }
  }

  throw lastErr || new Error(`Gagal mengambil ${targetUrl}`);
}

function extractImageFromContainer($, el) {
  const card = $(el).closest('article, .card, .anime-card, .grid > div, li, [class*="card"], [class*="item"], [x-data]').length
    ? $(el).closest('article, .card, .anime-card, .grid > div, li, [class*="card"], [class*="item"], [x-data]')
    : $(el).parent();

  const imgEl = card.find('img').first().length ? card.find('img').first() : $(el).find('img').first();
  const attrSrc =
    imgEl.attr('data-src') ||
    imgEl.attr('data-lazy-src') ||
    imgEl.attr('data-original') ||
    imgEl.attr('src') ||
    card.attr('data-poster') ||
    card.attr('data-thumbnail') ||
    card.attr('data-image');

  const resolved = absUrl(attrSrc);
  if (resolved) return resolved;

  const styleAttr = card.attr('style') || imgEl.attr('style') || '';
  const bgMatch = styleAttr.match(/url\(['"]?([^'")]+)['"]?\)/i);
  if (bgMatch && bgMatch[1]) {
    const bgUrl = absUrl(bgMatch[1]);
    if (bgUrl) return bgUrl;
  }

  return null;
}

function parseAnimeCards($, liveMap) {
  const seen = new Set();
  const items = [];

  $('a[href]').each((_, el) => {
    const href = $(el).attr('href') || '';
    const fullUrl = absUrl(href);
    if (!fullUrl || !fullUrl.includes('/anime/')) return;
    if (seen.has(fullUrl)) return;

    const slug = slugFromUrl(fullUrl);
    const card = $(el).closest('article, .card, .anime-card, .grid > div, li, [class*="card"], [class*="item"]').length
      ? $(el).closest('article, .card, .anime-card, .grid > div, li, [class*="card"], [class*="item"]')
      : $(el).parent();

    const textTitle =
      $(el).attr('data-title') ||
      $(el).attr('title') ||
      card.find('h2, h3, h4, [class*="title"]').first().text().trim() ||
      $(el).text().trim();

    const title = String(textTitle || '').replace(/\s+/g, ' ').trim();
    if (!title || title.length < 2) return;

    let poster = extractImageFromContainer($, el);
    if (!poster && liveMap && slug && liveMap.has(slug)) {
      poster = liveMap.get(slug);
    }

    seen.add(fullUrl);
    items.push({
      title,
      slug,
      url: fullUrl,
      poster: poster || null
    });
  });

  return items;
}

async function getLiveSearchMap(query) {
  const map = new Map();
  if (!query) return map;
  try {
    const apiRes = await fetchPage(
      `${BASE_URL}/live-search?q=${encodeURIComponent(query)}`,
      'application/json, text/plain, */*'
    );
    const parsed = typeof apiRes.data === 'object' ? apiRes.data : JSON.parse(apiRes.data);
    if (parsed && Array.isArray(parsed.data)) {
      for (const item of parsed.data) {
        if (item && item.slug && item.poster) {
          map.set(String(item.slug), String(item.poster));
        }
      }
    }
  } catch {
    // abaikan jika gagal
  }
  return map;
}

async function resolvePosterFromDetail(slug) {
  if (!slug) return null;
  try {
    const res = await fetchPage(`${BASE_URL}/anime/${slug}`);
    if (typeof res.data !== 'string') return null;
    const $ = cheerio.load(res.data);
    let found = null;
    $('img[src], img[data-src]').each((_, el) => {
      if (found) return;
      const u = absUrl($(el).attr('data-src') || $(el).attr('src'));
      if (u && (u.includes('anilist.co') || u.includes('myanimelist.net') || u.includes('/storage/'))) {
        found = u;
      }
    });
    return found || absUrl($('meta[property="og:image"]').attr('content'));
  } catch {
    return null;
  }
}

const actions = {
  home: {
    sampleInput: '',
    run: async () => {
      try {
        const res = await fetchPage(BASE_URL + '/');
        if (typeof res.data !== 'string') return errRes('Response home bukan HTML');
        const $ = cheerio.load(res.data);

        const title = $('title').text().trim() || null;

        const scheduleMon = await fetchPage(BASE_URL + '/schedule/data/mon', 'application/json')
          .then((r) => (typeof r.data === 'object' ? r.data : JSON.parse(r.data)))
          .catch(() => null);

        const posterBySlug = new Map();
        const coverBySlug = new Map();
        if (scheduleMon && scheduleMon.timeline && typeof scheduleMon.timeline === 'object') {
          for (const hour of Object.keys(scheduleMon.timeline)) {
            const arr = scheduleMon.timeline[hour] || [];
            for (const ep of arr) {
              if (ep && ep.anime_slug) {
                const s = String(ep.anime_slug);
                if (ep.anime_cover) posterBySlug.set(s, String(ep.anime_cover));
                if (ep.anime_banner) coverBySlug.set(s, String(ep.anime_banner));
                if (!posterBySlug.has(s) && ep.anime_banner) posterBySlug.set(s, String(ep.anime_banner));
              }
            }
          }
        }

        const liveOne = await getLiveSearchMap('one');
        for (const [k, v] of liveOne.entries()) {
          if (!posterBySlug.has(k)) posterBySlug.set(k, v);
          if (!coverBySlug.has(k)) coverBySlug.set(k, v);
        }

        const rawAnime = parseAnimeCards($, posterBySlug);
        const animeList = [];
        for (const item of rawAnime.slice(0, 30)) {
          let poster = item.poster;
          if (!poster && item.slug) {
            const words = item.slug.split('-').filter(Boolean);
            for (const q of [words.slice(0, 2).join(' '), words[0]]) {
              if (!q || q.length < 3) continue;
              const subMap = await getLiveSearchMap(q);
              if (subMap.has(item.slug)) {
                poster = subMap.get(item.slug);
                break;
              }
            }
          }
          if (!poster && item.slug) {
            poster = await resolvePosterFromDetail(item.slug);
          }
          if (item.slug && poster && !posterBySlug.has(item.slug)) {
            posterBySlug.set(item.slug, poster);
          }
          animeList.push({
            ...item,
            poster: poster || null
          });
        }

        const ogThumb = absUrl($('meta[property="og:image"]').attr('content'));
        const latestEpisodes = [];
        const seenEp = new Set();
        $('a[href]').each((_, el) => {
          const href = $(el).attr('href') || '';
          const fullUrl = absUrl(href);
          if (!fullUrl || !fullUrl.startsWith(BASE_URL)) return;
          const path = new URL(fullUrl).pathname;
          if (!path.includes('-episode-') || path.includes('/anime/')) return;
          if (seenEp.has(fullUrl)) return;

          const epSlug = slugFromUrl(fullUrl) || '';
          const baseSlug = epSlug.replace(/-episode-\d+.*$/i, '');
          const thumbnail =
            extractImageFromContainer($, el) ||
            (baseSlug && (coverBySlug.get(baseSlug) || posterBySlug.get(baseSlug))) ||
            ogThumb ||
            null;

          const epTitle = String($(el).attr('title') || $(el).text() || '')
            .replace(/\s+/g, ' ')
            .trim();

          seenEp.add(fullUrl);
          latestEpisodes.push({
            title: epTitle || epSlug,
            url: fullUrl,
            thumbnail
          });
        });

        for (let i = 0; i < latestEpisodes.length && i < 30; i++) {
          if (!latestEpisodes[i].thumbnail) {
            const epSlug = slugFromUrl(latestEpisodes[i].url) || '';
            const baseSlug = epSlug.replace(/-episode-\d+.*$/i, '');
            if (baseSlug) {
              const found = await resolvePosterFromDetail(baseSlug);
              if (found) latestEpisodes[i].thumbnail = found;
            }
          }
        }

        if (!animeList.length && !latestEpisodes.length && !scheduleMon) {
          return errRes('Data halaman home kosong');
        }

        return okRes({
          title,
          anime: animeList.slice(0, 30),
          latestEpisodes: latestEpisodes.slice(0, 30),
          scheduleMondayTimeline: scheduleMon && scheduleMon.timeline ? scheduleMon.timeline : {}
        });
      } catch (e) {
        return errRes(e.message || e);
      }
    }
  },

  search: {
    sampleInput: 'one',
    run: async (input) => {
      try {
        const q = String(input || '').trim();
        if (!q) return errRes('Query pencarian wajib diisi');

        const apiRes = await fetchPage(
          `${BASE_URL}/live-search?q=${encodeURIComponent(q)}`,
          'application/json, text/plain, */*'
        );

        let parsed = null;
        if (typeof apiRes.data === 'object' && apiRes.data !== null) {
          parsed = apiRes.data;
        } else if (typeof apiRes.data === 'string') {
          try {
            parsed = JSON.parse(apiRes.data);
          } catch {
            parsed = null;
          }
        }

        if (parsed && Array.isArray(parsed.data) && parsed.data.length > 0) {
          const results = parsed.data.map((item) => ({
            id: item.id,
            title: item.title,
            slug: item.slug,
            url: item.slug ? `${BASE_URL}/anime/${item.slug}` : null,
            poster: item.poster || null,
            type: item.type || null,
            release_year: item.release_year || null,
            episodes: item.episodes || null,
            duration: item.duration || null,
            rating: item.rating || null
          }));
          return okRes({ query: q, total: results.length, results });
        }

        const htmlRes = await fetchPage(`${BASE_URL}/search?q=${encodeURIComponent(q)}`);
        if (typeof htmlRes.data !== 'string') return errRes('Hasil pencarian kosong');
        const $ = cheerio.load(htmlRes.data);
        const cards = parseAnimeCards($);
        if (!cards.length) return errRes('Hasil pencarian tidak ditemukan');

        return okRes({ query: q, total: cards.length, results: cards });
      } catch (e) {
        return errRes(e.message || e);
      }
    }
  },

  detail: {
    sampleInput: 'one-piece',
    run: async (input) => {
      try {
        const raw = String(input || '').trim();
        if (!raw) return errRes('Slug atau URL anime wajib diisi');

        const targetUrl = raw.startsWith('http')
          ? raw
          : `${BASE_URL}/anime/${raw.replace(/^\/?anime\/?/, '').replace(/^\/+/, '')}`;

        const res = await fetchPage(targetUrl);
        if (typeof res.data !== 'string') return errRes('Response detail bukan HTML');
        const $ = cheerio.load(res.data);

        const title =
          $('h1').first().text().trim() ||
          $('meta[property="og:title"]').attr('content') ||
          $('title').text().trim() ||
          null;

        const synopsis =
          $('meta[name="description"]').attr('content') ||
          $('p').filter((_, el) => $(el).text().trim().length > 60).first().text().trim() ||
          null;

        const ogPoster = absUrl($('meta[property="og:image"]').attr('content'));
        const poster =
          absUrl(
            $('img[alt*="poster" i], .anime-poster img, main img').first().attr('data-src') ||
            $('img[alt*="poster" i], .anime-poster img, main img').first().attr('src')
          ) || ogPoster;

        const genres = [];
        const addGenre = (val) => {
          const clean = String(val || '').replace(/\s+/g, ' ').trim();
          if (clean && clean.length < 40 && !genres.includes(clean)) {
            genres.push(clean);
          }
        };

        $('a[href*="/search?genre="], a[href*="genre="], [data-genre], .genre, .genres a, .genre-tag').each((_, el) => {
          const href = $(el).attr('href') || '';
          const m = href.match(/[?&]genre=([^&]+)/i);
          if (m && m[1]) {
            addGenre(decodeURIComponent(m[1]).replace(/-/g, ' '));
          } else {
            addGenre($(el).attr('data-genre') || $(el).text());
          }
        });

        if (!genres.length) {
          const genreMatches = res.data.match(/\/search\?genre=([a-z0-9-]+)/gi) || [];
          for (const gm of genreMatches) {
            const m = gm.match(/genre=([a-z0-9-]+)/i);
            if (m && m[1]) addGenre(m[1].replace(/-/g, ' '));
          }
        }

        const episodes = [];
        const seenEp = new Set();
        $('a[href]').each((_, el) => {
          const href = $(el).attr('href') || '';
          const fullUrl = absUrl(href);
          if (!fullUrl || !fullUrl.startsWith(BASE_URL)) return;
          const p = new URL(fullUrl).pathname;
          if (!p.includes('episode') || p.startsWith('/anime/')) return;
          if (seenEp.has(fullUrl)) return;
          seenEp.add(fullUrl);
          const epLabel = String($(el).text() || '').replace(/\s+/g, ' ').trim() || slugFromUrl(fullUrl);
          episodes.push({
            title: epLabel,
            slug: slugFromUrl(fullUrl),
            url: fullUrl
          });
        });

        if (!title && !episodes.length) {
          return errRes('Detail anime tidak ditemukan');
        }

        return okRes({
          title,
          slug: slugFromUrl(res.url),
          url: res.url,
          poster,
          synopsis,
          genres,
          episodes
        });
      } catch (e) {
        return errRes(e.message || e);
      }
    }
  },

  stream: {
    sampleInput: 'https://nontonanime.id/one-piece-episode-1',
    run: async (input) => {
      try {
        const raw = String(input || '').trim();
        if (!raw) return errRes('URL atau slug episode wajib diisi');

        const targetUrl = raw.startsWith('http')
          ? raw
          : `${BASE_URL}/${raw.replace(/^\/+/, '')}`;

        const res = await fetchPage(targetUrl);
        if (typeof res.data !== 'string') return errRes('Response halaman episode bukan HTML');
        const $ = cheerio.load(res.data);

        const title =
          $('h1').first().text().trim() ||
          $('meta[property="og:title"]').attr('content') ||
          $('title').text().trim() ||
          null;

        const thumbnail = absUrl(
          $('meta[property="og:image"]').attr('content') ||
          $('video').attr('poster')
        );

        const streams = [];
        const seenStream = new Set();

        const inferQuality = (text) => {
          const qm = String(text || '').match(/\b(360p|480p|720p|1080p|2k|4k|fhd|hd|sd)\b/i);
          return qm ? qm[1].toUpperCase() : 'HD';
        };

        const inferServer = (urlStr, labelText) => {
          if (labelText && labelText.length > 0 && labelText.length < 40) return labelText;
          try {
            const host = new URL(urlStr).hostname.replace(/^www\./, '');
            return host || null;
          } catch {
            return null;
          }
        };

        const addStream = (url, server, quality) => {
          const resolved = absUrl(url);
          if (!resolved) return;
          if (seenStream.has(resolved)) return;
          seenStream.add(resolved);
          streams.push({
            server: server || inferServer(resolved, null),
            quality: quality || inferQuality(`${server || ''} ${resolved}`),
            url: resolved
          });
        };

        $('iframe, video, source').each((_, el) => {
          const src = $(el).attr('src') || $(el).attr('data-src');
          const parentText = String($(el).parent().text() || '').replace(/\s+/g, ' ').trim();
          const srv =
            $(el).attr('data-server') ||
            $(el).attr('name') ||
            $(el).attr('title') ||
            inferServer(src, parentText);
          const qual =
            $(el).attr('data-quality') ||
            $(el).attr('data-res') ||
            inferQuality(`${srv || ''} ${src || ''} ${parentText}`);
          addStream(src, srv, qual);
        });

        $('[data-stream], [data-embed], [data-url], [data-src], [data-video]').each((_, el) => {
          const candidate =
            $(el).attr('data-stream') ||
            $(el).attr('data-embed') ||
            $(el).attr('data-url') ||
            $(el).attr('data-video') ||
            $(el).attr('data-src');
          const label = String($(el).text() || '').replace(/\s+/g, ' ').trim();
          const qual = $(el).attr('data-quality') || $(el).attr('data-res') || inferQuality(label);
          addStream(candidate, inferServer(candidate, label), qual);
        });

        const htmlStr = res.data;
        const urlMatches = htmlStr.match(/https?:\/\/[^\s"'<>\\]+(?:\.m3u8|\.mp4|embed|player|stream)[^\s"'<>\\]*/gi) || [];
        for (const m of urlMatches) {
          const cleanUrl = m.replace(/\\\//g, '/');
          addStream(cleanUrl, inferServer(cleanUrl, null), inferQuality(cleanUrl));
        }

        const downloads = [];
        const seenDl = new Set();
        $('a[href]').each((_, el) => {
          const href = $(el).attr('href') || '';
          const resolved = absUrl(href);
          if (!resolved) return;
          const label = String($(el).text() || '').replace(/\s+/g, ' ').trim();
          const isDlAttr = $(el).attr('download') !== undefined;
          const isMediaFile = /\.(mp4|mkv|webm|avi|zip|rar|7z|mp3)(\?.*)?$/i.test(resolved);
          const isDlKeyword =
            /download|unduh|mp4|mkv|480p|720p|1080p|360p/i.test(label) &&
            resolved !== targetUrl &&
            !resolved.includes('/anime/');

          if ((isDlAttr || isMediaFile || isDlKeyword) && !seenDl.has(resolved)) {
            seenDl.add(resolved);
            downloads.push({
              label: label || inferServer(resolved, null),
              url: resolved
            });
          }
        });

        if (!downloads.length) {
          for (const st of streams) {
            if (!seenDl.has(st.url)) {
              seenDl.add(st.url);
              downloads.push({
                label: [st.server, st.quality].filter(Boolean).join(' ') || 'Mirror',
                url: st.url
              });
            }
          }
        }

        if (!streams.length) {
          return errRes('Link stream tidak ditemukan di halaman episode');
        }

        return okRes({
          title,
          url: res.url,
          thumbnail,
          streams,
          downloads
        });
      } catch (e) {
        return errRes(e.message || e);
      }
    }
  }
};

module.exports = { actions, creator, source };

if (require.main === module) {
  const argv = process.argv.slice(2);
  const parseFlags = (arr) => {
    const flags = {}; const pos = [];
    for (let i = 0; i < arr.length; i++) {
      const a = arr[i];
      if (a.startsWith('--')) {
        const key = a.slice(2);
        const next = arr[i + 1];
        if (next !== undefined && !next.startsWith('--')) { flags[key] = next; i++; }
        else flags[key] = true;
      } else pos.push(a);
    }
    return { flags, pos };
  };
  const fail = (e) => ({ ok: false, status: 500, creator, source, data: { message: String((e && e.message) || e) } });
  const getSample = async (name, cache) => {
    const a = actions[name];
    if (typeof a.sampleInput !== 'function') return a.sampleInput;
    for (const n of (a.needs || [])) {
      if (!cache[n]) cache[n] = await actions[n].run(await getSample(n, cache), {}).catch(fail);
    }
    return a.sampleInput(cache);
  };
  const actionName = argv[0] && !argv[0].startsWith('--') ? argv[0] : null;
  const rest = actionName ? argv.slice(1) : argv;
  const { flags, pos } = parseFlags(rest);
  (async () => {
    if (actionName && actions[actionName]) {
      const input = pos.length ? pos.join(' ') : await getSample(actionName, {}).catch(() => '');
      const result = await actions[actionName].run(input, flags).catch(fail);
      console.log(JSON.stringify(result, null, 2));
    } else if (!actionName) {
      const cache = {};
      let allOk = true;
      for (const name of Object.keys(actions)) {
        if (!cache[name]) {
          try {
            const input = await getSample(name, cache);
            cache[name] = await actions[name].run(input, {});
          } catch (e) { cache[name] = fail(e); }
        }
      }
      const data = {};
      for (const name of Object.keys(actions)) {
        const r = cache[name];
        if (!r || r.ok !== true) {
          allOk = false;
          data[name] = { message: (r && r.data && r.data.message) || 'gagal' };
        } else data[name] = r.data;
      }
      const allowEmpty = Object.keys(actions).filter((n) => actions[n].allowEmpty);
      const out = { ok: allOk, status: allOk ? 200 : 500, creator, source, data };
      if (allowEmpty.length) out.allowEmpty = allowEmpty;
      console.log(JSON.stringify(out, null, 2));
    } else {
      console.log(JSON.stringify({ ok: false, status: 400, creator, source, data: { message: 'Action tidak dikenal: ' + actionName + '. Pilihan: ' + Object.keys(actions).join(', ') } }, null, 2));
    }
  })();
}