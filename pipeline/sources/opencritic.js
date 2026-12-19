// OpenCritic: public browse pages (https://opencritic.com/browse/all/all-time/<sort>?page=N).
// Each server-rendered page embeds its data (20 games: Top Critic Average,
// % Critics Recommend, tier Mighty/Strong/Fair/Weak, number of reviews, release
// date, platforms) in the Angular transfer state, so a handful of pages per day
// keeps the whole OpenCritic catalog fresh:
//   - the newest games (sort=date) every day
//   - a rolling slice of the score-sorted archive, resumed where it stopped
import { fetchJson, rateLimiter } from '../lib/http.js';

const BASE = 'https://opencritic.com/browse/all/all-time';
const limit = rateLimiter(2000);

export function parseBrowse(html) {
  const m = html.match(/<script id="serverApp-state" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) return [];
  const raw = m[1].replace(/&q;/g, '"').replace(/&s;/g, "'").replace(/&l;/g, '<').replace(/&g;/g, '>').replace(/&a;/g, '&');
  let state;
  try { state = JSON.parse(raw); } catch { return []; }
  const list = Object.entries(state).find(([k, v]) => k.startsWith('api/game?') && Array.isArray(v))?.[1] || [];
  return list
    .filter((g) => g && g.id && g.name)
    .map((g) => ({
      id: g.id,
      name: g.name,
      url: g.url || `https://opencritic.com/game/${g.id}/x`,
      score: g.topCriticScore > 0 ? Math.round(g.topCriticScore) : null,
      recommend: g.percentRecommended > 0 ? Math.round(g.percentRecommended) : null,
      tier: g.tier || null,
      reviews: g.numReviews || 0,
      released: g.firstReleaseDate ? String(g.firstReleaseDate).slice(0, 10) : null,
      platforms: (g.Platforms || []).map((p) => p.shortName || p.name).filter(Boolean)
    }));
}

async function page(sort, n) {
  const res = await limit(() =>
    fetchJson(`${BASE}/${sort}?page=${n}`, { raw: true, retries: 2, timeoutMs: 30000, headers: { Accept: 'text/html' } })
  );
  return parseBrowse(await res.text());
}

export async function updateOpenCritic(store, cfg = {}) {
  const log = cfg.log || console.log;
  const deadline = cfg.deadline || Infinity;
  store.opencritic ||= {};
  const meta = (store.meta.opencritic ||= { archivePage: 1 });
  let pages = 0, upserts = 0;
  const put = (g) => {
    store.opencritic[g.id] = { ...store.opencritic[g.id], ...g, at: Date.now() };
    upserts++;
  };

  // newest games first (reviews keep arriving during the first weeks)
  for (let n = 1; n <= (cfg.newPages ?? 6) && Date.now() < deadline; n++) {
    const list = await page('date', n).catch((e) => (log(`OpenCritic: ${e.message}`), []));
    pages++;
    if (!list.length) break;
    list.forEach(put);
  }
  // rolling archive by score
  for (let i = 0; i < (cfg.archivePages ?? 60) && Date.now() < deadline; i++) {
    const list = await page('score', meta.archivePage).catch((e) => (log(`OpenCritic: ${e.message}`), null));
    pages++;
    if (list === null) break;
    if (!list.length) { meta.archivePage = 1; continue; } // past the end: wrap around
    list.forEach(put);
    meta.archivePage++;
  }
  log(`OpenCritic: ${pages} pages, ${upserts} upserts, ${Object.keys(store.opencritic).length} games in store, next archive page ${meta.archivePage}`);
  return { status: upserts ? 'ok' : 'failed', pages, upserts };
}
