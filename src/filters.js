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

export function filterGames(games, filter, searchQuery = '') {
  const words = fold(searchQuery).split(/\s+/).filter(Boolean);
  return games.filter((game) => {
    if (words.length) {
      const name = nameOf(game);
      if (!words.every((w) => name.includes(w))) return false;
    }
    if (filter.platform && !game.platforms.includes(filter.platform)) return false;
    if (filter.genre && !game.genres.includes(filter.genre)) return false;
    if (filter.dataSource && !game.sources.includes(filter.dataSource)) return false;
    if (filter.gamePass && !(game.gamePass || []).some((l) => l !== 'leavingSoon')) return false;
    if (filter.minScore && (game.rating.score < filter.minScore || (game.conf || 0) < 30)) return false;
    if (filter.crack && (game.crack || 'unknown') !== filter.crack) return false;
    if (filter.year && !(game.releaseDate || '').startsWith(filter.year)) return false;
    if (filter.onSale && !(game.discount > 0)) return false;
    return true;
  });
}

const cmpDate = (a, b) => {
  // TBA (empty date) always sorts last in ascending order
  if (!a.releaseDate && !b.releaseDate) return 0;
  if (!a.releaseDate) return 1;
  if (!b.releaseDate) return -1;
  return a.releaseDate < b.releaseDate ? -1 : a.releaseDate > b.releaseDate ? 1 : 0;
};

export const SORTS = {
  releaseDate: 'Release date',
  score: 'GameHub Score',
  popularity: 'Popularity',
  trend: 'Trending',
  hype: 'Hype',
  critic: 'Critic score',
  user: 'Player score',
  value: 'Value for money',
  deal: 'Best deals',
  name: 'Name'
};

export function sortGames(games, sortField, dir = 'desc') {
  const sign = dir === 'asc' ? 1 : -1;
  const by = {
    name: (a, b) => a.name.localeCompare(b.name) * sign,
    releaseDate: (a, b) => cmpDate(a, b) * sign || b.popularity - a.popularity,
    score: (a, b) => rankScoreOf(b) - rankScoreOf(a),
    critic: (a, b) => (b.rating.critic ?? -1) - (a.rating.critic ?? -1) || rankScoreOf(b) - rankScoreOf(a),
    user: (a, b) => (b.rating.user ?? -1) - (a.rating.user ?? -1) || b.rating.count - a.rating.count,
    popularity: (a, b) => b.popularity - a.popularity,
    trend: (a, b) => (b.trend ?? -1) - (a.trend ?? -1) || b.popularity - a.popularity,
    hype: (a, b) => (b.hypeIdx ?? -1) - (a.hypeIdx ?? -1) || b.hype - a.hype,
    value: (a, b) => (b.value ?? -1) - (a.value ?? -1),
    deal: (a, b) => (b.discount || 0) * (b.rating.score || 50) - (a.discount || 0) * (a.rating.score || 50)
  }[sortField];
  return by ? [...games].sort(by) : games;
}
