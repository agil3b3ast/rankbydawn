// Xbox Store prices in euro (Italian market) from Microsoft's public product
// catalogue (displaycatalog, the same service the Game Pass source uses):
// console prices for every game IGDB links to a Microsoft Store product.

import { fetchJson, rateLimiter } from '../lib/http.js';

const limit = rateLimiter(400);
const DAY = 86400000;

/** First purchasable offer with a price; sale when the list price is below the MSRP. */
export function xboxPrice(product) {
  for (const sku of product?.DisplaySkuAvailabilities || []) {
    for (const a of sku.Availabilities || []) {
      const p = a.OrderManagementData?.Price;
      if (!a.Actions?.includes('Purchase') || !p || !(p.ListPrice > 0) || p.CurrencyCode !== 'EUR') continue;
      const msrp = p.MSRP > p.ListPrice ? p.MSRP : p.ListPrice;
      return { cents: Math.round(p.ListPrice * 100), originalCents: Math.round(msrp * 100), discount: Math.round((1 - p.ListPrice / msrp) * 100) };
    }
  }
  return null;
}

export async function updateXboxPrices(store, msIds, { log = console.log, deadline = Infinity, maxAgeDays = 1 } = {}) {
  store.xbox ||= {};
  const due = [...new Set(msIds)].filter((id) => !(Date.now() - (store.xbox[id]?.fetchedAt || 0) < maxAgeDays * DAY * 0.9));
  let ok = 0, failed = 0;
  for (let i = 0; i < due.length; i += 20) {
    if (Date.now() > deadline) break;
    const batch = due.slice(i, i + 20);
    try {
      const json = await limit(() => fetchJson(`https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${batch.join(',')}&market=IT&languages=en-us`));
      const seen = new Set();
      for (const p of json?.Products || []) {
        seen.add(p.ProductId);
        store.xbox[p.ProductId] = { eur: xboxPrice(p), fetchedAt: Date.now() };
        ok++;
      }
      for (const id of batch) if (!seen.has(id)) store.xbox[id] = { eur: null, fetchedAt: Date.now() };
    } catch (err) {
      failed++;
      log(`Xbox prices: batch failed (${err.message})`);
    }
  }
  const priced = Object.values(store.xbox).filter((x) => x.eur).length;
  log(`Xbox prices: ${ok} products refreshed, ${priced} with a euro price`);
  return { status: failed && !ok ? 'failed' : failed ? 'partial' : 'ok', refreshed: ok, priced };
}
