// Filtering and sorting over the in-memory index.

/** Ranking score computed by the pipeline (Bayesian, so 3 votes × 100 don't top the charts). */
export const rankScoreOf = (g) => g.rankScore ?? 0;

const fold = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Pre-computes the folded name once per game (search runs on every keystroke). */
const folded = new WeakMap();
const nameOf = (g) => {
  let v = folded.get(g);
  if (v === undefined) folded.set(g, (v = fold(g.name)));
  return v;
};

/** Games enough people know about: ranked, reviewed, followed, trending, on Game Pass or AAA. */
export const isNotable = (g) =>
  !!(g.rank || g.rating.count >= 25 || g.hype >= 3 || (g.hypeIdx ?? 0) >= 50 || (g.hot ?? 0) >= 70 || g.gamePass?.length || g.isAAA);

/** Platform families for the "My platforms" preference. */
export const PLATFORM_FAMILIES = {
  PC: (p) => p === 'PC' || p === 'Mac' || p === 'Linux' || p === 'Steam Deck',
  PlayStation: (p) => /PlayStation|^PS/.test(p),
  Xbox: (p) => /Xbox/.test(p),
  Switch: (p) => /Switch/.test(p),
  Mobile: (p) => p === 'iOS' || p === 'Android'
};
export const onMyPlatforms = (g, mine) =>
  !mine?.length || mine.some((f) => (f === 'Game Pass' ? g.gamePass?.length : g.platforms.some(PLATFORM_FAMILIES[f] || (() => false))));

/** Today's lowest price in euro (Italian Steam store or Xbox Store), 0 when free, null when unknown. */
export function priceOf(g) {
  if (g.price === 'Free' || g.f2p) return 0;
  return g.eur != null ? g.eur / 100 : null;
}
/** Discount shown on the card: the euro store's when we have a euro price, else Steam US. */
export const saleOf = (g) => (g.eur != null ? g.eurCut || 0 : g.discount || 0);
export const fmtEur = (cents) => `€${(cents / 100).toFixed(2)}`;
export const isFree = (g) => priceOf(g) === 0;

/**
 * "Worth playing right now", for free games: how active it is now (hot is a percentile,
 * so it saturates near 100 for every big game), how many people play/rate it (log scale:
 * 10M → 100, 100k → 71, 4k → 51; popularity percentile for games not on Steam), Steam's most-played chart, and how good it is.
 */
export function playInterest(g) {
  let reach = Math.min(100, (Math.log10(1 + (g.popularity || 0)) / 7) * 100);
  // not sold on Steam (Fortnite, LoL…): review counts miss most players, so use the
  // cross-platform popularity percentile instead
  if (!g.price && g.pop != null) reach = Math.max(reach, g.pop - 5);
  // Steam's most-played chart, or IGDB's most-played across platforms (Fortnite, LoL…)
  const chart = Math.max(g.chart ? 10 * (1 - Math.min(g.chart, 100) / 100) : 0, g.playing ? 10 * (1 - Math.min(g.playing, 100) / 100) : 0);
  return 0.3 * (g.hot ?? 0) + 0.35 * reach + 0.35 * (g.rating.score || 55) + chart;
}

/** Price bands of the list filter: [label, min (inclusive), max (exclusive)]. */
export const PRICE_BANDS = {
  free: ['Free', 0, 0.001],
  u5: ['Under €5', 0.001, 5],
  '5-15': ['€5 – €15', 5, 15],
  '15-30': ['€15 – €30', 15, 30],
  '30-60': ['€30 – €60', 30, 60],
  '60+': ['€60 and more', 60, Infinity]
};
const inBand = (g, band) => {
  const b = PRICE_BANDS[band];
  const p = priceOf(g);
  return !b || (p != null && p >= b[1] && p < b[2]);
};

export function filterGames(games, filter, searchQuery = '') {
  const words = fold(searchQuery).split(/\s+/).filter(Boolean);
  return games.filter((game) => {
    if (words.length) {
      const name = nameOf(game);
      if (!words.every((w) => name.includes(w))) return false;
    }
    if (filter.platform && !game.platforms.includes(filter.platform)) return false;
    if (filter.genre && !game.genres.includes(filter.genre)) return false;
    if (filter.tier && game.tier !== filter.tier) return false;
    if (filter.notable && !isNotable(game)) return false;
    if (game.adult && !filter.adult) return false;
    if (filter.gamePass && !(game.gamePass || []).some((l) => l !== 'leavingSoon')) return false;
    if (filter.minScore && (game.rating.score < filter.minScore || (game.conf || 0) < 40)) return false;
    if (filter.crack && (game.crack || 'unknown') !== filter.crack && !(filter.crack === 'protected' && game.denuvo)) return false;
    if (filter.year && !(game.releaseDate || '').startsWith(filter.year)) return false;
    if (filter.onSale && !(saleOf(game) > 0)) return false;
    if (filter.price && !inBand(game, filter.price)) return false;
    return true;
  });
}

// Vague dates sort after the exact dates of the same period:
// "March 2027" after 31 March, "Q1 2027" after March, "2027" after December.
const VAGUE = { day: 0, month: 1, quarter: 2, year: 3 };
// ascending (upcoming): a vague period counts from its end; descending (released): from its start
const dateKey = (g, asc) => (g.releaseDatePrecision === 'month' && asc ? g.releaseDate.slice(0, 8) + '31' : g.releaseDate);
const cmpDate = (a, b, asc = true) => {
  // TBA (empty date) always sorts last in ascending order
  if (!a.releaseDate && !b.releaseDate) return 0;
  if (!a.releaseDate) return 1;
  if (!b.releaseDate) return -1;
  const ka = dateKey(a, asc);
  const kb = dateKey(b, asc);
  // same key: exact dates before vague ones, in both directions
  return ka < kb ? -1 : ka > kb ? 1 : ((VAGUE[a.releaseDatePrecision] || 0) - (VAGUE[b.releaseDatePrecision] || 0)) * (asc ? 1 : -1);
};

export const SORTS = {
  relevance: 'Best match',
  releaseDate: 'Release date',
  score: 'Best rated',
  trend: 'Trending now',
  popularity: 'Most popular',
  hype: 'Most anticipated',
  critic: 'Critics’ favourites',
  user: 'Players’ favourites',
  deal: 'Best deals',
  price: 'Price (low to high)',
  priceHigh: 'Price (high to low)',
  name: 'Name (A–Z)'
};

export function sortGames(games, sortField, dir = 'desc') {
  const sign = dir === 'asc' ? 1 : -1;
  const by = {
    name: (a, b) => a.name.localeCompare(b.name),
    releaseDate: (a, b) => cmpDate(a, b, sign > 0) * sign || b.popularity - a.popularity,
    score: (a, b) => rankScoreOf(b) - rankScoreOf(a) || (a.rank || 1e9) - (b.rank || 1e9),
    critic: (a, b) => (b.rating.critic ?? -1) - (a.rating.critic ?? -1) || rankScoreOf(b) - rankScoreOf(a),
    user: (a, b) => (b.rating.user ?? -1) - (a.rating.user ?? -1) || b.rating.count - a.rating.count,
    popularity: (a, b) => b.popularity - a.popularity,
    trend: (a, b) => (b.trend ?? -1) - (a.trend ?? -1) || b.popularity - a.popularity,
    hype: (a, b) => (b.hypeIdx ?? -1) - (a.hypeIdx ?? -1) || b.hype - a.hype,
    // unknown prices last; same price: best ranked first
    price: (a, b) => (priceOf(a) ?? 1e9) - (priceOf(b) ?? 1e9) || rankScoreOf(b) - rankScoreOf(a),
    priceHigh: (a, b) => (priceOf(b) ?? -1) - (priceOf(a) ?? -1) || rankScoreOf(b) - rankScoreOf(a),
    deal: (a, b) => (b.discount || 0) * (b.rating.score || 50) - (a.discount || 0) * (a.rating.score || 50)
  }[sortField];
  return by ? [...games].sort(by) : games;
}
