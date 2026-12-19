// IGDB (official API, free with a Twitch developer app) — the catalog backbone.
// Docs: https://api-docs.igdb.com  — limit 4 req/s, 500 rows per request.
//
// The whole catalog scope is re-downloaded on every run (~26k games ≈ 60
// requests), so ratings, dates and hype counts are always fresh.

import { fetchJson, rateLimiter } from '../lib/http.js';
import { platformLabel, unixToIso, uniq } from '../lib/util.js';

const API = 'https://api.igdb.com/v4';
const limit = rateLimiter(300); // < 4 req/s

// game_type: 0 main game, 4 standalone expansion, 8 remake, 9 remaster, 10 expanded game
const BASE = 'game_type = (0,4,8,9,10) & version_parent = null & cover != null';

/** Which games belong to the catalog. Each clause is paged independently. */
function scopeClauses(nowSec) {
  const day = 86400;
  return {
    notable: `total_rating_count >= 5`,
    recent: `first_release_date >= ${nowSec - 730 * day} & first_release_date < ${nowSec} & (total_rating_count > 0 | hypes > 0)`,
    justReleased: `first_release_date >= ${nowSec - 45 * day} & first_release_date < ${nowSec}`,
    upcoming: `first_release_date >= ${nowSec}`,
    tba: `first_release_date = null & hypes > 2`
  };
}

const FIELDS = [
  'name', 'slug', 'url', 'summary', 'storyline', 'game_type', 'first_release_date', 'updated_at',
  'hypes', 'total_rating', 'total_rating_count', 'aggregated_rating', 'aggregated_rating_count',
  'rating', 'rating_count',
  'cover.image_id', 'artworks.image_id', 'screenshots.image_id', 'videos.video_id', 'videos.name',
  'genres.name', 'themes.name', 'game_modes.name', 'player_perspectives.name',
  'platforms.abbreviation', 'platforms.name',
  'release_dates.date', 'release_dates.date_format', 'release_dates.platform',
  'involved_companies.company.name', 'involved_companies.developer', 'involved_companies.publisher',
  'external_games.uid', 'external_games.external_game_source',
  'websites.url', 'websites.type', 'franchises.name', 'collections.name'
].join(',');

// external_game_sources ids
const EXT = { STEAM: 1, GOG: 5, MICROSOFT: 11, EPIC: 26, XBOX_MARKETPLACE: 31, PS_STORE_US: 36, GAMEPASS_CLOUD: 54 };
// website_types ids worth showing
const WEBSITE_TYPES = { 1: 'Official site', 3: 'Wikipedia', 13: 'Steam', 16: 'Epic Games Store', 17: 'GOG', 22: 'Xbox Store', 23: 'PlayStation Store', 24: 'Nintendo eShop', 15: 'itch.io', 18: 'Discord', 14: 'Reddit' };
// date_format → precision of a release date
const PRECISION = { 0: 'day', 1: 'month', 2: 'year', 3: 'quarter', 4: 'quarter', 5: 'quarter', 6: 'quarter', 7: 'tba' };

async function getToken(clientId, clientSecret) {
  const url = `https://id.twitch.tv/oauth2/token?client_id=${encodeURIComponent(clientId)}&client_secret=${encodeURIComponent(clientSecret)}&grant_type=client_credentials`;
  const json = await fetchJson(url, { method: 'POST' });
  if (!json.access_token) throw new Error('IGDB: no access_token returned');
  return json.access_token;
}

function normalize(g) {
  const byPlatformId = new Map((g.platforms || []).map((p) => [p.id, platformLabel(p)]));
  const companies = g.involved_companies || [];
  const ext = g.external_games || [];
  const extUids = (src) => uniq(ext.filter((e) => e.external_game_source === src).map((e) => e.uid));
  const firstRd = (g.release_dates || []).find((r) => r.date === g.first_release_date);
  const steamFromSite = (g.websites || [])
    .map((w) => /store\.steampowered\.com\/app\/(\d+)/.exec(w.url || '')?.[1])
    .find(Boolean);

  return {
    id: g.id,
    name: g.name,
    slug: g.slug,
    url: g.url,
    summary: g.summary || '',
    storyline: g.storyline ? g.storyline.slice(0, 4000) : '',
    gameType: g.game_type,
    first: g.first_release_date || null,
    precision: g.first_release_date ? PRECISION[firstRd?.date_format] || 'day' : 'tba',
    releaseDates: uniq(
      (g.release_dates || [])
        .filter((r) => r.date)
        .map((r) => `${byPlatformId.get(r.platform) || '?'}|${unixToIso(r.date)}`)
    ).map((s) => { const [platform, date] = s.split('|'); return { platform, date }; }),
    platforms: uniq((g.platforms || []).map(platformLabel)),
    genres: uniq((g.genres || []).map((x) => x.name)),
    themes: uniq((g.themes || []).map((x) => x.name)),
    modes: uniq((g.game_modes || []).map((x) => x.name)),
    perspectives: uniq((g.player_perspectives || []).map((x) => x.name)),
    franchises: uniq([...(g.franchises || []), ...(g.collections || [])].map((x) => x.name)),
    developers: uniq(companies.filter((c) => c.developer).map((c) => c.company?.name)),
    publishers: uniq(companies.filter((c) => c.publisher).map((c) => c.company?.name)),
    cover: g.cover?.image_id || null,
    artworks: (g.artworks || []).map((a) => a.image_id).slice(0, 6),
    screenshots: (g.screenshots || []).map((s) => s.image_id).slice(0, 12),
    videos: (g.videos || []).filter((v) => /^[\w-]{6,20}$/.test(v.video_id || '')).slice(0, 8).map((v) => ({ id: v.video_id, name: v.name || '' })),
    rating: g.total_rating ?? null,
    ratingCount: g.total_rating_count || 0,
    critic: g.aggregated_rating ?? null,
    criticCount: g.aggregated_rating_count || 0,
    user: g.rating ?? null,
    userCount: g.rating_count || 0,
    hypes: g.hypes || 0,
    steamId: Number(extUids(EXT.STEAM)[0] || steamFromSite) || null,
    msIds: uniq([...extUids(EXT.MICROSOFT), ...extUids(EXT.XBOX_MARKETPLACE), ...extUids(EXT.GAMEPASS_CLOUD)]).map((s) => s.toUpperCase()),
    gogId: extUids(EXT.GOG)[0] || null,
    websites: (g.websites || [])
      .filter((w) => WEBSITE_TYPES[w.type] && w.url)
      .map((w) => ({ label: WEBSITE_TYPES[w.type], url: w.url })),
    updatedAt: g.updated_at || null
  };
}

/**
 * @param {object} store  persistent store (mutated)
 * @param {{clientId:string, clientSecret:string, max?:number, log?:Function}} cfg
 */
export async function updateIgdb(store, cfg) {
  const log = cfg.log || console.log;
  if (!cfg.clientId || !cfg.clientSecret) {
    log('IGDB: credentials missing (IGDB_CLIENT_ID / IGDB_CLIENT_SECRET) — skipped');
    return { status: 'skipped', reason: 'no credentials' };
  }
  const token = await getToken(cfg.clientId, cfg.clientSecret);
  const headers = { 'Client-ID': cfg.clientId, Authorization: `Bearer ${token}`, 'Content-Type': 'text/plain' };
  const nowSec = Math.floor(Date.now() / 1000);
  const seen = new Set();
  let requests = 0;

  for (const [scope, clause] of Object.entries(scopeClauses(nowSec))) {
    let cursor = 0;
    let got = 0;
    for (;;) {
      const body = `fields ${FIELDS}; where ${BASE} & ${clause} & id > ${cursor}; sort id asc; limit 500;`;
      const rows = await limit(() => fetchJson(`${API}/games`, { method: 'POST', headers, body, timeoutMs: 60000 }));
      requests++;
      for (const row of rows) {
        const rec = normalize(row);
        rec.seenAt = nowSec;
        store.igdb[rec.id] = rec;
        seen.add(rec.id);
      }
      got += rows.length;
      if (rows.length < 500) break;
      cursor = rows[rows.length - 1].id;
      if (cfg.max && seen.size >= cfg.max) break;
    }
    log(`IGDB: ${scope.padEnd(12)} ${got} games`);
    if (cfg.max && seen.size >= cfg.max) break;
  }

  // Drop games that left the scope more than 30 days ago (e.g. unrated
  // releases older than the "just released" window).
  let pruned = 0;
  if (!cfg.max) {
    for (const [id, rec] of Object.entries(store.igdb)) {
      if (!seen.has(Number(id)) && (rec.seenAt || 0) < nowSec - 30 * 86400) {
        delete store.igdb[id];
        pruned++;
      }
    }
  }
  log(`IGDB: ${seen.size} games refreshed with ${requests} requests, ${pruned} pruned, ${Object.keys(store.igdb).length} in store`);
  return { status: 'ok', refreshed: seen.size, requests, pruned };
}

export const igdbImage = (imageId, size = 'cover_big') =>
  imageId ? `https://images.igdb.com/igdb/image/upload/t_${size}/${imageId}.jpg` : '';
