// Aggregated critic scores (Metacritic, OpenCritic) as published on Wikidata.
//
// Wikidata is CC0 and offers a public SPARQL endpoint: one query a day returns ~20k games
// with their review-aggregator scores and number of reviews, keyed by IGDB slug (P5794)
// and Steam app id (P1733). This replaces scraping the aggregators' own pages, which their
// terms forbid, and fills the gap for console exclusives (Nintendo, PlayStation) that
// Steam and RAWG know little about.

import { fetchJson } from '../lib/http.js';

const ENDPOINT = 'https://query.wikidata.org/sparql';
const METACRITIC = 'Q150248';
const OPENCRITIC = 'Q21039459';

const QUERY = `SELECT ?item ?igdb ?steam ?score ?by ?n WHERE {
  VALUES ?by { wd:${METACRITIC} wd:${OPENCRITIC} }
  ?item p:P444 ?st . ?st ps:P444 ?score ; pq:P447 ?by .
  OPTIONAL { ?st pq:P7887 ?n }
  OPTIONAL { ?item wdt:P5794 ?igdb }
  OPTIONAL { ?item wdt:P1733 ?steam }
}`;

const qid = (uri) => (uri || '').split('/').pop();

/** "87/100" → 87, "96%" → { pct: 96 }; anything else (e.g. "8.5/10") → null */
export function parseScore(text) {
  const s = String(text || '').trim();
  let m = s.match(/^(\d{1,3}(?:\.\d+)?)\s*\/\s*100$/);
  if (m) return { score: Math.round(Number(m[1])) };
  m = s.match(/^(\d{1,3}(?:\.\d+)?)\s*%$/);
  if (m) return { pct: Math.round(Number(m[1])) };
  return null;
}

/** SPARQL rows → { [qid]: { igdb:[slugs], steam:[ids], mc:{score,n}, oc:{score,n,pct,pctN} } } */
export function collectScores(rows) {
  const items = {};
  for (const r of rows) {
    const id = qid(r.item?.value);
    const parsed = parseScore(r.score?.value);
    if (!id || !parsed) continue;
    const it = (items[id] ||= { igdb: [], steam: [] });
    if (r.igdb?.value && !it.igdb.includes(r.igdb.value)) it.igdb.push(r.igdb.value);
    if (r.steam?.value && /^\d+$/.test(r.steam.value) && !it.steam.includes(r.steam.value)) it.steam.push(r.steam.value);
    const n = Math.round(Number(r.n?.value)) || 0;
    const by = qid(r.by?.value);
    if (by === METACRITIC && parsed.score != null) {
      // one statement per platform: keep the one with the most reviews
      if (!it.mc || n > it.mc.n) it.mc = { score: parsed.score, n };
    } else if (by === OPENCRITIC) {
      it.oc ||= {};
      if (parsed.score != null && (it.oc.score == null || n > it.oc.n)) Object.assign(it.oc, { score: parsed.score, n });
      if (parsed.pct != null && (it.oc.pct == null || n > (it.oc.pctN || 0))) Object.assign(it.oc, { pct: parsed.pct, pctN: n });
    }
  }
  return items;
}

export async function updateWikidata(store, { log = console.log } = {}) {
  const url = `${ENDPOINT}?format=json&query=${encodeURIComponent(QUERY)}`;
  const json = await fetchJson(url, { headers: { Accept: 'application/sparql-results+json' }, timeoutMs: 120_000 });
  const items = collectScores(json?.results?.bindings || []);
  const byIgdb = {};
  const bySteam = {};
  for (const [id, it] of Object.entries(items)) {
    const rec = { qid: id, mc: it.mc || null, oc: it.oc || null };
    for (const s of it.igdb) byIgdb[s] = rec;
    for (const s of it.steam) bySteam[s] ||= rec;
  }
  store.wikidata = { fetchedAt: new Date().toISOString(), byIgdb, bySteam };
  const count = Object.keys(items).length;
  log(`Wikidata: ${count} games with aggregator scores (${Object.keys(byIgdb).length} by IGDB slug, ${Object.keys(bySteam).length} by Steam id)`);
  return { status: count > 1000 ? 'ok' : 'partial', games: count };
}
