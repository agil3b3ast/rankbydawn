// Persistent raw store: one gzipped JSON file holding the normalised records
// of every source plus run metadata. In CI it lives on the orphan `data`
// branch (checked out into ./data-store), so the database survives between
// daily runs without any paid database.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export const STORE_DIR = process.env.DATA_STORE_DIR || path.resolve('data-store');
const STORE_FILE = path.join(STORE_DIR, 'catalog.json.gz');
// the light catalogue of every game and the Steam review census live in a second file
const EXTRA_FILE = path.join(STORE_DIR, 'catalog-extra.json.gz');
const EXTRA_KEYS = ['igdbAll', 'igdbPlatforms', 'steamReviews', 'social', 'rawg', 'steam'];

export function emptyStore() {
  return {
    version: 2,
    meta: { runs: [], sources: {} },
    igdb: {},       // igdbId -> record
    rawg: {},       // rawgId -> record
    steam: {},      // appId  -> record
    gamestatus: {}, // slug   -> record
    gamepass: { lists: {}, products: {} },
    firstSeen: {}   // unified id -> ISO timestamp
  };
}

export function loadStore() {
  if (!fs.existsSync(STORE_FILE)) return emptyStore();
  const json = zlib.gunzipSync(fs.readFileSync(STORE_FILE)).toString('utf8');
  const extra = fs.existsSync(EXTRA_FILE) ? JSON.parse(zlib.gunzipSync(fs.readFileSync(EXTRA_FILE)).toString('utf8')) : {};
  return { ...emptyStore(), ...JSON.parse(json), ...extra };
}

export function saveStore(store) {
  fs.mkdirSync(STORE_DIR, { recursive: true });
  const main = { ...store };
  const extra = {};
  for (const k of EXTRA_KEYS) if (k in main) { extra[k] = main[k]; delete main[k]; }
  const write = (file, data) => {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, zlib.gzipSync(JSON.stringify(data), { level: 9 }));
    fs.renameSync(tmp, file);
    return fs.statSync(file).size;
  };
  return write(STORE_FILE, main) + (Object.keys(extra).length ? write(EXTRA_FILE, extra) : 0);
}
