// Steam Store public endpoints (no key): appdetails + appreviews.
// Steam tolerates roughly 200 requests / 5 minutes per IP, so we space calls
// 1.6 s apart and refresh a bounded, prioritised batch on each run.

import { fetchJson, rateLimiter, HttpError } from '../lib/http.js';
import { stripHtml, uniq } from '../lib/util.js';

const limit = rateLimiter(1600);      // store.steampowered.com (~200 req / 5 min)
const quickLimit = rateLimiter(700);  // api.steampowered.com (Web API: 100k calls/day; we use ~1-2k)
const DAY = 86400000;

function normalizeDetails(id, d) {
  const movies = (d.movies || []).slice(0, 4).map((m) => ({
    name: m.name || '',
    thumb: m.thumbnail || '',
    mp4: m.mp4?.max || m.mp4?.['480'] || null,
    webm: m.webm?.max || m.webm?.['480'] || null,
    hls: m.hls_h264 || null
  })).filter((m) => m.mp4 || m.webm || m.hls);

  return {
    id,
    ok: true,
    name: d.name,
    type: d.type,
    shortDescription: stripHtml(d.short_description || ''),
    about: stripHtml(d.about_the_game || d.detailed_description || '').slice(0, 6000),
    headerImage: d.header_image || '',
    capsule: d.capsule_imagev5 || d.capsule_image || '',
    background: d.background_raw || d.background || '',
    screenshots: (d.screenshots || []).slice(0, 12).map((s) => s.path_full).filter(Boolean),
    movies,
    isFree: !!d.is_free,
    price: d.price_overview
      ? { final: d.price_overview.final_formatted, initial: d.price_overview.initial_formatted, discount: d.price_overview.discount_percent || 0, currency: d.price_overview.currency }
      : null,
    metacritic: d.metacritic ? { score: d.metacritic.score, url: d.metacritic.url } : null,
    comingSoon: !!d.release_date?.coming_soon,
    releaseDateText: d.release_date?.date || '',
    genres: uniq((d.genres || []).map((g) => g.description)),
    categories: uniq((d.categories || []).map((c) => c.description)),
    developers: d.developers || [],
    publishers: d.publishers || [],
    platforms: Object.entries(d.platforms || {}).filter(([, v]) => v).map(([k]) => ({ windows: 'PC', mac: 'Mac', linux: 'Linux' }[k])),
    recommendations: d.recommendations?.total || 0,
    website: d.website || null,
    controllerSupport: d.controller_support || null,
    requiredAge: Number(d.required_age) || 0,
    drmNotice: d.drm_notice || null,
    requirements: d.pc_requirements?.minimum
      ? {
          minimum: stripHtml(d.pc_requirements.minimum).replace(/^Minimum:\s*/i, '').slice(0, 1200),
          recommended: stripHtml(d.pc_requirements.recommended || '').replace(/^Recommended:\s*/i, '').slice(0, 1200) || null
        }
      : null,
    extAccount: d.ext_user_account_notice || null
  };
}

async function fetchDetails(id) {
  const json = await limit(() => fetchJson(`https://store.steampowered.com/api/appdetails?appids=${id}&cc=us&l=english`));
  const entry = json?.[id];
  if (!entry?.success || !entry.data) return { id, ok: false };
  return normalizeDetails(id, entry.data);
}

/**
 * Bulk refresh through the official IStoreBrowseService (no key, 100 apps per
 * call): review summary, price/discount and release status for every app.
 */
async function fetchQuickBatch(ids, country = 'US') {
  const input = {
    ids: ids.map((appid) => ({ appid })),
    context: { language: 'english', country_code: country },
    data_request: { include_reviews: true, include_release: true, include_all_purchase_options: true }
  };
  const json = await quickLimit(() =>
    fetchJson(`https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`)
  );
  const out = {};
  for (const it of json?.response?.store_items || []) {
    if (!it.appid) continue;
    if (it.success !== 1) { out[it.appid] = { ok: false, fetchedAt: Date.now() }; continue; }
    const r = it.reviews?.summary_filtered;
    const p = it.best_purchase_option;
    out[it.appid] = {
      ok: true,
      name: it.name,
      reviews: r?.review_count ? { label: r.review_score_label || '', total: r.review_count, percent: r.percent_positive } : null,
      price: p?.formatted_final_price || null,
      originalPrice: p?.formatted_original_price || null,
      discount: p?.discount_pct || 0,
      isFree: !!it.is_free,
      cents: p?.final_price_in_cents != null ? Number(p.final_price_in_cents) : null,
      originalCents: p?.original_price_in_cents != null ? Number(p.original_price_in_cents) : null,
      comingSoon: !!it.release?.is_coming_soon,
      releaseTs: it.release?.steam_release_date || null,
      fetchedAt: Date.now()
    };
  }
  return out;
}

/**
 * Paid → free-to-play transitions, detected by comparing today's price with the
 * one stored by the previous run (Steam keeps no price history we can read).
 * A 100%-off promotion is a giveaway, not free-to-play, so only is_free counts.
 */
export function wentFree(prev, q) {
  if (!q.isFree) return null;
  if (prev?.wentFree) return prev.wentFree;
  if (prev?.ok && !prev.isFree && prev.price && !/^\$?0(\.00)?$/.test(prev.price))
    return { since: new Date().toISOString().slice(0, 10), was: prev.originalPrice || prev.price };
  return null;
}

/**
 * Steam review census for games outside the catalog: which of them players have actually rated.
 * Stores [reviewCount, percentPositive, dayChecked] per app; unchecked apps first, then the
 * oldest, each re-checked about monthly.
 */
export async function discoverSteamReviews(store, appIds, cfg = {}) {
  const log = cfg.log || console.log;
  const deadline = cfg.deadline || Infinity;
  const max = cfg.max ?? 30000;
  const census = (store.steamReviews ||= {});
  const today = Math.floor(Date.now() / DAY);
  const due = [...new Set(appIds)]
    .filter((id) => !census[id] || today - census[id][2] >= 30)
    .sort((a, b) => (census[a]?.[2] ?? -1) - (census[b]?.[2] ?? -1))
    .slice(0, max);
  let checked = 0;
  let rated = 0;
  for (let i = 0; i < due.length; i += 100) {
    if (Date.now() > deadline) break;
    const ids = due.slice(i, i + 100);
    try {
      const batch = await fetchQuickBatch(ids);
      for (const id of ids) {
        const r = batch[id]?.reviews;
        census[id] = [r?.total || 0, r?.percent || 0, today];
        checked++;
        if ((r?.total || 0) >= 10) rated++;
      }
    } catch (err) {
      log(`Steam census: batch failed: ${err.message}`);
    }
  }
  const total = Object.values(census).filter((r) => r[0] >= 10).length;
  log(`Steam census: ${checked}/${due.length} apps checked today, ${rated} with 10+ reviews; ${total} rated apps known`);
  return { status: checked || !due.length ? 'ok' : 'failed', checked, due: due.length, rated: total };
}

/** How long a Steam record stays fresh, based on how "hot" the game is. */
function maxAgeMs(releaseIso) {
  if (!releaseIso) return 7 * DAY;
  const delta = Date.now() - Date.parse(releaseIso);
  if (delta < -90 * DAY) return 7 * DAY;     // far future
  if (delta < 60 * DAY) return 2 * DAY;      // upcoming soon / just out
  if (delta < 365 * DAY) return 14 * DAY;
  return 45 * DAY;
}

/**
 * @param {object} store
 * @param {Array<{steamId:number, priority:number, releaseDate:string}>} candidates
 * @param {{max:number, log?:Function}} cfg
 */
export async function updateSteam(store, candidates, cfg) {
  const log = cfg.log || console.log;
  const deadline = cfg.deadline || Infinity;

  // 1) quick bulk refresh of reviews/prices: the core every day, the long tail every third day
  const day = Math.floor(Date.now() / DAY);
  const allIds = [...new Set(candidates.filter((c) => !c.tail || !store.steam[c.steamId]?.quick || (c.steamId + day) % 3 === 0).map((c) => c.steamId).filter(Boolean))];
  let quickOk = 0;
  for (let i = 0; i < allIds.length; i += 100) {
    if (Date.now() > deadline) break;
    try {
      const batch = await fetchQuickBatch(allIds.slice(i, i + 100));
      for (const [id, q] of Object.entries(batch)) {
        const prev = store.steam[id]?.quick;
        if (q.ok) q.wentFree = wentFree(prev, q);
        store.steam[id] = { ...(store.steam[id] || { id: Number(id) }), quick: q };
        if (q.ok) quickOk++;
      }
    } catch (err) {
      log(`Steam: bulk batch failed: ${err.message}`);
    }
  }
  log(`Steam: bulk refresh ${quickOk}/${allIds.length} apps (reviews, prices)`);

  // 1b) the same in the Italian store: euro prices for European visitors
  let eurOk = 0;
  const sellable = allIds.filter((id) => store.steam[id]?.quick?.ok);
  for (let i = 0; i < sellable.length; i += 100) {
    if (Date.now() > deadline) break;
    try {
      const batch = await fetchQuickBatch(sellable.slice(i, i + 100), 'IT');
      for (const [id, q] of Object.entries(batch)) {
        if (!q.ok || !store.steam[id]?.quick) continue;
        store.steam[id].quick.eur = q.isFree ? { free: true } : q.cents != null ? { cents: q.cents, originalCents: q.originalCents, discount: q.discount } : null;
        eurOk++;
      }
    } catch (err) {
      log(`Steam: EUR batch failed: ${err.message}`);
    }
  }
  log(`Steam: euro prices for ${eurOk}/${sellable.length} apps`);

  // 2) rich details (description, screenshots, trailers) for a prioritised subset
  const now = Date.now();
  const due = candidates
    .filter((c) => c.steamId && store.steam[c.steamId]?.quick?.ok !== false)
    .filter((c) => {
      const rec = store.steam[c.steamId];
      if (!rec?.fetchedAt) return true;
      if (rec.ok && !('drmNotice' in rec)) return true; // fetched before DRM notices were stored
      return now - rec.fetchedAt > maxAgeMs(c.releaseDate) * (rec.ok ? 1 : 4);
    })
    .sort((a, b) => {
      const fresh = (r) => (r?.fetchedAt && (!r.ok || 'drmNotice' in r) ? 0 : 1);
      const na = fresh(store.steam[a.steamId]);
      const nb = fresh(store.steam[b.steamId]);
      return nb - na || b.priority - a.priority; // never-fetched first, then priority
    })
    .slice(0, cfg.max);

  log(`Steam: ${due.length} apps due for details (of ${candidates.length}), budget ${cfg.max}`);
  let ok = 0, failed = 0, blocked = false;

  for (const c of due) {
    if (Date.now() > deadline) { log('Steam: time budget reached, continuing next run'); break; }
    try {
      const rec = await fetchDetails(c.steamId);
      rec.fetchedAt = Date.now();
      store.steam[c.steamId] = { ...rec, quick: store.steam[c.steamId]?.quick };
      ok++;
    } catch (err) {
      failed++;
      if (err instanceof HttpError && (err.status === 429 || err.status === 403)) {
        log(`Steam: rate limited (${err.status}) — stopping early, will resume next run`);
        blocked = true;
        break;
      }
    }
    if ((ok + failed) % 100 === 0) log(`Steam: details ${ok + failed}/${due.length}`);
  }
  log(`Steam: ${ok} details updated, ${failed} failed`);
  return { status: blocked ? 'partial' : 'ok', bulk: quickOk, updated: ok, failed };
}
