// Xbox Game Pass catalog (public, unauthenticated endpoints used by xbox.com).
// catalog.gamepass.com returns lists of Microsoft Store product ids;
// displaycatalog resolves them to titles/images. IGDB links many games to the
// same Microsoft Store ids, which is how we attach the Game Pass badges.

import { fetchJson, rateLimiter } from '../lib/http.js';

const limit = rateLimiter(500);
export const GAMEPASS_LISTS = {
  console: 'f6f1f99f-9b49-4ccd-b3bf-4d9767a77f5e',
  pc: 'fdd9e2a7-0fee-49f6-ad69-4354098401ff',
  eaPlay: 'b8900d09-a491-44cc-916e-32b5acae621b',
  comingSoon: '095bda36-f5cd-43f2-9ee1-0a72f371fb96',
  recentlyAdded: 'f13cf6b4-57e6-4459-89df-6aec18cf0538',
  leavingSoon: '393f05bf-e596-4ef6-9487-6d4fa0eab987'
};

function productImage(p) {
  const imgs = p.LocalizedProperties?.[0]?.Images || [];
  const pref = ['SuperHeroArt', 'TitledHeroArt', 'BoxArt', 'Poster', 'Logo'];
  for (const purpose of pref) {
    const img = imgs.find((i) => i.ImagePurpose === purpose);
    if (img?.Uri) return img.Uri.startsWith('//') ? `https:${img.Uri}` : img.Uri;
  }
  return null;
}

export async function updateGamePass(store, cfg = {}) {
  const log = cfg.log || console.log;
  const market = cfg.market || 'US';
  const lists = {};
  for (const [name, sigl] of Object.entries(GAMEPASS_LISTS)) {
    try {
      const json = await limit(() => fetchJson(`https://catalog.gamepass.com/sigls/v2?id=${sigl}&language=en-us&market=${market}`));
      lists[name] = json.filter((x) => x.id).map((x) => x.id.toUpperCase());
    } catch (err) {
      log(`Game Pass: list ${name} failed: ${err.message}`);
    }
  }
  if (!Object.keys(lists).length) return { status: 'failed' };

  // Resolve titles only for ids we don't know yet (20 per request).
  const all = [...new Set(Object.values(lists).flat())];
  const missing = all.filter((id) => !store.gamepass.products[id]);
  for (let i = 0; i < missing.length; i += 20) {
    const batch = missing.slice(i, i + 20);
    try {
      const json = await limit(() =>
        fetchJson(`https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${batch.join(',')}&market=${market}&languages=en-us`)
      );
      for (const p of json.Products || []) {
        store.gamepass.products[p.ProductId.toUpperCase()] = {
          title: p.LocalizedProperties?.[0]?.ProductTitle || '',
          image: productImage(p)
        };
      }
    } catch (err) {
      log(`Game Pass: displaycatalog batch failed: ${err.message}`);
    }
  }
  store.gamepass.lists = lists;
  store.gamepass.fetchedAt = Date.now();
  log(`Game Pass: ${Object.entries(lists).map(([k, v]) => `${k}=${v.length}`).join(' ')}; ${missing.length} new products resolved`);
  return { status: 'ok', products: all.length };
}
