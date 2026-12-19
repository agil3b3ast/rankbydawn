// GameStatus.info public JSON feeds (PC release calendar + recent releases).
// Only a whitelist of release-calendar fields is kept: title, date, Steam id,
// AAA flag and DRM/anti-tamper info. Crack status, scene groups and torrent
// links are deliberately discarded and never published.

import { fetchJson, rateLimiter } from '../lib/http.js';

const BASE = 'https://gamestatus.info/back/api/gameinfo/game';
const limit = rateLimiter(1500);
const HEADERS = { Referer: 'https://gamestatus.info/gamecalendar/en', Cookie: 'lg=en', 'X-Requested-With': 'XMLHttpRequest' };

function pick(item, feed) {
  return {
    slug: item.slug,
    title: item.title,
    releaseDate: item.release_date || null,
    steamId: Number(item.steam_prod_id) || null,
    isAAA: !!item.is_AAA,
    denuvo: !!item.has_denuvo,
    protections: item.protections || null,
    image: item.full_image || item.short_image || null,
    metascore: Number(item.mata_score) || null,
    feed
  };
}

/** Flattens {month|season: [...] | {results:[...]}} into a list. */
function flatten(obj) {
  const out = [];
  for (const v of Object.values(obj || {})) {
    if (Array.isArray(v)) out.push(...v);
    else if (v && Array.isArray(v.results)) out.push(...v.results);
  }
  return out.filter((x) => x && x.slug && x.title);
}

export async function updateGameStatus(store, cfg = {}) {
  const log = cfg.log || console.log;
  let n = 0;
  const feeds = [
    ['calendar', `${BASE}/gamecalendar/`, (j) => flatten(j.response_game_calendar)],
    ['released', `${BASE}/releasedgame/`, (j) => flatten(j.data)]
  ];
  for (const [feed, url, extract] of feeds) {
    try {
      const json = await limit(() => fetchJson(url, { headers: HEADERS }));
      for (const item of extract(json)) {
        store.gamestatus[item.slug] = { ...pick(item, feed), fetchedAt: Date.now() };
        n++;
      }
    } catch (err) {
      log(`GameStatus: ${feed} failed: ${err.message}`);
    }
  }
  // keep ~18 months of history
  const cutoff = Date.now() - 548 * 86400000;
  for (const [slug, rec] of Object.entries(store.gamestatus)) {
    if (rec.releaseDate && Date.parse(rec.releaseDate) < cutoff) delete store.gamestatus[slug];
  }
  log(`GameStatus: ${n} entries refreshed, ${Object.keys(store.gamestatus).length} in store`);
  return { status: n ? 'ok' : 'failed', refreshed: n };
}
