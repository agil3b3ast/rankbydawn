// RAWG (official API, free personal key: https://rawg.io/apidocs).
// Free tier = 20,000 requests/month and requires a link back to RAWG on
// pages that show its data (the site footer does that). Each run spends at
// most RAWG_MAX_REQUESTS (default 150 ≈ 4,500/month).

import { fetchJson, rateLimiter, redact } from '../lib/http.js';
import { normalizePlatformName, isoDate, uniq, stripHtml } from '../lib/util.js';

const API = 'https://api.rawg.io/api';
const limit = rateLimiter(400);
const ARCHIVE_PAGES = 250; // crawl the 10k most-added games, one slice per run

function normalize(g) {
  return {
    id: g.id,
    slug: g.slug,
    name: g.name,
    released: g.released || null,
    tba: !!g.tba,
    backgroundImage: g.background_image || null,
    rating: g.rating || 0,            // 0..5
    ratingsCount: g.ratings_count || 0,
    metacritic: g.metacritic || null,
    playtime: g.playtime || 0,
    added: g.added || 0,
    esrb: g.esrb_rating?.name || null,
    platforms: uniq((g.platforms || []).map((p) => normalizePlatformName(p.platform?.name))),
    genres: uniq((g.genres || []).map((x) => x.name)),
    tags: uniq((g.tags || []).filter((t) => t.language === 'eng').map((t) => t.name)).slice(0, 12),
    stores: uniq((g.stores || []).map((s) => s.store?.slug)),
    screenshots: (g.short_screenshots || []).map((s) => s.image).filter(Boolean).slice(1, 8),
    updated: g.updated || null
  };
}

export async function updateRawg(store, cfg) {
  const log = cfg.log || console.log;
  if (!cfg.apiKey) {
    log('RAWG: RAWG_API_KEY not set — skipped (get a free key at https://rawg.io/apidocs)');
    return { status: 'skipped', reason: 'no api key' };
  }
  const budget = cfg.maxRequests ?? 150;
  let used = 0;
  let upserts = 0;
  const meta = (store.meta.rawg ||= { archivePage: 1 });

  const get = async (path, params = {}) => {
    if (used >= budget) return null;
    used++;
    const qs = new URLSearchParams({ key: cfg.apiKey, ...params });
    try {
      return await limit(() => fetchJson(`${API}/${path}?${qs}`));
    } catch (err) {
      log(`RAWG: ${redact(err.message)}`);
      if (err.status === 401 || err.status === 403) used = budget; // bad key / quota: stop
      return null;
    }
  };
  const upsert = (g) => {
    const prev = store.rawg[g.id];
    store.rawg[g.id] = { ...prev, ...normalize(g), fetchedAt: Date.now() };
    upserts++;
  };

  const today = new Date();
  const d = (days) => isoDate(today.getTime() + days * 86400000);
  // 1) upcoming + recent, most followed first
  const feeds = [
    { params: { dates: `${d(-30)},${d(540)}`, ordering: '-added', page_size: 40 }, pages: Math.ceil(budget * 0.35) },
    // 2) everything released this week
    { params: { dates: `${d(-7)},${d(0)}`, ordering: '-released', page_size: 40 }, pages: Math.ceil(budget * 0.1) }
  ];
  for (const feed of feeds) {
    for (let page = 1; page <= feed.pages; page++) {
      const json = await get('games', { ...feed.params, page });
      if (!json?.results?.length) break;
      json.results.forEach(upsert);
      if (!json.next) break;
    }
  }

  // 3) archive crawl: a rolling slice of the most-added games of all time
  const slice = Math.ceil(budget * 0.35);
  for (let i = 0; i < slice; i++) {
    const json = await get('games', { ordering: '-added', page_size: 40, page: meta.archivePage });
    if (!json?.results?.length) { meta.archivePage = 1; break; }
    json.results.forEach(upsert);
    meta.archivePage = meta.archivePage >= ARCHIVE_PAGES || !json.next ? 1 : meta.archivePage + 1;
  }

  // 4) details (description, website, developers) for the most relevant
  //    games that don't have them yet, with whatever budget is left.
  const needDetail = Object.values(store.rawg)
    .filter((g) => !g.detailAt)
    .sort((a, b) => (b.added || 0) - (a.added || 0));
  let details = 0;
  for (const g of needDetail) {
    const json = await get(`games/${g.id}`);
    if (!json) break;
    Object.assign(store.rawg[g.id], {
      description: stripHtml(json.description_raw || json.description || '').slice(0, 6000),
      website: json.website || null,
      developers: uniq((json.developers || []).map((x) => x.name)),
      publishers: uniq((json.publishers || []).map((x) => x.name)),
      metacriticUrl: json.metacritic_url || null,
      redditUrl: json.reddit_url || null,
      detailAt: Date.now()
    });
    details++;
  }

  log(`RAWG: ${used}/${budget} requests, ${upserts} listing upserts, ${details} details, ${Object.keys(store.rawg).length} in store (archive page ${meta.archivePage})`);
  return { status: 'ok', requests: used, upserts, details };
}
