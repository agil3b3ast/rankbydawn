// Persistent raw store: one gzipped JSON file holding the normalised records
// of every source plus run metadata. In CI it lives on the orphan `data`
// branch (checked out into ./data-store), so the database survives between
// daily runs without any paid database.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export const STORE_DIR = process.env.DATA_STORE_DIR || path.resolve('data-store');
const STORE_FILE = path.join(STORE_DIR, 'catalog.json.gz');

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
  return { ...emptyStore(), ...JSON.parse(json) };
}

export function saveStore(store) {
  fs.mkdirSync(STORE_DIR, { recursive: true });
  const tmp = STORE_FILE + '.tmp';
  fs.writeFileSync(tmp, zlib.gzipSync(JSON.stringify(store), { level: 9 }));
  fs.renameSync(tmp, STORE_FILE);
  return fs.statSync(STORE_FILE).size;
}
