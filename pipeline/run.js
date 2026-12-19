#!/usr/bin/env node
// Daily pipeline: refresh every source → merge → write static JSON for the site.
//
//   node pipeline/run.js                 # all sources
//   node pipeline/run.js --only=igdb,steam
//   node pipeline/run.js --no-fetch      # rebuild site data from the stored DB only
//   node pipeline/run.js --igdb-max=2000 --steam-max=50   # quick local test
//
// Env: IGDB_CLIENT_ID, IGDB_CLIENT_SECRET (required for IGDB), RAWG_API_KEY, RAWG_API_BASE,
//      STEAM_MAX_APPS (default 450), RAWG_MAX_REQUESTS (default 3000), RAWG_CONCURRENCY (6),
//      GAMESTATUS_MAX_LOOKUPS (default 400), METACRITIC_MAX (default 400),
//      OPENCRITIC_PAGES (default 60), TIME_BUDGET_MIN (default 45),
//      DATA_STORE_DIR, SITE_DATA_DIR

import fs from 'node:fs';
import path from 'node:path';
import { loadStore, saveStore, STORE_DIR } from './lib/store.js';
import { updateIgdb } from './sources/igdb.js';
import { updateRawg } from './sources/rawg.js';
import { updateSteam } from './sources/steam.js';
import { updateGameStatus } from './sources/gamestatus.js';
import { updateGamePass } from './sources/gamepass.js';
import { updateMetacritic, slugFromUrl } from './sources/metacritic.js';
import { updateOpenCritic } from './sources/opencritic.js';
import { updatePopularity } from './sources/popularity.js';
import { updateFreeGames } from './sources/freegames.js';
import { updateWikidata } from './sources/wikidata.js';
import { updateXboxPrices } from './sources/xboxprices.js';
import { mergeCatalog, toIndexEntry, packIndex } from './merge.js';
import { computeMetrics } from './metrics.js';
import { unixToIso, normTitle } from './lib/util.js';

// --- tiny .env loader for local runs (CI uses real env vars) ---
if (fs.existsSync('.env')) {
  for (const line of fs.readFileSync('.env', 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? true];
  })
);
const env = process.env;
const only = args.only ? new Set(String(args.only).split(',')) : null;
const want = (s) => !args['no-fetch'] && (!only || only.has(s));
const SITE_DIR = path.resolve(env.SITE_DATA_DIR || 'public/data');
const started = Date.now();
const deadline = started + Number(env.TIME_BUDGET_MIN || 45) * 60000;
const log = (...m) => console.log(`[${((Date.now() - started) / 1000).toFixed(0).padStart(4)}s]`, ...m);

async function step(store, name, fn) {
  const t = Date.now();
  let result;
  try {
    result = await fn();
  } catch (err) {
    log(`${name}: FAILED — ${err.message}`);
    result = { status: 'failed', error: err.message };
  }
  const prev = store.meta.sources[name] || {};
  store.meta.sources[name] = {
    ...result,
    lastRun: new Date().toISOString(),
    lastSuccess: ['ok', 'partial'].includes(result.status) ? new Date().toISOString() : prev.lastSuccess || null,
    seconds: Math.round((Date.now() - t) / 1000)
  };
  return result;
}

function steamCandidates(store) {
  // Every Steam app we know about, prioritised by how interesting the game is.
  const seen = new Map();
  for (const g of Object.values(store.igdb)) {
    if (!g.steamId) continue;
    const release = g.first ? unixToIso(g.first) : '';
    const soon = g.first ? Math.abs(Date.now() / 1000 - g.first) < 90 * 86400 : false;
    seen.set(g.steamId, { steamId: g.steamId, releaseDate: release, priority: (g.ratingCount || 0) + (g.hypes || 0) * 10 + (soon ? 500 : 0) });
  }
  for (const g of Object.values(store.gamestatus)) {
    if (g.steamId && !seen.has(g.steamId))
      seen.set(g.steamId, { steamId: g.steamId, releaseDate: g.releaseDate || '', priority: g.isAAA ? 800 : 100 });
  }
  return [...seen.values()];
}

function gameStatusCandidates(store) {
  // PC games of the catalog, most interesting first
  const now = Date.now() / 1000;
  return Object.values(store.igdb)
    .filter((g) => g.platforms?.includes('PC') && (g.first || g.hypes > 0))
    .map((g) => ({
      uid: `igdb-${g.id}`,
      name: g.name,
      slug: g.slug,
      steamId: g.steamId || null,
      released: !!g.first && g.first <= now,
      priority: (g.ratingCount || 0) + (g.hypes || 0) * 10 + (g.first && Math.abs(now - g.first) < 120 * 86400 ? 400 : 0)
    }));
}

function metacriticCandidates(games) {
  // every game with some audience, most followed first; recent ones re-checked weekly
  const today = Date.now();
  return games
    .filter((g) => g.releaseDate && g.releaseDatePrecision === 'day' && Date.parse(g.releaseDate) <= today && g.metrics?.engagement > 0)
    .map((g) => {
      const age = (today - Date.parse(g.releaseDate)) / 86400000;
      return {
        uid: g.id,
        name: g.name,
        year: Number(g.releaseDate.slice(0, 4)),
        urlSlug: slugFromUrl(g.links?.metacritic),
        recent: age < 120,
        // attention across platforms (not only Steam reviews, or console games never get their turn),
        // boosted for recent games and for games we have no critic score for yet
        priority: ((g.metrics.hot || 0) * 10 + (g.metrics.popularity || 0) * 5 + Math.log10(1 + g.metrics.engagement)) *
          (age < 120 ? 3 : 1) * (g.signals?.metacritic == null ? 3 : 1)
      };
    });
}

const TOP_INDEX_SIZE = 1200;
const isoIn = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
/** Candidates for the home page sections (src/FeaturedPage.jsx), so it can render from the small index. */
function inHomeIndex(e, deals) {
  const today = isoIn(0);
  const out = e.releaseDate && e.releaseDate <= today;
  if ((e.trend ?? 0) >= 97 || (e.hot ?? 0) >= 97 || e.chart) return true; // trending, most played
  if (!out) return (e.hypeIdx ?? 0) >= 92 || (e.releaseDate && e.releaseDate <= isoIn(15) && ((e.hypeIdx ?? 0) >= 50 || e.hype >= 3));
  if (e.releaseDate >= isoIn(-31) && ((e.hot ?? 0) >= 60 || e.rating.count >= 50)) return true; // new releases
  if (e.rank && e.rank <= 800) return true; // best of the year / all time
  if (e.rank && e.rating.score >= 85 && (e.pop ?? 100) < 60) return true; // hidden gems
  if (deals.has(e.id)) return true; // great games on sale
  return (e.gamePass || []).some((l) => l === 'recentlyAdded' || l === 'comingSoon');
}

/** data/free.json: today's giveaways, linked to catalog games when the title matches. */
function writeFreeGames(games, store) {
  const byTitle = new Map();
  // games are sorted by engagement, so the best-known game wins a shared title
  for (const g of games) {
    const k = normTitle(g.name);
    if (k && !byTitle.has(k)) byTitle.set(k, g.id);
  }
  const link = (o) => ({ ...o, gameId: byTitle.get(normTitle(o.title)) || null });
  const fg = store.freegames || {};
  const free = {
    generatedAt: fg.fetchedAt || null,
    giveaways: (fg.giveaways || []).map(link),
    epic: (fg.epic || []).map(link)
  };
  fs.writeFileSync(path.join(SITE_DIR, 'free.json'), JSON.stringify(free));
}

function writeSite(games, store) {
  const gamesDir = path.join(SITE_DIR, 'games');
  fs.rmSync(gamesDir, { recursive: true, force: true });
  fs.mkdirSync(gamesDir, { recursive: true });

  games.sort((a, b) => (b.metrics?.engagement || 0) - (a.metrics?.engagement || 0) || a.name.localeCompare(b.name));
  for (const g of games) fs.writeFileSync(path.join(gamesDir, `${g.id}.json`), JSON.stringify(g));

  const index = games.map(toIndexEntry);
  fs.writeFileSync(path.join(SITE_DIR, 'index.json'), JSON.stringify(packIndex(index)));
  // A small first-paint index: the games people are most likely to look for.
  // The browser shows these at once and swaps in the full catalogue when it arrives.
  const deals = new Set(
    index.filter((e) => e.discount >= 25 && e.rank && e.rating.score >= 75)
      .sort((a, b) => b.discount * b.rating.score - a.discount * a.rating.score)
      .slice(0, 150)
      .map((e) => e.id)
  );
  const top = index.filter((e, i) => i < TOP_INDEX_SIZE || inHomeIndex(e, deals));
  fs.writeFileSync(path.join(SITE_DIR, 'index-top.json'), JSON.stringify(packIndex(top)));

  writeFreeGames(games, store);

  const bySource = {};
  for (const g of games) for (const s of g.metadata.dataSources) bySource[s] = (bySource[s] || 0) + 1;
  const today = new Date().toISOString().slice(0, 10);
  const meta = {
    generatedAt: new Date().toISOString(),
    totalGames: games.length,
    upcoming: games.filter((g) => !g.releaseDate || g.releaseDate > today).length,
    released: games.filter((g) => g.releaseDate && g.releaseDate <= today).length,
    platforms: [...new Set(games.flatMap((g) => g.platforms))].length,
    ranked: games.filter((g) => g.metrics?.rank).length,
    crack: games.reduce((acc, g) => ((acc[g.crack.status] = (acc[g.crack.status] || 0) + 1), acc), {}),
    bySource,
    sources: Object.fromEntries(
      Object.entries(store.meta.sources).map(([k, v]) => [k, { status: v.status, lastSuccess: v.lastSuccess, lastRun: v.lastRun }])
    )
  };
  fs.writeFileSync(path.join(SITE_DIR, 'meta.json'), JSON.stringify(meta, null, 2));
  const mb = (f) => (fs.statSync(path.join(SITE_DIR, f)).size / 1048576).toFixed(1);
  log(`Site data: ${games.length} games, index.json ${mb('index.json')} MB, index-top.json ${top.length} games ${mb('index-top.json')} MB → ${SITE_DIR}`);
  return meta;
}

async function main() {
  const store = loadStore();
  log(`Store loaded from ${STORE_DIR}: igdb=${Object.keys(store.igdb).length} rawg=${Object.keys(store.rawg).length} steam=${Object.keys(store.steam).length} gamestatus=${Object.keys(store.gamestatus).length}`);

  if (want('igdb'))
    await step(store, 'igdb', () =>
      updateIgdb(store, {
        clientId: env.IGDB_CLIENT_ID || env.CLIENT_ID,
        clientSecret: env.IGDB_CLIENT_SECRET || env.CLIENT_SECRET,
        max: args['igdb-max'] ? Number(args['igdb-max']) : undefined,
        log
      })
    );
  if (want('popularity'))
    await step(store, 'popularity', () =>
      updatePopularity(store, { clientId: env.IGDB_CLIENT_ID || env.CLIENT_ID, clientSecret: env.IGDB_CLIENT_SECRET || env.CLIENT_SECRET, log })
    );
  if (want('freegames')) await step(store, 'freegames', () => updateFreeGames(store, { log }));
  if (want('wikidata')) await step(store, 'wikidata', () => updateWikidata(store, { log }));
  if (want('gamepass')) await step(store, 'gamepass', () => updateGamePass(store, { log }));
  if (want('rawg'))
    await step(store, 'rawg', () =>
      updateRawg(store, {
        apiKey: env.RAWG_API_KEY,
        baseUrl: env.RAWG_API_BASE,
        maxRequests: Number(args['rawg-max'] || env.RAWG_MAX_REQUESTS || 3000),
        concurrency: Number(env.RAWG_CONCURRENCY || 6),
        log
      })
    );
  // Metacritic / OpenCritic pages: off unless CRITIC_SCRAPING=1 (their terms forbid scraping)
  const scrapeCritics = env.CRITIC_SCRAPING === '1';
  if (want('opencritic') && scrapeCritics)
    await step(store, 'opencritic', () =>
      updateOpenCritic(store, { archivePages: Number(args['opencritic-pages'] ?? env.OPENCRITIC_PAGES ?? 60), deadline: started + (deadline - started) * 0.3, log })
    );
  if (want('gamestatus'))
    await step(store, 'gamestatus', () =>
      updateGameStatus(store, gameStatusCandidates(store), {
        maxLookups: Number(args['gamestatus-max'] ?? env.GAMESTATUS_MAX_LOOKUPS ?? 400),
        deadline: started + (deadline - started) * 0.5, // leave time for Metacritic and Steam
        log
      })
    );
  if (want('metacritic') && scrapeCritics) {
    // a first merge tells which games matter and their known Metacritic URLs
    const prelim = mergeCatalog(store);
    computeMetrics(prelim, { history: structuredClone(store.history || {}), popularity: store.popularity });
    await step(store, 'metacritic', () =>
      updateMetacritic(store, metacriticCandidates(prelim), {
        max: Number(args['metacritic-max'] ?? env.METACRITIC_MAX ?? 400),
        deadline: started + (deadline - started) * 0.75,
        log
      })
    );
  }
  if (want('xboxprices')) {
    const msIds = [
      ...Object.values(store.igdb).map((g) => g.msIds?.[0]),
      ...Object.values(store.gamepass?.lists || {}).flat()
    ].filter(Boolean);
    await step(store, 'xboxprices', () => updateXboxPrices(store, msIds, { deadline: started + (deadline - started) * 0.8, log }));
  }
  // Steam last: it is the slowest and stops cleanly at the time budget.
  if (want('steam'))
    await step(store, 'steam', () =>
      updateSteam(store, steamCandidates(store), { max: Number(args['steam-max'] || env.STEAM_MAX_APPS || 450), deadline, log })
    );

  const games = mergeCatalog(store);
  const m = computeMetrics(games, store);
  log(`Metrics: ${m.ranked} ranked games, ${m.withTrend} with a trend`);
  store.meta.runs = [...(store.meta.runs || []), { at: new Date().toISOString(), games: games.length }].slice(-60);
  const size = saveStore(store);
  log(`Store saved (${(size / 1048576).toFixed(1)} MB gz)`);
  writeSite(games, store);

  const failed = Object.entries(store.meta.sources).filter(([k, v]) => want(k) && v.status === 'failed');
  if (failed.length) log(`Sources with errors: ${failed.map(([k]) => k).join(', ')}`);
  // Fail the CI job only if nothing usable was produced.
  if (!games.length) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
