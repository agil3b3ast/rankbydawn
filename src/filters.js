// Filtering and sorting over the in-memory index.

/** Rating shrunk towards 70 when there are few votes, so 3 × 100/100 doesn't top the charts. */
export const weightedScore = (g, prior = 70, m = 150) =>
  (g.rating.score * g.rating.count + prior * m) / (g.rating.count + m);

const fold = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function filterGames(games, filter, searchQuery = '') {
  const words = fold(searchQuery).split(/\s+/).filter(Boolean);
  return games.filter((game) => {
    if (words.length) {
      const name = fold(game.name);
      if (!words.every((w) => name.includes(w))) return false;
    }
    if (filter.platform && !game.platforms.includes(filter.platform)) return false;
    if (filter.genre && !game.genres.includes(filter.genre)) return false;
    if (filter.dataSource && !game.sources.includes(filter.dataSource)) return false;
    if (filter.gamePass && !(game.gamePass || []).some((l) => l !== 'leavingSoon')) return false;
    if (filter.minScore && game.rating.score < filter.minScore) return false;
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

export function sortGames(games, sortField, dir = 'desc') {
  const sign = dir === 'asc' ? 1 : -1;
  const by = {
    name: (a, b) => a.name.localeCompare(b.name) * sign,
    releaseDate: (a, b) => cmpDate(a, b) * sign || b.popularity - a.popularity,
    rating: (a, b) => weightedScore(b) - weightedScore(a),
    critic: (a, b) => (b.rating.critic || 0) - (a.rating.critic || 0),
    popularity: (a, b) => b.popularity - a.popularity,
    hype: (a, b) => b.hype - a.hype || b.popularity - a.popularity
  }[sortField];
  return by ? [...games].sort(by) : games;
}
