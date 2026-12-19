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
    rated: `total_rating_count > 0`,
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
  'release_dates.date', 'release_dates.date_format', 'release_dates.platform', 'release_dates.status', 'release_dates.release_region',
  'game_status', 'age_ratings.organization', 'age_ratings.rating_category.rating', 'similar_games', 'dlcs.name', 'expansions.name',
  'involved_companies.company.name', 'involved_companies.developer', 'involved_companies.publisher',
  'external_games.uid', 'external_games.external_game_source',
  'websites.url', 'websites.type', 'franchises.name', 'collections.name'
].join(',');

// external_game_sources ids
const EXT = { STEAM: 1, GOG: 5, MICROSOFT: 11, EPIC: 26, XBOX_MARKETPLACE: 31, PS_STORE_US: 36, GAMEPASS_CLOUD: 54 };
// website_types ids worth showing
const WEBSITE_TYPES = { 1: 'Official site', 3: 'Wikipedia', 13: 'Steam', 16: 'Epic Games Store', 17: 'GOG', 22: 'Xbox Store', 23: 'PlayStation Store', 24: 'Nintendo eShop', 15: 'itch.io', 18: 'Discord', 14: 'Reddit' };
// official social accounts, recognised by host whatever IGDB's type id says
const SOCIAL_HOSTS = [
  [/^(www\.)?twitch\.tv$/, 'Twitch'], [/^(www\.|m\.)?youtube\.com$/, 'YouTube'], [/^(www\.)?instagram\.com$/, 'Instagram'],
  [/^(www\.)?tiktok\.com$/, 'TikTok'], [/^(www\.)?(twitter|x)\.com$/, 'X'], [/^(www\.|m\.)?facebook\.com$/, 'Facebook'],
  [/^bsky\.app$/, 'Bluesky'], [/^(www\.|old\.)?reddit\.com$/, 'Reddit'], [/^(www\.)?discord\.(gg|com)$/, 'Discord']
];
export function socialLabel(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return SOCIAL_HOSTS.find(([re]) => re.test(u.hostname))?.[1] || null;
  } catch {
    return null;
  }
}
// release_date_statuses: 1 alpha, 2 beta, 3 early access, 4 offline, 5 cancelled, 6 full
// release, 34 advanced (pre-order) access, 35/36 compatibility / next-gen patches
const RD_STATUS = { 1: 'Alpha', 2: 'Beta', 3: 'Early access', 34: 'Advanced access' };
const RD_SKIP = new Set([4, 5, 35, 36]);
const GAME_STATUS = { 2: 'alpha', 3: 'beta', 4: 'early-access', 5: 'offline', 6: 'cancelled', 7: 'rumored', 8: 'delisted' };
const AGE_ORG = { 1: 'ESRB', 2: 'PEGI' };

/**
 * One row per platform and kind of release: the earliest full release, plus
 * early-access / beta / advanced-access rows labelled as such (regional
 * duplicates collapse onto the earliest date).
 */
export function cleanReleaseDates(rows, byPlatformId) {
  const best = new Map();
  for (const r of rows || []) {
    if (!r.date || RD_SKIP.has(r.status)) continue;
    const platform = byPlatformId.get(r.platform);
    if (!platform) continue;
    const kind = RD_STATUS[r.status] || null; // null = full release (or unknown status)
    const key = `${platform}\u0000${kind || ''}`;
    const prev = best.get(key);
    if (!prev || r.date < prev.ts) best.set(key, { platform, date: unixToIso(r.date), ts: r.date, kind, precision: PRECISION[r.date_format] || 'day' });
  }
  const list = [...best.values()];
  // an early-access/beta row on or after the full release adds nothing
  const full = new Map(list.filter((r) => !r.kind).map((r) => [r.platform, r.ts]));
  return list
    .filter((r) => !r.kind || !full.has(r.platform) || r.ts < full.get(r.platform))
    .sort((a, b) => a.ts - b.ts || a.platform.localeCompare(b.platform))
    .map(({ ts, ...r }) => r);
}

// date_format → precision of a release date
const PRECISION = { 0: 'day', 1: 'month', 2: 'year', 3: 'quarter', 4: 'quarter', 5: 'quarter', 6: 'quarter', 7: 'tba' };

export async function getToken(clientId, clientSecret) {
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
  const releaseDates = cleanReleaseDates(g.release_dates, byPlatformId);
  // the date that matters is the first *full* release (BG3: 2023, not its 2020 early access)
  const fullRelease = releaseDates.find((r) => !r.kind) || null;
  const earlyAccess = releaseDates.find((r) => r.kind === 'Early access') || null;
  const first = fullRelease ? fullRelease.ts ?? Date.parse(fullRelease.date) / 1000 : g.first_release_date || null;
  const firstRd = (g.release_dates || []).find((r) => r.date === first);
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
    first: first || null,
    precision: first ? fullRelease?.precision || PRECISION[firstRd?.date_format] || 'day' : 'tba',
    earlyAccess: earlyAccess && (!fullRelease || earlyAccess.date < fullRelease.date) ? earlyAccess.date : null,
    releaseDates,
    status: GAME_STATUS[g.game_status] || null,
    ageRatings: Object.fromEntries(
      (g.age_ratings || []).filter((a) => AGE_ORG[a.organization] && a.rating_category?.rating).map((a) => [AGE_ORG[a.organization], a.rating_category.rating])
    ),
    similar: (g.similar_games || []).slice(0, 10),
    dlcs: uniq([...(g.expansions || []), ...(g.dlcs || [])].map((d) => d.name)).slice(0, 20),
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
      .filter((w) => w.url && (WEBSITE_TYPES[w.type] || socialLabel(w.url)))
      .map((w) => ({ label: socialLabel(w.url) || WEBSITE_TYPES[w.type], url: w.url })),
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

  // games rated elsewhere (Steam reviews, aggregator scores on Wikidata) but not on IGDB
  const extra = [...new Set(cfg.extraIds || [])].filter((id) => Number.isInteger(id) && id > 0);
  let promoted = 0;
  for (let i = 0; i < extra.length && !(cfg.max && seen.size >= cfg.max); i += 500) {
    const body = `fields ${FIELDS}; where ${BASE} & id = (${extra.slice(i, i + 500).join(',')}); limit 500;`;
    const rows = await limit(() => fetchJson(`${API}/games`, { method: 'POST', headers, body, timeoutMs: 60000 }));
    requests++;
    for (const row of rows) {
      const rec = normalize(row);
      rec.seenAt = nowSec;
      rec.promoted = true;
      store.igdb[rec.id] = rec;
      seen.add(rec.id);
      promoted++;
    }
  }
  if (extra.length) log(`IGDB: ${'promoted'.padEnd(12)} ${promoted} games rated on Steam or by critics`);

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

const LIGHT_FIELDS = 'name,slug,first_release_date,platforms,cover.image_id,external_games.uid,external_games.external_game_source,total_rating_count';

/**
 * Light record of EVERY game IGDB knows (main games with a cover, ~285k): enough to find it in
 * search and to tell which ones are rated elsewhere. Stored as compact arrays:
 * [name, slug, year, platformIds, coverId, steamAppId, igdbRatingCount].
 */
export async function updateIgdbAll(store, cfg) {
  const log = cfg.log || console.log;
  if (!cfg.clientId || !cfg.clientSecret) return { status: 'skipped', reason: 'no credentials' };
  const deadline = cfg.deadline || Infinity;
  const token = await getToken(cfg.clientId, cfg.clientSecret);
  const headers = { 'Client-ID': cfg.clientId, Authorization: `Bearer ${token}`, 'Content-Type': 'text/plain' };

  const platRows = await limit(() => fetchJson(`${API}/platforms`, { method: 'POST', headers, body: 'fields id,name,abbreviation; limit 500;' }));
  store.igdbPlatforms = Object.fromEntries(platRows.map((p) => [p.id, platformLabel(p)]));

  const all = store.igdbAll || {};
  const seen = new Set();
  let cursor = 0;
  let requests = 0;
  let complete = false;
  while (Date.now() < deadline) {
    const body = `fields ${LIGHT_FIELDS}; where ${BASE} & id > ${cursor}; sort id asc; limit 500;`;
    const rows = await limit(() => fetchJson(`${API}/games`, { method: 'POST', headers, body, timeoutMs: 60000 }));
    requests++;
    for (const g of rows) {
      const steam = (g.external_games || []).find((e) => e.external_game_source === EXT.STEAM && /^\d+$/.test(e.uid || ''));
      all[g.id] = [
        g.name || '',
        g.slug || '',
        g.first_release_date ? new Date(g.first_release_date * 1000).getUTCFullYear() : 0,
        (g.platforms || []).filter(Number.isInteger),
        g.cover?.image_id || '',
        steam ? Number(steam.uid) : 0,
        g.total_rating_count || 0
      ];
      seen.add(g.id);
    }
    if (rows.length < 500) { complete = true; break; }
    cursor = rows[rows.length - 1].id;
  }
  let pruned = 0;
  if (complete) for (const id of Object.keys(all)) if (!seen.has(Number(id))) { delete all[id]; pruned++; }
  store.igdbAll = all;
  log(`IGDB all: ${seen.size} games listed with ${requests} requests${complete ? '' : ' (stopped at the time budget)'}, ${pruned} removed, ${Object.keys(all).length} known`);
  return { status: complete ? 'ok' : 'partial', listed: seen.size, requests };
}

export const igdbImage = (imageId, size = 'cover_big') =>
  imageId ? `https://images.igdb.com/igdb/image/upload/t_${size}/${imageId}.jpg` : '';
