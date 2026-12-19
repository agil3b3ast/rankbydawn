// GameStatus.info public JSON API: PC release calendar, DRM and crack status,
// plus the Metacritic and OpenCritic figures it mirrors.
//
// Kept: release/crack dates, DRM, scores, follower count.
// Discarded on purpose: torrent links and scene-group names.
//
// Feeds (calendar, releases, latest cracks, home lists) are cheap; on top of
// that a daily budget of per-game lookups (≈1 req/s) walks the PC games of the
// catalog by popularity, so coverage grows every day.

import { fetchJson, rateLimiter, HttpError } from '../lib/http.js';
import { normTitle, slugify } from '../lib/util.js';

const BASE = 'https://gamestatus.info/back/api/gameinfo/game';
const limit = rateLimiter(1000);
const HEADERS = { Referer: 'https://gamestatus.info/', Cookie: 'lg=en' };
const DAY = 86400000;

function pick(item, feed) {
  const userScore = item.user_score == null ? null : Number(item.user_score);
  return {
    slug: item.slug,
    title: item.title,
    releaseDate: item.release_date || null,
    crackDate: item.crack_date || null,
    steamId: Number(item.steam_prod_id) || null,
    isAAA: !!item.is_AAA,
    denuvo: !!item.has_denuvo || /denuvo/i.test(item.protections || ''),
    hypervisor: !!item.has_hypervisor,
    offlineActivation: !!item.is_offline_act,
    protections: item.protections || null,
    image: item.full_image || item.short_image || null,
    metascore: Number(item.mata_score) || null,
    // GameStatus mixes 0-10 (Metacritic user) and 0-100 scales
    userScore: userScore == null || Number.isNaN(userScore) ? null : userScore <= 10 ? Math.round(userScore * 10) : Math.round(userScore),
    opencriticId: item.opencritic_id || null,
    opencriticUrl: item.opencritic_url || null,
    opencriticRecommend: Number(item.opencritic_recommend) || null,
    followers: Number(item.count_subscribe) || null,
    youtubeId: /^[\w-]{6,20}$/.test(item.youtube_video_id || '') ? item.youtube_video_id : null,
    feed
  };
}

function merge(store, item, feed) {
  if (!item?.slug || !item.title) return;
  const prev = store.gamestatus[item.slug] || {};
  const next = pick(item, feed);
  // feeds carry fewer fields than the detail endpoint: don't overwrite with nulls
  for (const [k, v] of Object.entries(next)) if (v == null && prev[k] != null) next[k] = prev[k];
  store.gamestatus[item.slug] = { ...prev, ...next, fetchedAt: Date.now() };
}

/** Flattens {key: [...] | {results:[...]}} into a list. */
function flatten(obj) {
  const out = [];
  for (const v of Object.values(obj || {})) {
    if (Array.isArray(v)) out.push(...v);
    else if (v && Array.isArray(v.results)) out.push(...v.results);
  }
  return out.filter((x) => x && typeof x === 'object' && x.slug && x.title);
}

const getJson = (url) => limit(() => fetchJson(url, { headers: HEADERS, retries: 2 }));

/**
 * @param {object} store
 * @param {Array<{uid:string,name:string,slug:string,steamId:number|null,priority:number,released:boolean}>} candidates
 * @param {{maxLookups?:number, deadline?:number, log?:Function}} cfg
 */
export async function updateGameStatus(store, candidates = [], cfg = {}) {
  const log = cfg.log || console.log;
  const deadline = cfg.deadline || Infinity;
  store.gamestatusLookup ||= {}; // uid -> { slug|null, at }
  let fed = 0;

  const feeds = [
    ['calendar', `${BASE}/gamecalendar/`, (j) => flatten(j.response_game_calendar)],
    ['released', `${BASE}/releasedgame/`, (j) => flatten(j.data)],
    ['cracked', `${BASE}/lastcrackedgames/`, (j) => j.list_crack_games || []],
    ['home', `${BASE}/?page=1`, (j) => flatten(j)]
  ];
  for (const [feed, url, extract] of feeds) {
    try {
      for (const item of extract(await getJson(url))) {
        merge(store, item, feed);
        fed++;
      }
    } catch (err) {
      log(`GameStatus: feed ${feed} failed: ${err.message}`);
    }
  }

  // Per-game lookups, most popular PC games first.
  const known = new Map(Object.values(store.gamestatus).filter((g) => g.steamId).map((g) => [g.steamId, g.slug]));
  const now = Date.now();
  const due = candidates
    .filter((c) => {
      const l = store.gamestatusLookup[c.uid];
      if (!l) return true;
      const rec = l.slug && store.gamestatus[l.slug];
      if (!l.slug) return now - l.at > 45 * DAY; // not found: retry rarely
      if (rec?.crackDate) return now - l.at > 90 * DAY; // cracked: final
      return now - l.at > (c.released ? 7 : 21) * DAY; // still uncracked: watch it
    })
    .sort((a, b) => (store.gamestatusLookup[a.uid] ? 1 : 0) - (store.gamestatusLookup[b.uid] ? 1 : 0) || b.priority - a.priority)
    .slice(0, cfg.maxLookups ?? 300);

  let found = 0, missed = 0, requests = 0;
  for (const c of due) {
    if (Date.now() > deadline) { log('GameStatus: time budget reached'); break; }
    const tries = [...new Set([
      c.steamId && known.get(c.steamId),
      store.gamestatusLookup[c.uid]?.slug,
      c.slug,
      slugify(c.name),
      slugify(c.name.replace(/^the\s+/i, ''))
    ].filter(Boolean))].slice(0, 3);
    let hit = null;
    for (const slug of tries) {
      requests++;
      try {
        const item = await getJson(`${BASE}/${encodeURIComponent(slug)}/`);
        const sameSteam = c.steamId && Number(item.steam_prod_id) === c.steamId;
        const sameTitle = normTitle(item.title) === normTitle(c.name);
        if (item?.slug && (sameSteam || (sameTitle && (!item.steam_prod_id || !c.steamId)))) { hit = item; break; }
      } catch (err) {
        if (err instanceof HttpError && err.status === 404) continue;
        if (err instanceof HttpError && err.status === 429) { log('GameStatus: rate limited, stopping'); break; }
      }
    }
    if (hit) {
      merge(store, hit, 'detail');
      found++;
    } else missed++;
    store.gamestatusLookup[c.uid] = { slug: hit?.slug || null, at: Date.now() };
  }

  const all = Object.values(store.gamestatus);
  log(`GameStatus: ${fed} feed entries, ${found}/${found + missed} lookups matched (${requests} requests); ${all.length} games tracked, ${all.filter((g) => g.crackDate).length} cracked`);
  return { status: fed || found ? 'ok' : 'failed', feed: fed, found, missed };
}
