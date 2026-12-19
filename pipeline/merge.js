// Merges the per-source raw records into one unified record per game.
// Matching order: Steam app id → Microsoft Store id → GameStatus lookup →
// normalised title + year. Cross-source metrics are added later by metrics.js
// from the `signals` block collected here.

import { normTitle, slugify, unixToIso, yearOf, uniq, truncate } from './lib/util.js';
import { igdbImage } from './sources/igdb.js';

const DAY = 86400000;

const GENRE_MAP = {
  'Role-playing (RPG)': 'RPG', "Hack and slash/Beat 'em up": 'Hack and Slash',
  'Real Time Strategy (RTS)': 'Strategy', 'Turn-based strategy (TBS)': 'Strategy', Tactical: 'Strategy',
  'Point-and-click': 'Point & Click', 'Card & Board Game': 'Card & Board', 'Board Games': 'Card & Board', Card: 'Card & Board',
  'Massively Multiplayer Online (MMO)': 'MMO', 'Massively Multiplayer': 'MMO', 'Multiplayer Online Battle Arena (MOBA)': 'MOBA',
  'Quiz/Trivia': 'Quiz', Platform: 'Platformer', Simulator: 'Simulation', Sport: 'Sports', Music: 'Music & Rhythm'
};
const normGenre = (g) => GENRE_MAP[g] || g;

/** "FromSoftware" and "FromSoftware, Inc." are the same company. */
const companyKey = (n) =>
  String(n).toLowerCase().replace(/[,.]?\s*\b(inc|ltd|llc|co|corp|corporation|gmbh|s\.?a|s\.?r\.?l|limited|k\.?k|plc)\b\.?/g, '').replace(/[^a-z0-9]/g, '');
const uniqCompanies = (list) => {
  const seen = new Set();
  return list.filter((n) => n && !seen.has(companyKey(n)) && seen.add(companyKey(n)));
};

const PLATFORM_ORDER = ['PC', 'PS5', 'Xbox Series X|S', 'Switch 2', 'Switch', 'PS4', 'Xbox One', 'Mac', 'Linux', 'iOS', 'Android'];
const sortPlatforms = (list) =>
  uniq(list).sort((a, b) => {
    const ia = PLATFORM_ORDER.indexOf(a), ib = PLATFORM_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
  });

const rawgCrop = (url, w = 600, h = 400) =>
  url ? url.replace('/media/games/', `/media/crop/${w}/${h}/games/`).replace('/media/screenshots/', `/media/crop/${w}/${h}/screenshots/`) : '';

const isHttp = (u) => /^https?:\/\//i.test(u || '');
const safe = (list) => list.filter((l) => isHttp(l.url));
const priceNumber = (p) => {
  const n = Number(String(p || '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function releaseLabel(iso, precision) {
  if (!iso || precision === 'tba') return 'TBA';
  const [y, m, d] = iso.split('-').map(Number);
  if (precision === 'year') return String(y);
  if (precision === 'quarter') return `Q${Math.ceil(m / 3)} ${y}`;
  if (precision === 'month') return `${MONTHS[m - 1]} ${y}`;
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

export function mergeCatalog(store, now = Date.now()) {
  const games = new Map();
  const bySteam = new Map();
  const byMs = new Map();
  const byTitle = new Map();

  const indexTitle = (name, uid) => {
    const k = normTitle(name);
    if (!k) return;
    if (!byTitle.has(k)) byTitle.set(k, []);
    byTitle.get(k).push(uid);
  };
  const yearOfGame = (w) =>
    w.igdb?.first ? yearOf(unixToIso(w.igdb.first)) : yearOf(w.rawg?.released || w.gs?.releaseDate);
  const findByTitle = (name, year) => {
    const list = byTitle.get(normTitle(name)) || [];
    if (!list.length) return null;
    if (year == null) return list.length === 1 ? list[0] : null;
    let best = null, bestDelta = 2;
    for (const uid of list) {
      const y = yearOfGame(games.get(uid));
      const delta = y == null ? 1 : Math.abs(y - year);
      if (delta < bestDelta) { best = uid; bestDelta = delta; }
    }
    return best;
  };

  // 1) IGDB is the backbone
  for (const rec of Object.values(store.igdb)) {
    const uid = `igdb-${rec.id}`;
    games.set(uid, { uid, igdb: rec });
    if (rec.steamId) bySteam.set(rec.steamId, uid);
    for (const ms of rec.msIds || []) byMs.set(ms, uid);
    indexTitle(rec.name, uid);
  }

  // 2) RAWG: attach, or add notable games IGDB doesn't have
  for (const rec of Object.values(store.rawg)) {
    const match = findByTitle(rec.name, yearOf(rec.released));
    if (match) {
      const w = games.get(match);
      if (!w.rawg || (rec.added || 0) > (w.rawg.added || 0)) w.rawg = rec;
      continue;
    }
    const released = rec.released ? Date.parse(rec.released) : null;
    const notable = rec.added >= 50 || (released && released > now - 60 * DAY && rec.added >= 5) || (rec.tba && rec.added >= 20);
    if (!notable || !rec.backgroundImage) continue;
    const uid = `rawg-${rec.id}`;
    games.set(uid, { uid, rawg: rec });
    indexTitle(rec.name, uid);
  }

  // 3) GameStatus: explicit lookup result → Steam id → title
  const lookupBySlug = new Map(
    Object.entries(store.gamestatusLookup || {}).filter(([, l]) => l.slug).map(([uid, l]) => [l.slug, uid])
  );
  for (const rec of Object.values(store.gamestatus)) {
    const viaLookup = lookupBySlug.get(rec.slug);
    const match =
      (viaLookup && games.has(viaLookup) && viaLookup) ||
      (rec.steamId && bySteam.get(rec.steamId)) ||
      findByTitle(rec.title, yearOf(rec.releaseDate));
    if (match) {
      games.get(match).gs ||= rec;
      continue;
    }
    const uid = `gs-${rec.slug}`;
    games.set(uid, { uid, gs: rec });
    if (rec.steamId) bySteam.set(rec.steamId, uid);
    indexTitle(rec.title, uid);
  }

  // 4) Game Pass badges
  for (const [list, ids] of Object.entries(store.gamepass?.lists || {})) {
    for (const id of ids) {
      const uid = byMs.get(id) || findByTitle(store.gamepass.products[id]?.title, null);
      if (!uid) continue;
      const w = games.get(uid);
      (w.gamePass ||= new Set()).add(list);
      w.msId ||= id;
    }
  }

  // 5) Build unified records
  const out = [];
  for (const w of games.values()) {
    const steamId = w.igdb?.steamId || w.gs?.steamId || null;
    const rec = steamId ? store.steam[steamId] : null;
    const steam = rec?.ok ? rec : null;
    const quick = rec?.quick?.ok ? rec.quick : null;
    out.push(toUnified(w, steam, quick, steamId, store, now));
  }
  return out;
}

/** Crack / DRM status from GameStatus, or the best honest inference. */
function crackStatus({ gs, platforms, stores, releaseDate, now }) {
  const today = new Date(now).toISOString().slice(0, 10);
  const released = releaseDate && releaseDate <= today;
  const drm = gs
    ? { drm: gs.protections || null, denuvo: !!gs.denuvo, hypervisor: !!gs.hypervisor, offlineActivation: !!gs.offlineActivation }
    : {};
  if (gs) {
    if (gs.crackDate) {
      const rd = gs.releaseDate || releaseDate;
      return { status: 'cracked', crackDate: gs.crackDate, daysToCrack: rd ? Math.max(0, daysBetween(rd, gs.crackDate)) : null, source: 'GameStatus', ...drm };
    }
    const rd = gs.releaseDate || releaseDate;
    if (rd && rd <= today) return { status: 'uncracked', daysUncracked: daysBetween(rd, today), source: 'GameStatus', ...drm };
    return { status: 'unreleased', source: 'GameStatus', ...drm };
  }
  if (!platforms.includes('PC')) return { status: 'n/a', note: 'No PC version' };
  if (stores.some((s) => s.name === 'GOG')) return { status: 'drm-free', note: 'DRM-free edition on GOG: no crack needed', source: 'inferred' };
  if (!released) return { status: 'unreleased', source: 'inferred' };
  return { status: 'unknown', note: 'Not tracked yet' };
}

function toUnified(w, steam, quick, steamId, store, now) {
  const { igdb, rawg, gs } = w;
  const name = igdb?.name || rawg?.name || gs?.title;

  let releaseDate = '', precision = 'tba';
  if (igdb?.first) { releaseDate = unixToIso(igdb.first); precision = igdb.precision || 'day'; }
  else if (rawg?.released && !rawg.tba) { releaseDate = rawg.released; precision = 'day'; }
  else if (gs?.releaseDate) { releaseDate = gs.releaseDate; precision = 'day'; }

  const reviews = quick?.reviews || steam?.reviews || null;
  const metacritic = gs?.metascore || steam?.metacritic?.score || rawg?.metacritic || null;
  const sources = uniq([
    igdb && 'igdb', rawg && 'rawg', (steam || quick) && 'steam', gs && 'gamestatus', w.gamePass && 'gamepass',
    metacritic && 'metacritic', gs?.opencriticRecommend && 'opencritic'
  ]);
  const hype = igdb?.hypes || 0;

  // images
  const art = igdb?.artworks?.[0], shot = igdb?.screenshots?.[0];
  const card =
    (art && igdbImage(art, 'screenshot_med')) || rawgCrop(rawg?.backgroundImage) ||
    (shot && igdbImage(shot, 'screenshot_med')) || steam?.headerImage || gs?.image || igdbImage(igdb?.cover, 'cover_big');
  // gameplay screenshots first: some IGDB artworks are logos or near-black key art
  const background =
    (shot && igdbImage(shot, '1080p')) || (art && igdbImage(art, '1080p')) || rawg?.backgroundImage || steam?.screenshots?.[0] || card;
  const screenshots = uniq([
    ...(steam?.screenshots || []).slice(0, 8),
    ...(igdb?.screenshots || []).map((s) => igdbImage(s, 'screenshot_big')).slice(0, Math.max(0, 10 - (steam?.screenshots?.length || 0))),
    ...((steam?.screenshots?.length || igdb?.screenshots?.length) ? [] : rawg?.screenshots || [])
  ]).slice(0, 14);

  const videos = uniq([...(igdb?.videos || []).map((v) => v.id), gs?.youtubeId])
    .map((id) => ({ type: 'youtube', id, name: (igdb?.videos || []).find((v) => v.id === id)?.name || '' }))
    .concat((steam?.movies || []).map((m) => ({ type: 'steam', name: m.name, thumb: m.thumb, url: m.mp4 || m.webm, hls: m.hls })));

  const description = (steam?.about || rawg?.description || [igdb?.summary, igdb?.storyline].filter(Boolean).join('\n\n'))
    .replace(/[ \t\u00a0]+\n/g, '\n')
    .replace(/\n[ \t\u00a0]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const summary = igdb?.summary || steam?.shortDescription || truncate(description, 300);

  const genres = uniq([...(igdb?.genres || []), ...(rawg?.genres || [])].map(normGenre));
  const platforms = sortPlatforms([...(igdb?.platforms || []), ...(rawg?.platforms || []), ...(gs ? ['PC'] : [])]);
  const tags = uniq([...(igdb?.themes || []), ...(igdb?.modes || []), ...(rawg?.tags || [])]).slice(0, 16);

  // store links
  const stores = [];
  if (steamId) stores.push({ name: 'Steam', url: `https://store.steampowered.com/app/${steamId}` });
  for (const site of igdb?.websites || []) {
    if (['Steam', 'Epic Games Store', 'GOG', 'Xbox Store', 'PlayStation Store', 'Nintendo eShop', 'itch.io'].includes(site.label)) {
      if (site.label === 'Steam' && steamId) continue;
      stores.push({ name: site.label, url: site.url });
    }
  }
  if (igdb?.gogId && !stores.some((s) => s.name === 'GOG')) stores.push({ name: 'GOG', url: `https://www.gog.com/game/${igdb.slug.replace(/-/g, '_')}` });
  if (w.msId && !stores.some((s) => s.name === 'Xbox Store')) stores.push({ name: 'Xbox Store', url: `https://www.microsoft.com/store/productId/${w.msId}` });
  const websites = [
    ...(igdb?.websites || []).filter((s) => ['Official site', 'Wikipedia', 'Discord', 'Reddit'].includes(s.label)),
    ...(rawg?.website && !igdb?.websites?.some((s) => s.label === 'Official site') ? [{ label: 'Official site', url: rawg.website }] : [])
  ];
  const links = {
    igdb: igdb?.url || null,
    rawg: rawg ? `https://rawg.io/games/${rawg.slug}` : null,
    steam: steamId ? `https://store.steampowered.com/app/${steamId}` : null,
    metacritic: steam?.metacritic?.url || rawg?.metacriticUrl || null,
    opencritic: gs?.opencriticUrl || (gs?.opencriticId ? `https://opencritic.com/game/${gs.opencriticId}/${slugify(name)}` : null),
    gamestatus: gs ? `https://gamestatus.info/${gs.slug}/en` : null
  };

  const price = quick ? (quick.isFree ? 'Free' : quick.price) : steam ? (steam.isFree ? 'Free' : steam.price?.final || null) : null;
  const discount = quick ? quick.discount || 0 : steam?.price?.discount || 0;

  const firstSeen = (store.firstSeen[w.uid] ||= new Date(now).toISOString());
  const lastUpdated = new Date(
    Math.max((igdb?.updatedAt || 0) * 1000, steam?.fetchedAt || 0, quick?.fetchedAt || 0, rawg?.fetchedAt || 0, gs?.fetchedAt || 0) || now
  ).toISOString();

  // Raw per-source signals; metrics.js turns them into scores, ranks and indices.
  const signals = {
    metacritic,
    metacriticPlatforms: rawg?.metacriticPlatforms || [],
    opencriticRecommend: gs?.opencriticRecommend || null,
    igdbCritic: igdb?.critic ?? null,
    igdbCriticCount: igdb?.criticCount || 0,
    igdbUser: igdb?.user ?? null,
    igdbUserCount: igdb?.userCount || 0,
    igdbTotalCount: igdb?.ratingCount || 0,
    steamPercent: reviews?.percent ?? null,
    steamCount: reviews?.total || 0,
    steamLabel: reviews?.label || null,
    rawgScore: rawg?.rating ? Math.round(rawg.rating * 20) : null,
    rawgCount: rawg?.ratingsCount || 0,
    rawgDist: rawg?.ratingsDist || null,
    rawgAdded: rawg?.added || 0,
    rawgStatus: rawg?.addedByStatus || null,
    gsUser: gs?.userScore ?? null,
    gsFollowers: gs?.followers || 0,
    hypes: hype,
    playtime: rawg?.playtime || 0,
    achievements: rawg?.achievements || 0,
    priceUsd: price === 'Free' ? 0 : priceNumber(price),
    discount
  };

  return {
    id: w.uid,
    name,
    slug: igdb?.slug || rawg?.slug || gs?.slug || slugify(name),
    releaseDate,
    releaseDatePrecision: precision,
    releaseLabel: releaseLabel(releaseDate, precision),
    releaseDates: igdb?.releaseDates || [],
    platforms,
    genres,
    tags,
    themes: igdb?.themes || [],
    gameModes: igdb?.modes || [],
    perspectives: igdb?.perspectives || [],
    franchises: igdb?.franchises || [],
    developers: uniqCompanies([...(igdb?.developers || []), ...(steam?.developers || []), ...(rawg?.developers || [])]),
    publishers: uniqCompanies([...(igdb?.publishers || []), ...(steam?.publishers || []), ...(rawg?.publishers || [])]),
    summary,
    description,
    hype,
    images: { card, cover: igdbImage(igdb?.cover, 'cover_big') || card, background, screenshots },
    videos,
    stores: safe(stores),
    websites: safe(websites),
    links: Object.fromEntries(Object.entries(links).map(([k, v]) => [k, isHttp(v) ? v : null])),
    steamId,
    msId: w.msId || null,
    price,
    originalPrice: quick?.discount ? quick.originalPrice : steam?.price?.discount ? steam.price.initial : null,
    discount,
    gamePass: w.gamePass ? [...w.gamePass] : [],
    isAAA: !!gs?.isAAA || hype >= 150,
    crack: crackStatus({ gs, platforms, stores, releaseDate, now }),
    esrb: rawg?.esrb || null,
    playtime: rawg?.playtime || null,
    signals,
    metadata: { firstSeen, lastUpdated, dataSources: sources }
  };
}

const CRACK_CODES = { cracked: 'cracked', uncracked: 'uncracked', 'drm-free': 'drm-free', unreleased: 'unreleased' };

/**
 * Lightweight projection used by the list/grid views. It is loaded in one go,
 * so only fields needed to render, filter and sort cards live here; everything
 * else is in data/games/<id>.json.
 */
export function toIndexEntry(g) {
  const m = g.metrics || {};
  const e = {
    id: g.id,
    name: g.name,
    releaseDate: g.releaseDate,
    releaseDatePrecision: g.releaseDatePrecision,
    platforms: g.platforms,
    genres: g.genres,
    rating: { score: m.hub ?? 0, count: m.votes || 0 },
    hype: g.hype,
    popularity: m.engagement || 0,
    image: g.images.card,
    sources: g.metadata.dataSources
  };
  if (m.critic != null) e.rating.critic = m.critic;
  if (m.user != null) e.rating.user = m.user;
  if (m.rankScore != null) e.rankScore = m.rankScore;
  if (m.confidence) e.conf = m.confidence;
  if (m.popularity != null) e.pop = m.popularity;
  if (m.hypeIndex != null) e.hypeIdx = m.hypeIndex;
  if (m.trend != null) e.trend = m.trend;
  if (m.value != null) e.value = m.value;
  if (m.rank?.overall) e.rank = m.rank.overall;
  if (CRACK_CODES[g.crack?.status]) e.crack = CRACK_CODES[g.crack.status];
  if (g.crack?.denuvo) e.denuvo = true;
  if (g.price) e.price = g.price;
  if (g.discount) e.discount = g.discount;
  if (g.gamePass.length) e.gamePass = g.gamePass;
  if (g.isAAA) e.isAAA = true;
  return e;
}
