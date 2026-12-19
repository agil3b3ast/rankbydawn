// RAWG API. Key and base URL come from the environment (RAWG_API_KEY,
// RAWG_API_BASE) and are never committed. RAWG answers ~1 request/s per
// connection, so a small pool of parallel requests (default 3) crawls the
// ~20k most-followed games in a few minutes — no VPN rotation needed.

import { fetchJson, redact, sleep } from '../lib/http.js';
import { normalizePlatformName, isoDate, uniq, stripHtml } from '../lib/util.js';

const DEFAULT_BASE = 'https://api.rawg.io/api';
const ARCHIVE_PAGES = 500; // 500 × 40 = the 20k most-added games of all time

function normalize(g) {
  const ratings = Object.fromEntries((g.ratings || []).map((r) => [r.title, r.percent]));
  return {
    id: g.id,
    slug: g.slug,
    name: g.name,
    released: g.released || null,
    tba: !!g.tba,
    backgroundImage: g.background_image || null,
    rating: g.rating || 0, // 0..5
    ratingsCount: g.ratings_count || 0,
    ratingsDist: ratings, // exceptional / recommended / meh / skip → %
    metacritic: g.metacritic || null,
    playtime: g.playtime || 0,
    added: g.added || 0,
    addedByStatus: g.added_by_status || null, // yet, owned, beaten, toplay, dropped, playing
    suggestions: g.suggestions_count || 0,
    esrb: g.esrb_rating?.name || null,
    platforms: uniq((g.platforms || []).map((p) => normalizePlatformName(p.platform?.name))),
    genres: uniq((g.genres || []).map((x) => x.name)),
    tags: uniq((g.tags || []).filter((t) => t.language === 'eng').map((t) => t.name)).slice(0, 12),
    f2p: (g.tags || []).some((t) => t.slug === 'free-to-play'), // checked on every tag, not only the 12 kept
    stores: uniq((g.stores || []).map((s) => s.store?.slug)),
    screenshots: (g.short_screenshots || []).map((s) => s.image).filter(Boolean).slice(1, 8),
    updated: g.updated || null
  };
}

/** Runs `tasks` (async fns) with at most `n` in flight. */
async function pool(tasks, n) {
  const results = [];
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < tasks.length) {
        const idx = i++;
        results[idx] = await tasks[idx]();
      }
    })
  );
  return results;
}

export async function updateRawg(store, cfg) {
  const log = cfg.log || console.log;
  if (!cfg.apiKey) {
    log('RAWG: RAWG_API_KEY not set — skipped');
    return { status: 'skipped', reason: 'no api key' };
  }
  const base = (cfg.baseUrl || DEFAULT_BASE).replace(/\/$/, '');
  const budget = cfg.maxRequests ?? 150;
  const concurrency = cfg.concurrency ?? 3;
  let used = 0, upserts = 0, errors = 0, stop = false;
  const meta = (store.meta.rawg ||= { archivePage: 1 });

  const get = async (path, params = {}) => {
    if (used >= budget || stop) return null;
    used++;
    const qs = new URLSearchParams({ key: cfg.apiKey, ...params });
    try {
      return await fetchJson(`${base}/${path}?${qs}`, { retries: 2 });
    } catch (err) {
      if (err.status === 404 && params.page > 1) return null; // past the last page: RAWG answers 404
      errors++;
      log(`RAWG: ${redact(err.message)}`);
      if (err.status === 401 || err.status === 403) stop = true; // bad key / quota
      if (err.status === 429) await sleep(10000);
      return null;
    }
  };
  const upsert = (g) => {
    const prev = store.rawg[g.id];
    store.rawg[g.id] = { ...prev, ...normalize(g), fetchedAt: Date.now() };
    upserts++;
  };
  const crawl = async (params, pages) => {
    // fetch pages in parallel batches, stop at the first empty page
    for (let start = 1; start <= pages && !stop; start += concurrency) {
      const batch = Array.from({ length: Math.min(concurrency, pages - start + 1) }, (_, k) => start + k);
      const res = await pool(batch.map((page) => () => get('games', { ...params, page })), concurrency);
      let more = true;
      for (const json of res) {
        if (!json?.results?.length) { more = false; continue; }
        json.results.forEach(upsert);
        if (!json.next) more = false;
      }
      if (!more) break;
    }
  };

  const today = Date.now();
  const d = (days) => isoDate(today + days * 86400000);
  const share = (p) => Math.max(1, Math.floor(budget * p));

  // 1) upcoming + recent, most followed first
  await crawl({ dates: `${d(-30)},${d(720)}`, ordering: '-added', page_size: 40 }, share(0.25));
  // 2) released in the last week, newest first
  await crawl({ dates: `${d(-7)},${d(0)}`, ordering: '-released', page_size: 40 }, share(0.05));
  // 3) rolling slice of the most-added games of all time (resumes where it stopped)
  {
    const pages = share(0.5);
    const startPage = meta.archivePage;
    const list = Array.from({ length: pages }, (_, k) => ((startPage - 1 + k) % ARCHIVE_PAGES) + 1);
    const res = await pool(list.map((page) => () => get('games', { ordering: '-added', page_size: 40, page })), concurrency);
    res.forEach((json) => json?.results?.forEach(upsert));
    meta.archivePage = ((startPage - 1 + pages) % ARCHIVE_PAGES) + 1;
  }

  // 4) details (description, website, companies, per-platform Metascore)
  const needDetail = Object.values(store.rawg)
    .filter((g) => !g.detailAt || (g.released && Date.parse(g.released) > today - 60 * 86400000 && today - g.detailAt > 14 * 86400000))
    .sort((a, b) => (b.added || 0) - (a.added || 0))
    .slice(0, Math.max(0, budget - used));
  let details = 0;
  await pool(
    needDetail.map((g) => async () => {
      const json = await get(`games/${g.id}`);
      if (!json) return;
      Object.assign(store.rawg[g.id], {
        description: stripHtml(json.description_raw || json.description || '').slice(0, 6000),
        website: json.website || null,
        developers: uniq((json.developers || []).map((x) => x.name)),
        publishers: uniq((json.publishers || []).map((x) => x.name)),
        metacriticUrl: json.metacritic_url || null,
        metacriticPlatforms: (json.metacritic_platforms || [])
          .map((m) => ({ platform: normalizePlatformName(m.platform?.name), score: m.metascore, url: m.url }))
          .filter((m) => m.score),
        redditUrl: json.reddit_url || null,
        achievements: json.achievements_count || 0,
        detailAt: Date.now()
      });
      details++;
    }),
    concurrency
  );

  log(`RAWG: ${used}/${budget} requests (${errors} errors), ${upserts} listing upserts, ${details} details, ${Object.keys(store.rawg).length} in store, next archive page ${meta.archivePage}`);
  return { status: stop ? 'partial' : 'ok', requests: used, upserts, details };
}
