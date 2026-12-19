// Static data layer: everything is pre-built JSON served next to the app,
// so the site needs no backend and can be hosted for free.

const BASE = `${import.meta.env.BASE_URL}data/`;

async function getJson(path) {
  const res = await fetch(BASE + path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

export const loadIndex = () => getJson('index.json');
export const loadMeta = () => getJson('meta.json');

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
  opencritic: 'OpenCritic'
};

export const GAMEPASS_LABELS = {
  console: 'Game Pass (console)',
  pc: 'PC Game Pass',
  eaPlay: 'EA Play',
  comingSoon: 'Coming to Game Pass',
  recentlyAdded: 'New on Game Pass',
  leavingSoon: 'Leaving Game Pass'
};

export const CRACK_LABELS = {
  cracked: { icon: '🔓', label: 'Cracked', className: 'crack-cracked' },
  uncracked: { icon: '🔒', label: 'Not cracked', className: 'crack-uncracked' },
  'drm-free': { icon: '🕊', label: 'DRM-free', className: 'crack-free' },
  unreleased: { icon: '⏳', label: 'Not released', className: 'crack-unreleased' },
  unknown: { icon: '❔', label: 'No data', className: 'crack-unknown' },
  'n/a': { icon: '🎮', label: 'No PC version', className: 'crack-unknown' }
};
