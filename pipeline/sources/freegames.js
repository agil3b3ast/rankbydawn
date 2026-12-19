// Games given away for a limited time ("free to keep").
//
// - GamerPower API (free, no key, attribution required): active giveaways on
//   Steam, Epic, GOG, consoles… The site also reads it live in the browser
//   (it allows CORS); this daily copy is the fallback.
// - Epic Games Store promotions feed: this week's free games and next week's,
//   which GamerPower does not list in advance. No CORS, so only fetched here.

import { fetchJson } from '../lib/http.js';
import { normalizeGiveaway } from '../lib/giveaways.js';

export { giveawayTitle, normalizeGiveaway } from '../lib/giveaways.js';

const UA = { 'User-Agent': 'GameHubBot/1.0 (open-source game catalog; daily)' };

function epicOffers(json) {
  const out = [];
  for (const el of json?.data?.Catalog?.searchStore?.elements || []) {
    const slug = el.catalogNs?.mappings?.[0]?.pageSlug || el.offerMappings?.[0]?.pageSlug || el.productSlug?.replace(/\/home$/, '');
    for (const [when, groups] of [['now', el.promotions?.promotionalOffers], ['next', el.promotions?.upcomingPromotionalOffers]]) {
      for (const o of groups?.[0]?.promotionalOffers || []) {
        // only real giveaways (100% off), not ordinary discounts
        if (o.discountSetting?.discountPercentage !== 0) continue;
        if (when === 'now' && el.price?.totalPrice?.discountPrice !== 0) continue;
        out.push({
          title: el.title,
          when,
          starts: o.startDate,
          ends: o.endDate,
          worth: el.price?.totalPrice?.originalPrice > 0 ? `$${(el.price.totalPrice.originalPrice / 100).toFixed(2)}` : null,
          image: (el.keyImages || []).find((k) => k.type === 'OfferImageWide' || k.type === 'DieselStoreFrontWide')?.url || null,
          url: slug && !/^\[/.test(slug) ? `https://store.epicgames.com/p/${slug}` : 'https://store.epicgames.com/free-games'
        });
      }
    }
  }
  return out;
}

export async function updateFreeGames(store, { log = console.log } = {}) {
  const prev = store.freegames || {};
  let giveaways = prev.giveaways || [];
  let epic = prev.epic || [];
  let ok = 0;
  try {
    const list = await fetchJson('https://www.gamerpower.com/api/giveaways?type=game', { headers: UA });
    if (Array.isArray(list)) {
      giveaways = list.filter((g) => g.status === 'Active').map(normalizeGiveaway);
      ok++;
    }
  } catch (err) {
    log(`Free games: GamerPower failed (${err.message}), keeping yesterday's list`);
  }
  try {
    const json = await fetchJson('https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=US&allowCountries=US', { headers: UA });
    epic = epicOffers(json);
    ok++;
  } catch (err) {
    log(`Free games: Epic feed failed (${err.message})`);
  }
  store.freegames = { fetchedAt: new Date().toISOString(), giveaways, epic };
  log(`Free games: ${giveaways.length} giveaways, Epic ${epic.filter((e) => e.when === 'now').length} now / ${epic.filter((e) => e.when === 'next').length} next`);
  return { status: ok === 2 ? 'ok' : ok ? 'partial' : 'failed', giveaways: giveaways.length, epic: epic.length };
}
