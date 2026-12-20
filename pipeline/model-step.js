// Optional workflow step: runs a ranking module kept outside this repository on the stored
// catalogue, after the site data are written, so it can never block or change the public build.
//   MODEL_DIR        folder with the module's index.js (read-only checkout)
//   MODEL_STATE_DIR  folder where the module keeps its own history and reports
// The log says only whether it ran; any error detail stays in MODEL_STATE_DIR.

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadStore } from './lib/store.js';
import { mergeCatalog } from './merge.js';
import { computeMetrics } from './metrics.js';

const dir = process.env.MODEL_DIR && path.resolve(process.env.MODEL_DIR);
const state = path.resolve(process.env.MODEL_STATE_DIR || dir || '.');

if (!dir || !fs.existsSync(path.join(dir, 'index.js'))) {
  console.log('Ranking module: not configured');
  process.exit(0);
}
try {
  const store = loadStore();
  const games = mergeCatalog(store);
  computeMetrics(games, store);
  const mod = await import(pathToFileURL(path.join(dir, 'index.js')).href);
  await mod.runModel({ games, mode: 'shadow', log: () => {}, dir: state });
  console.log('Ranking module: ok');
} catch (err) {
  try {
    fs.mkdirSync(path.join(state, 'reports'), { recursive: true });
    fs.writeFileSync(path.join(state, 'reports', `error-${new Date().toISOString().slice(0, 10)}.txt`), String(err?.stack || err));
  } catch {
    // nothing else to do: the public build is already done
  }
  console.log('Ranking module: failed (details kept privately)');
}
