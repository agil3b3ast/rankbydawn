// Cross-source metrics. Every unified game carries `signals` (raw numbers from
// each source); this module turns them into comparable scores, confidence,
// catalog-wide percentiles, trends (from the daily history) and ranks.
//
//  hub         GameHub Score 0-100: critics and players blended
//  critic      critic consensus: Metacritic, OpenCritic % recommended, IGDB critics
//  user        player consensus, vote-weighted: Steam, IGDB, RAWG, Metacritic users
//  confidence  0-100, how much evidence is behind the score
//  rankScore   Bayesian score used for rankings (few votes → pulled towards the mean)
//  popularity  percentile of engagement (reviews, followers, library adds)
//  hypeIndex   percentile of anticipation among unreleased games
//  hot         "hot right now" 0-100, from day one: IGDB popularity ranks (page visits,
//              players, Steam 24h peak, Twitch hours watched, top sellers), Steam's
//              most-played chart movement and, once there is history, daily growth
//  trend       momentum 0-100: the same attention weighted by how new the game is,
//              plus climbing Steam's chart and day-over-day growth (works from day one;
//              a classic only "trends" when it actually grows)
//  controversy critic − user (positive: critics liked it more than players)
//  completion  % of RAWG players who finished it; dropRate % who abandoned it
//  deal        discount × quality (only while on sale)
//
// Every number can be checked against its source: critics are a review-count
// weighted average of Metacritic, OpenCritic and IGDB critics (needs ≥ 5 reviews);
// players are a vote-weighted average of the SteamDB rating, Metacritic users,
// IGDB, RAWG and GameStatus users. Rankings additionally require a notable game
// (≥ 300 player ratings or ≥ 8 critic reviews) and use a Bayesian score.

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const PRIOR = 68; // catalog-wide mean score that sparse ratings are shrunk towards
const DAY = 86400000;
const ONE_SIDED = 0.85; // confidence factor when only critics or only players rated it

/**
 * SteamDB rating: % positive pulled towards 50% the fewer reviews there are
 * (https://steamdb.info/blog/steamdb-rating/). 98% of 50 reviews ≈ 85,
 * 98% of 400k reviews ≈ 96.
 */
export const steamDbRating = (percent, total) =>
  percent == null || !total ? null : 100 * (percent / 100 - (percent / 100 - 0.5) * 2 ** -Math.log10(total + 1));

const MIN_CRITIC_REVIEWS = 5; // fewer critic reviews than this is not a critic consensus

function wavg(parts) {
  let s = 0, w = 0;
  for (const [v, weight] of parts) {
    if (v == null || !Number.isFinite(v) || !weight) continue;
    s += v * weight;
    w += weight;
  }
  return w ? s / w : null;
}

const round = (x) => (x == null ? null : Math.round(x));

/** Assigns 0-100 percentiles of `key(g)` to `set(g, pct)` over `list`. */
function percentiles(list, key, set, decimals = 0) {
  const vals = list.map((g) => [g, key(g)]).filter(([, v]) => v != null && Number.isFinite(v));
  vals.sort((a, b) => a[1] - b[1]);
  const n = vals.length;
  const f = 10 ** decimals;
  vals.forEach(([g], i) => set(g, n > 1 ? Math.round((100 * f * i) / (n - 1)) / f : 100));
}

function engagementOf(s) {
  return s.steamCount + s.igdbTotalCount * 15 + s.rawgAdded + s.hypes * 40 + s.gsFollowers * 5;
}

/** Keeps a short daily history of engagement counters per game (for trends). */
function updateHistory(store, games, now) {
  const day = Math.floor(now / DAY);
  store.history ||= {};
  for (const g of games) {
    const s = g.signals;
    const e = engagementOf(s);
    if (!e) continue;
    const h = (store.history[g.id] ||= []);
    const row = [day, s.steamCount, s.rawgAdded, s.hypes, s.gsFollowers, s.igdbTotalCount];
    if (h.length && h[h.length - 1][0] === day) h[h.length - 1] = row;
    else h.push(row);
    if (h.length > 40) h.splice(0, h.length - 40);
  }
  // forget games no longer in the catalog
  const ids = new Set(games.map((g) => g.id));
  for (const id of Object.keys(store.history)) if (!ids.has(id)) delete store.history[id];
  return day;
}

// Points for being ranked `rank` in a list of ~`size` games: 1 for #1, ~0 at the bottom.
const rankPoints = (rank, size = 5000) => (rank ? Math.max(0, 1 - Math.log10(rank) / Math.log10(size + 1)) : 0);
const HOT_WEIGHTS = { visits: 1, playing: 1.5, peak24h: 2, twitch: 2, topSeller: 1.5, want: 0.5 };
const HYPE_WEIGHTS = { wishlist: 2, want: 1.5, visits: 1, twitch: 1 };

function trendOf(history, day) {
  if (!history || history.length < 2) return null;
  const now = history[history.length - 1];
  // the oldest row within the last 7 days (works from the 2nd daily run)
  const past = history.find((r) => day - r[0] <= 7 && r[0] < now[0]) || history[history.length - 2];
  if (!past) return null;
  const e = (r) => r[1] + r[5] * 15 + r[2] + r[3] * 40 + r[4] * 5;
  const delta = e(now) - e(past);
  const days = Math.max(1, now[0] - past[0]);
  return { delta: Math.round((delta * 7) / days), growth: delta / days / (e(past) + 50), days }; // per-week rate
}

export function computeMetrics(games, store, now = Date.now()) {
  const today = new Date(now).toISOString().slice(0, 10);
  const day = updateHistory(store, games, now);

  for (const g of games) {
    const s = g.signals;
    // Metacritic without a review count (via Steam/RAWG) only exists with ≥ 4 reviews
    const mcCount = s.metacritic != null ? s.metacriticCount || 20 : 0;
    const ocCount = s.opencritic != null ? s.opencriticReviews || 10 : 0;
    const igCount = s.igdbCritic != null ? s.igdbCriticCount : 0;
    const criticReviews = Math.max(mcCount, ocCount, igCount); // the same critics are counted by every aggregator
    const critic = criticReviews >= MIN_CRITIC_REVIEWS
      ? wavg([
          [s.metacritic, mcCount],
          [s.opencritic, ocCount],
          [s.opencritic == null ? s.opencriticRecommend : null, 5],
          [s.igdbCritic, igCount * 0.5]
        ])
      : null;
    const criticSources = critic == null ? 0 : [s.metacritic, s.opencritic ?? s.opencriticRecommend, igCount >= 3 ? s.igdbCritic : null].filter((v) => v != null).length;
    const steamRating = steamDbRating(s.steamPercent, s.steamCount);
    const user = wavg([
      [steamRating, Math.min(s.steamCount, 5000)],
      [s.mcUser, Math.min(s.mcUserCount, 3000)],
      [s.igdbUser, Math.min(s.igdbUserCount, 2000)],
      [s.rawgScore, Math.min(s.rawgCount, 2000)],
      [s.gsUser, s.gsUser != null ? 20 : 0]
    ]);
    const votes = s.steamCount + s.igdbUserCount + s.rawgCount + s.mcUserCount;
    // A professional review weighs like ~25 player votes: console exclusives have few
    // Steam-style votes but hundreds of reviews, and must not be shrunk towards the prior.
    // IGDB's critic count covers only a short list of major outlets (Astro Bot: 7, for a game
    // with 100+ reviews): when 5+ of them reviewed a game it is widely reviewed, and each stands
    // for about ten reviews; below that, for three.
    const reviewEvidence = Math.max(mcCount, ocCount, igCount * (igCount >= 5 ? 10 : 3));
    const evidence = votes + Math.min(reviewEvidence, 150) * 25;
    const releasedNow = !!g.releaseDate && g.releaseDate <= today;
    // no verdict before release, nor from a handful of votes
    const hub = !releasedNow || evidence < 30 ? null : critic != null && user != null ? 0.5 * critic + 0.5 * user : critic ?? user;
    const confidence = hub == null ? 0 : (1 - Math.exp(-evidence / 700)) * (critic != null && user != null ? 1 : ONE_SIDED);
    const notable = votes >= 300 || reviewEvidence >= 8;
    const rankScore = hub == null ? null : confidence * hub + (1 - confidence) * PRIOR;

    const st = s.rawgStatus;
    const players = st ? (st.owned || 0) + (st.beaten || 0) + (st.dropped || 0) + (st.playing || 0) : 0;
    const t = trendOf(store.history?.[g.id], day);
    const pop = s.pop || {};
    let hotRaw = 0, hypeRaw = 0;
    for (const [k, w] of Object.entries(HOT_WEIGHTS)) hotRaw += w * rankPoints(pop[k]);
    for (const [k, w] of Object.entries(HYPE_WEIGHTS)) hypeRaw += w * rankPoints(pop[k]);
    const chart = s.steamChart;
    if (chart) hotRaw += 2 * rankPoints(chart.rank, 100);
    // momentum: newness × attention + chart climb + measured growth
    const age = g.releaseDate ? (now - Date.parse(g.releaseDate)) / DAY : null;
    const recency = age == null ? 0.3 : age < -60 ? 0.3 : age < 0 ? 0.8 : age < 30 ? 1 : age < 90 ? 0.75 : age < 365 ? 0.45 : 0.2;
    let trendRaw = hotRaw * recency;
    // chart climb, relative (50→40 means more than 90→80) and worth less for old games
    if (chart) trendRaw += (chart.lastWeek ? clamp((2 * (chart.lastWeek - chart.rank)) / chart.lastWeek, -0.5, 1) : 1) * (0.5 + recency / 2);
    if (t && t.delta > 0) trendRaw += clamp(t.growth * 40, 0, 2) + clamp(Math.log10(1 + t.delta) / 5, 0, 1);

    g.metrics = {
      hub: round(hub),
      critic: releasedNow ? round(critic) : null,
      user: releasedNow && evidence >= 30 ? round(user) : null,
      votes,
      criticReviews: critic != null ? criticReviews : 0,
      notable,
      confidence: Math.round(confidence * 100),
      rankScore: rankScore == null ? null : Math.round(rankScore * 10) / 10,
      engagement: engagementOf(s),
      controversy: critic != null && user != null && criticSources && votes >= 50 ? round(critic - user) : null,
      completion: players >= 30 ? Math.round((100 * (st.beaten || 0)) / players) : null,
      dropRate: players >= 30 ? Math.round((100 * (st.dropped || 0)) / players) : null,
      playingNow: st?.playing || 0,
      hotRaw: hotRaw || null,
      trendRaw: trendRaw > 0 ? trendRaw : null,
      hypeRaw: (hypeRaw + Math.log10(1 + s.hypes * 10 + s.rawgAdded + s.gsFollowers * 3) / 2) || null,
      chart: chart ? { rank: chart.rank, lastWeek: chart.lastWeek, peak: chart.peak } : null,
      playersPeak: chart?.peak || null,
      trendDelta: t ? t.delta : null,
      trendGrowth: t ? Math.round(t.growth * 1000) / 10 : null,
      deal: s.discount && hub != null ? Math.round((s.discount * Math.round(hub)) / 100) : null,
      breakdown: [
        { key: 'metacritic', label: 'Metacritic Metascore', score: s.metacritic, count: s.metacriticCount, kind: 'critic' },
        { key: 'mcUser', label: 'Metacritic users', score: s.mcUser, count: s.mcUserCount, kind: 'user' },
        { key: 'opencritic', label: s.opencriticTier ? `OpenCritic (${s.opencriticTier})` : 'OpenCritic', score: s.opencritic, count: s.opencriticReviews, kind: 'critic' },
        { key: 'opencriticRecommend', label: 'OpenCritic: critics recommend', score: s.opencriticRecommend, kind: 'critic', unit: '%' },
        { key: 'igdbCritic', label: 'IGDB critics', score: round(s.igdbCritic), count: s.igdbCriticCount, kind: 'critic' },
        { key: 'steam', label: s.steamLabel ? `Steam: ${s.steamLabel}` : 'Steam players', score: s.steamPercent, count: s.steamCount, kind: 'user', unit: '%', adjusted: round(steamRating) },
        { key: 'igdbUser', label: 'IGDB players', score: round(s.igdbUser), count: s.igdbUserCount, kind: 'user' },
        { key: 'rawg', label: 'RAWG players', score: s.rawgScore, count: s.rawgCount, kind: 'user' },
        { key: 'gsUser', label: 'GameStatus users', score: s.gsUser, kind: 'user' }
      ].filter((b) => b.score != null)
    };
  }

  const released = games.filter((g) => g.releaseDate && g.releaseDate <= today);
  const upcoming = games.filter((g) => !g.releaseDate || g.releaseDate > today);

  percentiles(games, (g) => (g.metrics.engagement ? Math.log1p(g.metrics.engagement) : null), (g, p) => (g.metrics.popularity = p));
  percentiles(upcoming, (g) => g.metrics.hypeRaw, (g, p) => (g.metrics.hypeIndex = p), 1);
  percentiles(games, (g) => g.metrics.hotRaw, (g, p) => (g.metrics.hot = p), 1);
  percentiles(games, (g) => g.metrics.trendRaw, (g, p) => (g.metrics.trend = p), 1);

  // Ranks among released games with enough evidence
  const rankable = released
    .filter((g) => g.metrics.rankScore != null && g.metrics.notable && g.metrics.confidence >= 50)
    .sort((a, b) => b.metrics.rankScore - a.metrics.rankScore || b.metrics.votes - a.metrics.votes);
  const byYear = new Map();
  const byGenre = new Map();
  rankable.forEach((g, i) => {
    const y = g.releaseDate.slice(0, 4);
    const genre = g.genres[0] || null;
    const yr = (byYear.get(y) || 0) + 1;
    byYear.set(y, yr);
    let gr = null;
    if (genre) { gr = (byGenre.get(genre) || 0) + 1; byGenre.set(genre, gr); }
    g.metrics.rank = { overall: i + 1, year: yr, yearOf: y, genre: gr, genreName: genre };
  });
  rankable.forEach((g) => {
    g.metrics.rank.total = rankable.length;
    g.metrics.rank.yearTotal = byYear.get(g.metrics.rank.yearOf);
    if (g.metrics.rank.genreName) g.metrics.rank.genreTotal = byGenre.get(g.metrics.rank.genreName);
  });

  for (const g of games) { delete g.metrics.hotRaw; delete g.metrics.hypeRaw; delete g.metrics.trendRaw; }
  return { ranked: rankable.length, withTrend: games.filter((g) => g.metrics.trend != null).length };
}
