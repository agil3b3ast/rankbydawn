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
//  trend       percentile of 7-day engagement growth (needs ≥ 7 days of history)
//  controversy critic − user (positive: critics liked it more than players)
//  completion  % of RAWG players who finished it; dropRate % who abandoned it
//  value       score per price (percentile among paid games); deal = discount × quality
//
// Calibration: every source has its own scale (Steam "% positive" runs far higher
// than Metacritic; IGDB critics cluster around 75). Before blending, each source
// score is turned into its percentile within that source and mapped onto the
// Metacritic distribution (quantile mapping), so "top 3% on Steam" weighs the
// same as "top 3% on Metacritic". The raw scores stay visible in `breakdown`.

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const PRIOR = 68; // catalog-wide mean score that sparse ratings are shrunk towards
const DAY = 86400000;
const MIN_SAMPLES = 200; // below this a source is used as-is (no calibration)
const ONE_SIDED = 0.85; // confidence factor when only critics or only players rated it

// [signal key, count key or null, minimum count for the sample]
const CALIBRATED = [
  ['opencriticRecommend', null, 0],
  ['igdbCritic', 'igdbCriticCount', 2],
  ['steamPercent', 'steamCount', 50],
  ['igdbUser', 'igdbUserCount', 10],
  ['rawgScore', 'rawgCount', 20],
  ['gsUser', null, 0]
];

const sortedOf = (vals) => Float64Array.from(vals).sort();
/** Mid-rank empirical CDF of v in a sorted sample. */
function cdf(sorted, v) {
  let lo = 0, hi = sorted.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < v) lo = m + 1; else hi = m; }
  let eq = lo;
  while (eq < sorted.length && sorted[eq] === v) eq++;
  return (lo + (eq - lo) / 2) / sorted.length;
}
function quantile(sorted, p) {
  const x = clamp(p, 0, 1) * (sorted.length - 1);
  const i = Math.floor(x);
  return i + 1 < sorted.length ? sorted[i] + (sorted[i + 1] - sorted[i]) * (x - i) : sorted[i];
}

// Metacritic-like reference (approximate published distribution of Metascores:
// left-skewed, median ~73, 99th percentile ~92) used until the store holds
// enough real Metascores to be its own reference.
const REF_KNOTS = [[0, 20], [0.01, 35], [0.05, 50], [0.1, 56], [0.25, 65], [0.5, 73], [0.75, 80], [0.9, 85], [0.95, 88], [0.99, 92], [0.999, 96], [1, 98]];
const REF_FALLBACK = Array.from({ length: 1001 }, (_, i) => {
  const p = i / 1000;
  const k = REF_KNOTS.findIndex(([q]) => q >= p);
  if (k <= 0) return REF_KNOTS[0][1];
  const [p0, v0] = REF_KNOTS[k - 1], [p1, v1] = REF_KNOTS[k];
  return v0 + ((v1 - v0) * (p - p0)) / (p1 - p0);
});

/** Builds value → Metacritic-scale mappers for every source with enough data. */
export function buildCalibration(games) {
  const ref = games.map((g) => g.signals.metacritic).filter((v) => v != null);
  const map = {};
  const refSorted = sortedOf(ref.length >= MIN_SAMPLES ? ref : REF_FALLBACK);
  for (const [key, countKey, min] of CALIBRATED) {
    const vals = games
      .filter((g) => g.signals[key] != null && (!countKey || g.signals[countKey] >= min))
      .map((g) => g.signals[key]);
    if (vals.length < MIN_SAMPLES) continue;
    const src = sortedOf(vals);
    map[key] = (v) => quantile(refSorted, cdf(src, v));
  }
  return map;
}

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
function percentiles(list, key, set) {
  const vals = list.map((g) => [g, key(g)]).filter(([, v]) => v != null && Number.isFinite(v));
  vals.sort((a, b) => a[1] - b[1]);
  const n = vals.length;
  vals.forEach(([g], i) => set(g, n > 1 ? Math.round((100 * i) / (n - 1)) : 100));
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

function trendOf(history, day) {
  if (!history || history.length < 2) return null;
  const now = history[history.length - 1];
  const past = [...history].reverse().find((r) => day - r[0] >= 7) || null;
  if (!past) return null;
  const e = (r) => r[1] + r[5] * 15 + r[2] + r[3] * 40 + r[4] * 5;
  const delta = e(now) - e(past);
  return { delta, growth: delta / (e(past) + 50), days: now[0] - past[0] };
}

export function computeMetrics(games, store, now = Date.now()) {
  const today = new Date(now).toISOString().slice(0, 10);
  const day = updateHistory(store, games, now);
  const calibration = buildCalibration(games);
  const cal = (key, v) => (v == null || !calibration[key] ? v : calibration[key](v));

  for (const g of games) {
    const s = g.signals;
    const critic = wavg([
      [s.metacritic, 3],
      [cal('opencriticRecommend', s.opencriticRecommend), 1.5],
      [cal('igdbCritic', s.igdbCritic), clamp(s.igdbCriticCount / 4, 0.5, 2.5)]
    ]);
    const criticSources = [s.metacritic, s.opencriticRecommend, s.igdbCritic].filter((v) => v != null).length;
    const user = wavg([
      [cal('steamPercent', s.steamPercent), Math.min(s.steamCount, 5000)],
      [cal('igdbUser', s.igdbUser), Math.min(s.igdbUserCount, 2000)],
      [cal('rawgScore', s.rawgScore), Math.min(s.rawgCount, 2000)],
      [cal('gsUser', s.gsUser), s.gsUser != null ? 40 : 0]
    ]);
    const votes = s.steamCount + s.igdbUserCount + s.rawgCount;
    const hub = critic != null && user != null ? 0.5 * critic + 0.5 * user : critic ?? user;
    const evidence = votes + criticSources * 250 + s.igdbCriticCount * 20;
    const confidence = hub == null ? 0 : (1 - Math.exp(-evidence / 700)) * (critic != null && user != null ? 1 : ONE_SIDED);
    const rankScore = hub == null ? null : confidence * hub + (1 - confidence) * PRIOR;

    const st = s.rawgStatus;
    const players = st ? (st.owned || 0) + (st.beaten || 0) + (st.dropped || 0) + (st.playing || 0) : 0;
    const t = trendOf(store.history?.[g.id], day);

    g.metrics = {
      hub: round(hub),
      critic: round(critic),
      user: round(user),
      votes,
      confidence: Math.round(confidence * 100),
      rankScore: rankScore == null ? null : Math.round(rankScore * 10) / 10,
      engagement: engagementOf(s),
      controversy: critic != null && user != null && criticSources && votes >= 50 ? round(critic - user) : null,
      completion: players >= 30 ? Math.round((100 * (st.beaten || 0)) / players) : null,
      dropRate: players >= 30 ? Math.round((100 * (st.dropped || 0)) / players) : null,
      playingNow: st?.playing || 0,
      trendDelta: t ? t.delta : null,
      trendGrowth: t ? Math.round(t.growth * 1000) / 10 : null,
      deal: s.discount && hub != null ? Math.round((s.discount * Math.round(hub)) / 100) : null,
      breakdown: [
        { key: 'metacritic', label: 'Metacritic (critics)', score: s.metacritic, kind: 'critic' },
        { key: 'opencritic', label: 'OpenCritic (% recommended)', score: s.opencriticRecommend, kind: 'critic' },
        { key: 'igdbCritic', label: 'IGDB critics', score: round(s.igdbCritic), count: s.igdbCriticCount, kind: 'critic' },
        { key: 'steam', label: s.steamLabel ? `Steam (${s.steamLabel})` : 'Steam players', score: s.steamPercent, count: s.steamCount, kind: 'user' },
        { key: 'igdbUser', label: 'IGDB players', score: round(s.igdbUser), count: s.igdbUserCount, kind: 'user' },
        { key: 'rawg', label: 'RAWG players', score: s.rawgScore, count: s.rawgCount, kind: 'user' },
        { key: 'gsUser', label: 'GameStatus users', score: s.gsUser, kind: 'user' }
      ].filter((b) => b.score != null)
    };
  }

  const released = games.filter((g) => g.releaseDate && g.releaseDate <= today);
  const upcoming = games.filter((g) => !g.releaseDate || g.releaseDate > today);

  percentiles(games, (g) => (g.metrics.engagement ? Math.log1p(g.metrics.engagement) : null), (g, p) => (g.metrics.popularity = p));
  percentiles(
    upcoming,
    (g) => {
      const s = g.signals;
      const v = s.hypes * 10 + s.rawgAdded + s.gsFollowers * 3;
      return v ? Math.log1p(v) : null;
    },
    (g, p) => (g.metrics.hypeIndex = p)
  );
  percentiles(
    games.filter((g) => g.metrics.trendDelta > 0),
    (g) => Math.log1p(g.metrics.trendDelta) + g.metrics.trendGrowth / 20,
    (g, p) => (g.metrics.trend = p)
  );
  percentiles(
    released.filter((g) => g.signals.priceUsd > 0 && g.metrics.hub != null && g.metrics.confidence >= 40),
    (g) => g.metrics.rankScore / Math.log2(g.signals.priceUsd + 2),
    (g, p) => (g.metrics.value = p)
  );

  // Ranks among released games with enough evidence
  const rankable = released
    .filter((g) => g.metrics.rankScore != null && g.metrics.confidence >= 35)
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

  return { ranked: rankable.length, calibrated: Object.keys(calibration), withTrend: games.filter((g) => g.metrics.trend != null).length };
}
