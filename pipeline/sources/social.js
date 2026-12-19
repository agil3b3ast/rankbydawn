// Community buzz, at 0 € and through official APIs only:
//  - Twitch Helix (same Twitch app credentials as IGDB): the channels seen
//    streaming the game at each daily check, kept for 30 days with their peak
//    audience. Channel names and viewer counts only; no stream titles (user
//    text) and no thumbnails.
//  - Steam ISteamNews (public, no key): the latest headlines with their link.
//    Headlines only, never the article text.
// Instagram, TikTok and YouTube have no free legal API for this: the site
// links to the game's official accounts (from IGDB) and to a search instead.

import { fetchJson, rateLimiter, sleep } from '../lib/http.js';
import { getToken } from './igdb.js';

const helixLimit = rateLimiter(120); // Helix allows 800 points/min; stay well below
const newsLimit = rateLimiter(400);
const DAY = 86400000;
const https = (u) => (typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : null);
const clean = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

// prev: [[login, name, peakViewers, lang, lastSeenDay]] ; streams: Helix /streams data
export function mergeChannels(prev, streams, today, n = 8) {
  const by = new Map((prev || []).filter((c) => today - c[4] <= 30).map((c) => [c[0], c]));
  for (const v of streams || []) {
    const login = String(v.user_login || '').toLowerCase();
    if (!/^[a-z0-9_]{2,25}$/.test(login)) continue;
    const viewers = Number(v.viewer_count) || 0;
    const old = by.get(login);
    by.set(login, [login, clean(v.user_name, 40) || login, Math.max(viewers, old?.[2] || 0), String(v.language || '').slice(0, 5), today]);
  }
  return [...by.values()].sort((a, b) => b[2] - a[2]).slice(0, n);
}

export function newsItems(items, n = 4) {
  return (items || [])
    .map((i) => ({ title: clean(i.title, 140), url: https(i.url), date: i.date ? new Date(i.date * 1000).toISOString().slice(0, 10) : '', feed: clean(i.feedlabel, 40), official: i.feed_type === 1 }))
    // third-party feeds in other scripts (Cyrillic, CJK…) would puzzle an English page; official posts always stay
    .filter((i) => i.title && i.url && (i.official || !/[^\u0000-\u024F\u2000-\u206F\u20AC\u2122]/.test(i.title)))
    .slice(0, n)
    .map((i) => [i.title, i.url, i.date, i.official ? '' : i.feed]);
}

/**
 * @param {object} store
 * @param {{igdbId:number, steamId?:number}[]} games  most interesting first
 * @param {{clientId:string, clientSecret:string, max?:number, maxAgeDays?:number, deadline?:number, log?:Function}} cfg
 */
export async function updateSocial(store, games, cfg) {
  const { max = 400, maxAgeDays = 3, deadline = Infinity, log = () => {} } = cfg;
  store.social ||= {};
  const now = Date.now();
  const stale = games
    .filter((g) => !store.social[g.igdbId] || now - Date.parse(store.social[g.igdbId].at) > maxAgeDays * DAY)
    .sort((a, b) => (store.social[a.igdbId] ? Date.parse(store.social[a.igdbId].at) : 0) - (store.social[b.igdbId] ? Date.parse(store.social[b.igdbId].at) : 0))
    .slice(0, max);
  if (!stale.length) return { status: 'ok', games: 0 };

  let twitchOk = !!(cfg.clientId && cfg.clientSecret);
  let headers;
  if (twitchOk) {
    try {
      headers = { 'Client-ID': cfg.clientId, Authorization: `Bearer ${await getToken(cfg.clientId, cfg.clientSecret)}` };
    } catch (err) {
      log(`Social: no Twitch token (${err.message}), news only`);
      twitchOk = false;
    }
  }
  // IGDB id -> Twitch category id, 100 per call
  const twitchIds = new Map();
  if (twitchOk) {
    for (let i = 0; i < stale.length; i += 100) {
      const qs = stale.slice(i, i + 100).map((g) => `igdb_id=${g.igdbId}`).join('&');
      const res = await helixLimit(() => fetchJson(`https://api.twitch.tv/helix/games?${qs}`, { headers })).catch(() => null);
      for (const t of res?.data || []) if (t.igdb_id && /^\d+$/.test(t.id)) twitchIds.set(Number(t.igdb_id), t.id);
    }
  }

  let done = 0, errors = 0;
  for (const g of stale) {
    if (Date.now() > deadline) break;
    const prev = store.social[g.igdbId];
    const rec = { at: new Date().toISOString() };
    const tid = twitchIds.get(g.igdbId);
    if (tid) {
      rec.twitch = tid;
      const res = await helixLimit(() =>
        fetchJson(`https://api.twitch.tv/helix/streams?game_id=${tid}&first=20`, { headers, retries: 2 })
      ).catch(() => (errors++, null));
      rec.channels = mergeChannels(prev?.channels, res?.data, Math.floor(Date.now() / DAY));
      if (res) rec.live = (res.data || []).length;
    }
    if (g.steamId) {
      const res = await newsLimit(() =>
        fetchJson(`https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=${g.steamId}&count=8&maxlength=1&format=json`, { retries: 2 })
      ).catch(() => (errors++, null));
      if (res) rec.news = newsItems(res.appnews?.newsitems);
    }
    store.social[g.igdbId] = rec;
    done++;
    if (done % 100 === 0) log(`Social: ${done}/${stale.length}`);
    if (errors > 50 && errors > done) { log('Social: too many errors, stopping'); break; }
  }
  // forget games that left the candidate list long ago
  const keep = new Set(games.map((g) => String(g.igdbId)));
  for (const id of Object.keys(store.social)) if (!keep.has(id) && now - Date.parse(store.social[id].at) > 30 * DAY) delete store.social[id];
  await sleep(0);
  log(`Social: ${done} games refreshed (${twitchIds.size} on Twitch), ${errors} errors`);
  return { status: errors > done ? 'partial' : 'ok', games: done };
}
