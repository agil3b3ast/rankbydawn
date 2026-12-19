// Metacritic: public game pages (https://www.metacritic.com/game/<slug>/).
// Each page carries the Metascore in its JSON-LD and the critic/user summary in
// the rendered HTML: Metascore + number of critic reviews, User score (0-10) +
// number of user ratings. One polite request every 1.5 s, most popular games
// first; results are re-checked weekly for recent games, every 60 days otherwise.
import { fetchJson, rateLimiter, HttpError } from '../lib/http.js';
import { normTitle, yearOf } from '../lib/util.js';

const BASE = 'https://www.metacritic.com/game/';
const DAY = 86400000;
const limit = rateLimiter(1500);

const num = (s) => (s == null ? null : Number(String(s).replace(/,/g, '')));

/** Metacritic's own slug rules: lower case, apostrophes dropped, other symbols → "-". */
export function mcSlug(name) {
  return String(name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/&/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Slug from a Metacritic URL (old /game/<platform>/<slug> or new /game/<slug>/). */
export function slugFromUrl(url) {
  const m = String(url || '').match(/metacritic\.com\/game\/(?:[a-z0-9-]+\/)?([a-z0-9][a-z0-9-]*)\/?(?:[?#].*)?$/i);
  if (!m) return null;
  const parts = new URL(url).pathname.split('/').filter(Boolean); // ['game', ('pc',) 'slug']
  return parts[parts.length - 1] || m[1];
}

export function parseMetacritic(html) {
  let ld = null;
  for (const m of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const j = JSON.parse(m[1]);
      if (j['@type'] === 'VideoGame') { ld = j; break; }
    } catch { /* ignore broken blocks */ }
  }
  const text = html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '')
    .replace(/<[^>]+>/g, '|')
    .replace(/\s+/g, ' ')
    .replace(/(\|\s*)+/g, '|');
  const critic = text.match(/Metascore\|([^|]+)\|Based on ([\d,]+) Critic Reviews?\|(\d{1,3})\|/i);
  const user = text.match(/User score\|([^|]+)\|Based on ([\d,]+) User Ratings?\|(\d{1,2}(?:\.\d)?)\|/i);
  const released = text.match(/Released On: ?\|([A-Z][a-z]{2} \d{1,2}, \d{4})\|/);
  const metascore = num(ld?.aggregateRating?.ratingValue) ?? num(critic?.[3]);
  return {
    name: ld?.name || null,
    year: released ? Number(released[1].slice(-4)) : yearOf(ld?.datePublished),
    metascore: metascore || null,
    criticCount: num(ld?.aggregateRating?.reviewCount) ?? num(critic?.[2]),
    criticLabel: critic?.[1]?.trim() || null,
    userScore: user ? Math.round(Number(user[3]) * 10) : null, // 0-100
    userCount: user ? num(user[2]) : 0,
    userLabel: user?.[1]?.trim() || null
  };
}

async function getPage(slug) {
  const res = await limit(() =>
    fetchJson(`${BASE}${encodeURIComponent(slug)}/`, { raw: true, retries: 2, timeoutMs: 30000, headers: { Accept: 'text/html' } })
  );
  return res.text();
}

/**
 * @param {object} store
 * @param {Array<{uid:string,name:string,year:number|null,urlSlug:string|null,recent:boolean,priority:number}>} candidates
 */
export async function updateMetacritic(store, candidates, cfg = {}) {
  const log = cfg.log || console.log;
  const deadline = cfg.deadline || Infinity;
  const now = Date.now();
  store.metacritic ||= {};
  const due = candidates
    .filter((c) => {
      const r = store.metacritic[c.uid];
      if (!r) return true;
      if (!r.slug) return now - r.at > 60 * DAY;
      return now - r.at > (c.recent ? 7 : 60) * DAY;
    })
    .sort((a, b) => (store.metacritic[a.uid] ? 1 : 0) - (store.metacritic[b.uid] ? 1 : 0) || b.priority - a.priority)
    .slice(0, cfg.max ?? 300);

  let found = 0, missed = 0, requests = 0, blocked = false;
  for (const c of due) {
    if (Date.now() > deadline || blocked) break;
    const tries = [...new Set([store.metacritic[c.uid]?.slug, c.urlSlug, mcSlug(c.name)].filter(Boolean))].slice(0, 2);
    let hit = null;
    for (const slug of tries) {
      requests++;
      try {
        const p = parseMetacritic(await getPage(slug));
        const trusted = slug === c.urlSlug || slug === store.metacritic[c.uid]?.slug;
        const sameName = p.name && normTitle(p.name) === normTitle(c.name);
        const sameYear = !c.year || !p.year || Math.abs(p.year - c.year) <= 1;
        if (p.name && (trusted || (sameName && sameYear))) { hit = { slug, ...p }; break; }
      } catch (err) {
        if (err instanceof HttpError && err.status === 404) continue;
        if (err instanceof HttpError && (err.status === 403 || err.status === 429)) { blocked = true; log(`Metacritic: HTTP ${err.status}, stopping for today`); }
        break;
      }
    }
    store.metacritic[c.uid] = hit ? { ...hit, at: Date.now() } : { slug: null, at: Date.now() };
    hit ? found++ : missed++;
  }
  const all = Object.values(store.metacritic).filter((r) => r.slug);
  log(`Metacritic: ${found}/${found + missed} pages matched (${requests} requests); ${all.length} games with Metacritic data`);
  return { status: blocked ? 'partial' : 'ok', found, missed, requests };
}
