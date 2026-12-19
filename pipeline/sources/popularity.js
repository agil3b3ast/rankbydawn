// "What is hot right now", available from the very first run (no history needed):
//  - IGDB popularity primitives, recomputed daily by IGDB: page visits, "playing",
//    "want to play", Steam 24h peak players, Steam global top sellers, Steam most
//    wishlisted upcoming, Twitch hours watched in the last 24h.
//  - Steam's weekly most-played chart (top 100, with last week's rank).
// Stored as a snapshot replaced every day; ranks (1 = top) are kept rather than
// IGDB's raw shares, which are not comparable across types.
import { fetchJson, rateLimiter } from '../lib/http.js';
import { getToken } from './igdb.js';

const limit = rateLimiter(300); // IGDB: < 4 req/s
export const POP_TYPES = { visits: 1, want: 2, playing: 3, peak24h: 5, topSeller: 9, wishlist: 10, twitch: 34 };

export async function updatePopularity(store, cfg) {
  const log = cfg.log || console.log;
  const perType = cfg.perType ?? 5000;
  const igdb = {};
  let requests = 0;

  if (cfg.clientId && cfg.clientSecret) {
    const token = await getToken(cfg.clientId, cfg.clientSecret);
    const headers = { 'Client-ID': cfg.clientId, Authorization: `Bearer ${token}`, 'Content-Type': 'text/plain' };
    for (const [key, type] of Object.entries(POP_TYPES)) {
      let rank = 0;
      for (let offset = 0; offset < perType; offset += 500) {
        const body = `fields game_id,value; where popularity_type = ${type}; sort value desc; limit 500; offset ${offset};`;
        const rows = await limit(() => fetchJson('https://api.igdb.com/v4/popularity_primitives', { method: 'POST', headers, body }));
        requests++;
        for (const r of rows) {
          if (!r.game_id || !(r.value > 0)) continue;
          (igdb[r.game_id] ||= {})[key] = ++rank;
        }
        if (rows.length < 500) break;
      }
    }
  }

  let steamTop = {};
  try {
    const j = await fetchJson('https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/', { retries: 2 });
    for (const r of j?.response?.ranks || []) steamTop[r.appid] = { rank: r.rank, lastWeek: r.last_week_rank || null, peak: r.peak_in_game || 0 };
  } catch (err) {
    log(`Popularity: Steam chart failed: ${err.message}`);
    steamTop = store.popularity?.steamTop || {};
  }

  store.popularity = { at: Date.now(), igdb: Object.keys(igdb).length ? igdb : store.popularity?.igdb || {}, steamTop };
  log(`Popularity: ${Object.keys(store.popularity.igdb).length} IGDB games ranked (${requests} requests), Steam chart ${Object.keys(steamTop).length} games`);
  return { status: Object.keys(igdb).length ? 'ok' : 'partial', igdbGames: Object.keys(igdb).length, steamChart: Object.keys(steamTop).length };
}
