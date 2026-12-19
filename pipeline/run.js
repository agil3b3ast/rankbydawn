#!/usr/bin/env node
// Daily pipeline: refresh every source → merge → write static JSON for the site.
//
//   node pipeline/run.js                 # all sources
//   node pipeline/run.js --only=igdb,steam
//   node pipeline/run.js --no-fetch      # rebuild site data from the stored DB only
//   node pipeline/run.js --igdb-max=2000 --steam-max=50   # quick local test
//
// Env: IGDB_CLIENT_ID, IGDB_CLIENT_SECRET (required for IGDB), RAWG_API_KEY, RAWG_API_BASE,
//      STEAM_MAX_APPS (default 450), RAWG_MAX_REQUESTS (default 300),
//      GAMESTATUS_MAX_LOOKUPS (default 400), TIME_BUDGET_MIN (default 45),
//      DATA_STORE_DIR, SITE_DATA_DIR

import fs from 'node:fs';
import path from 'node:path';
import { loadStore, saveStore, STORE_DIR } from './lib/store.js';
import { updateIgdb } from './sources/igdb.js';
import { updateRawg } from './sources/rawg.js';
import { updateSteam } from './sources/steam.js';
import { updateGameStatus } from './sources/gamestatus.js';
import { updateGamePass } from './sources/gamepass.js';
import { mergeCatalog, toIndexEntry } from './merge.js';
import { computeMetrics } from './metrics.js';
import { unixToIso } from './lib/util.js';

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

function writeSite(games, store) {
  const gamesDir = path.join(SITE_DIR, 'games');
  fs.rmSync(gamesDir, { recursive: true, force: true });
  fs.mkdirSync(gamesDir, { recursive: true });

  games.sort((a, b) => (b.metrics?.engagement || 0) - (a.metrics?.engagement || 0) || a.name.localeCompare(b.name));
  for (const g of games) fs.writeFileSync(path.join(gamesDir, `${g.id}.json`), JSON.stringify(g));

  const index = games.map(toIndexEntry);
  fs.writeFileSync(path.join(SITE_DIR, 'index.json'), JSON.stringify(index));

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
  const mb = (fs.statSync(path.join(SITE_DIR, 'index.json')).size / 1048576).toFixed(1);
  log(`Site data: ${games.length} games, index.json ${mb} MB → ${SITE_DIR}`);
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
  if (want('gamepass')) await step(store, 'gamepass', () => updateGamePass(store, { log }));
  if (want('rawg'))
    await step(store, 'rawg', () =>
      updateRawg(store, {
        apiKey: env.RAWG_API_KEY,
        baseUrl: env.RAWG_API_BASE,
        maxRequests: Number(args['rawg-max'] || env.RAWG_MAX_REQUESTS || 300),
        concurrency: Number(env.RAWG_CONCURRENCY || 3),
        log
      })
    );
  if (want('gamestatus'))
    await step(store, 'gamestatus', () =>
      updateGameStatus(store, gameStatusCandidates(store), {
        maxLookups: Number(args['gamestatus-max'] ?? env.GAMESTATUS_MAX_LOOKUPS ?? 400),
        deadline: started + (deadline - started) * 0.6, // leave time for Steam
        log
      })
    );
  // Steam last: it is the slowest and stops cleanly at the time budget.
  if (want('steam'))
    await step(store, 'steam', () =>
      updateSteam(store, steamCandidates(store), { max: Number(args['steam-max'] || env.STEAM_MAX_APPS || 450), deadline, log })
    );

  const games = mergeCatalog(store);
  const m = computeMetrics(games, store);
  log(`Metrics: ${m.ranked} ranked games, ${m.withTrend} with a 7-day trend, calibrated: ${m.calibrated.join(", ") || "none"}`);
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
