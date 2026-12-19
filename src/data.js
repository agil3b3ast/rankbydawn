// Static data layer: everything is pre-built JSON served next to the app,
// so the site needs no backend and can be hosted for free.

const BASE = `${import.meta.env.BASE_URL}data/`;

async function getJson(path) {
  // default cache mode: reuses the <link rel=preload> responses; the server sends no-cache
  // for data files, so the browser still revalidates them on every visit
  const res = await fetch(BASE + path);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

// index.json is packed by pipeline/merge.js packIndex(); expand it back into
// plain entries ({ id, name, releaseDate, rating: { score, ... }, ... }).
const LONG_KEYS = {
  h: 'hype', po: 'popularity', rs: 'rankScore', cf: 'conf', pp: 'pop', hi: 'hypeIdx', t: 'trend', ho: 'hot',
  ch: 'chart', r: 'rank', k: 'crack', dv: 'denuvo', pr: 'price', dc: 'discount', gp: 'gamePass', a: 'isAAA', tr: 'tier', x: 'adult', ea: 'earlyAccess', rm: 'remake', f: 'f2p', wf: 'wentFree', pl: 'playing', e: 'eur', ex: 'eurXbox', ec: 'eurCut'
};
const PRECISION = { m: 'month', q: 'quarter', y: 'year', t: 'tba' };

export function expandImage(im) {
  if (!im) return null;
  if (im.startsWith('i:')) return `https://images.igdb.com/igdb/image/upload/${im.slice(2)}.jpg`;
  if (im.startsWith('r:')) return `https://media.rawg.io/media/${im.slice(2)}`;
  return im;
}

export function unpackIndex(data) {
  if (Array.isArray(data)) return data; // older, unpacked format
  const { p = [], g = [] } = data.dict || {};
  return data.games.map((o) => {
    const e = {
      id: typeof o.i === 'number' ? `igdb-${o.i}` : o.i,
      name: o.n,
      releaseDate: o.d || '',
      releaseDatePrecision: PRECISION[o.dp] || 'day',
      platforms: (o.p || []).map((i) => p[i]),
      genres: (o.g || []).map((i) => g[i]),
      rating: { score: o.s || 0, count: o.c || 0 },
      hype: 0,
      popularity: 0,
      image: expandImage(o.im)
    };
    if (o.cr != null) e.rating.critic = o.cr;
    if (o.u != null) e.rating.user = o.u;
    for (const k in LONG_KEYS) if (o[k] != null) e[LONG_KEYS[k]] = o[k];
    return e;
  });
}

export const loadIndex = () => getJson('index.json').then(unpackIndex);
export const loadTopIndex = () => getJson('index-top.json').then(unpackIndex);
export const loadMeta = () => getJson('meta.json');
export const loadFree = () => getJson('free.json');

const detailCache = new Map();
export function loadGame(id) {
  if (!detailCache.has(id)) {
    detailCache.set(id, getJson(`games/${encodeURIComponent(id)}.json`).catch((err) => {
      detailCache.delete(id);
      throw err;
    }));
  }
  return detailCache.get(id);
}

export const todayIso = () => new Date().toISOString().slice(0, 10);
export const isUpcoming = (g, today = todayIso()) => !g.releaseDate || g.releaseDate > today;

export const SOURCE_LABELS = {
  igdb: 'IGDB',
  rawg: 'RAWG',
  steam: 'Steam',
  gamestatus: 'GameStatus',
  gamepass: 'Game Pass',
  metacritic: 'Metacritic',
  opencritic: 'OpenCritic',
  wikidata: 'Wikidata'
};

export const GAMEPASS_LABELS = {
  console: 'Game Pass (console)',
  pc: 'PC Game Pass',
  eaPlay: 'EA Play',
  comingSoon: 'Coming to Game Pass',
  recentlyAdded: 'New on Game Pass',
  leavingSoon: 'Leaving Game Pass'
};

// DRM & protection status (PC). Factual wording: we report, we never promote circumvention.
export const CRACK_LABELS = {
  cracked: { label: 'DRM bypassed', short: 'Bypassed', className: 'crack-cracked', hint: 'Public reports say the protection has been circumvented' },
  uncracked: { label: 'DRM intact', short: 'Intact', className: 'crack-uncracked', hint: 'Tracked by GameStatus: protection not circumvented so far' },
  protected: { label: 'Denuvo', short: 'Denuvo', className: 'crack-protected', hint: 'Ships with Denuvo anti-tamper' },
  'weak-drm': { label: 'Steam DRM only', short: 'Steam DRM', className: 'crack-weak', hint: 'Only Steam’s own DRM, no third-party protection declared' },
  'drm-free': { label: 'DRM-free', short: 'DRM-free', className: 'crack-drm-free', hint: 'Sold DRM-free on GOG' },
  online: { label: 'Free-to-play / online', short: 'F2P', className: 'crack-online', hint: 'Free to play or online-only: no purchase to protect' },
  unreleased: { label: 'Not released', short: 'Soon', className: 'crack-unreleased', hint: 'Not out yet on PC' },
  unknown: { label: 'No data', short: 'No data', className: 'crack-unknown', hint: 'Not tracked by our sources yet' },
  'n/a': { label: 'No PC version', short: 'Console', className: 'crack-unknown', hint: 'Console-only' }
};

// Search-only catalogue: every other game IGDB knows (no ratings yet), never shown in lists.
let searchNames = null;
export function loadSearchNames() {
  searchNames ||= getJson('search/names.json').catch((err) => {
    searchNames = null;
    throw err;
  });
  return searchNames;
}
const shardCache = new Map();
export function loadSearchShard(n) {
  if (!shardCache.has(n)) shardCache.set(n, getJson(`search/${n}.json`).catch(() => ({})));
  return shardCache.get(n);
}
