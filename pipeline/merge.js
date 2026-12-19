// Merges the per-source raw records into one unified record per game.
// Matching order: Steam app id → Microsoft Store id → normalised title + year.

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

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function releaseLabel(iso, precision) {
  if (!iso || precision === 'tba') return 'TBA';
  const [y, m, d] = iso.split('-').map(Number);
  if (precision === 'year') return String(y);
  if (precision === 'quarter') return `Q${Math.ceil(m / 3)} ${y}`;
  if (precision === 'month') return `${MONTHS[m - 1]} ${y}`;
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/** Weighted blend of the user/total ratings of every source, 0..100. */
function blendRating(parts) {
  let sum = 0, weight = 0, count = 0;
  for (const { score, count: c } of parts) {
    if (score == null || !c) continue;
    const w = Math.min(c, 500);
    sum += score * w;
    weight += w;
    count += c;
  }
  return weight ? { score: Math.round(sum / weight), count } : { score: 0, count: 0 };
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
    if (match && !games.get(match).rawg) {
      games.get(match).rawg = rec;
      continue;
    }
    if (match) continue;
    const released = rec.released ? Date.parse(rec.released) : null;
    const notable = rec.added >= 50 || (released && released > now - 60 * DAY && rec.added >= 5) || (rec.tba && rec.added >= 20);
    if (!notable || !rec.backgroundImage) continue;
    const uid = `rawg-${rec.id}`;
    games.set(uid, { uid, rawg: rec });
    indexTitle(rec.name, uid);
  }

  // 3) GameStatus (PC calendar): by Steam id, then title
  for (const rec of Object.values(store.gamestatus)) {
    const match = (rec.steamId && bySteam.get(rec.steamId)) || findByTitle(rec.title, yearOf(rec.releaseDate));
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
  const gpLists = store.gamepass?.lists || {};
  for (const [list, ids] of Object.entries(gpLists)) {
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

function toUnified(w, steam, quick, steamId, store, now) {
  const { igdb, rawg, gs } = w;
  const name = igdb?.name || rawg?.name || gs?.title;

  let releaseDate = '', precision = 'tba';
  if (igdb?.first) { releaseDate = unixToIso(igdb.first); precision = igdb.precision || 'day'; }
  else if (rawg?.released && !rawg.tba) { releaseDate = rawg.released; precision = 'day'; }
  else if (gs?.releaseDate) { releaseDate = gs.releaseDate; precision = 'day'; }

  const reviews = quick?.reviews || steam?.reviews || null;
  const sources = uniq([igdb && 'igdb', rawg && 'rawg', (steam || quick) && 'steam', gs && 'gamestatus', w.gamePass && 'gamepass']);

  const rating = blendRating([
    { score: igdb?.rating, count: igdb?.ratingCount },
    { score: reviews?.percent, count: reviews?.total },
    { score: rawg?.rating ? rawg.rating * 20 : null, count: rawg?.ratingsCount }
  ]);
  const critic = Math.round(igdb?.critic || steam?.metacritic?.score || rawg?.metacritic || gs?.metascore || 0) || null;
  const hype = igdb?.hypes || 0;
  const popularity = Math.round(
    (igdb?.ratingCount || 0) + hype * 5 + (rawg?.added || 0) / 20 + (reviews?.total || 0) / 200
  );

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

  const videos = [
    ...(igdb?.videos || []).map((v) => ({ type: 'youtube', id: v.id, name: v.name })),
    ...(steam?.movies || []).map((m) => ({ type: 'steam', name: m.name, thumb: m.thumb, url: m.mp4 || m.webm, hls: m.hls }))
  ];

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
  if (w.msId && !stores.some((s) => s.name === 'Xbox Store')) stores.push({ name: 'Xbox Store', url: `https://www.microsoft.com/store/productId/${w.msId}` });
  const websites = [
    ...(igdb?.websites || []).filter((s) => ['Official site', 'Wikipedia', 'Discord', 'Reddit'].includes(s.label)),
    ...(rawg?.website && !igdb?.websites?.some((s) => s.label === 'Official site') ? [{ label: 'Official site', url: rawg.website }] : [])
  ];
  const links = {
    igdb: igdb?.url || null,
    rawg: rawg ? `https://rawg.io/games/${rawg.slug}` : null,
    steam: steamId ? `https://store.steampowered.com/app/${steamId}` : null,
    metacritic: steam?.metacritic?.url || rawg?.metacriticUrl || null
  };

  const firstSeen = (store.firstSeen[w.uid] ||= new Date(now).toISOString());
  const lastUpdated = new Date(
    Math.max((igdb?.updatedAt || 0) * 1000, steam?.fetchedAt || 0, rawg?.fetchedAt || 0, gs?.fetchedAt || 0) || now
  ).toISOString();

  // Only plain http(s) links reach the site (IGDB/RAWG data is community-edited).
  const safe = (list) => list.filter((l) => /^https?:\/\//i.test(l.url || ''));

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
    rating: { ...rating, critic, steamLabel: reviews?.label || null, steamPercent: reviews?.percent ?? null, steamCount: reviews?.total || 0 },
    hype,
    popularity,
    images: { card, cover: igdbImage(igdb?.cover, 'cover_big') || card, background, screenshots },
    videos,
    stores: safe(stores),
    websites: safe(websites),
    links: Object.fromEntries(Object.entries(links).map(([k, v]) => [k, v && /^https?:\/\//i.test(v) ? v : null])),
    steamId,
    msId: w.msId || null,
    price: quick ? (quick.isFree ? 'Free' : quick.price) : steam ? (steam.isFree ? 'Free' : steam.price?.final || null) : null,
    originalPrice: quick?.discount ? quick.originalPrice : steam?.price?.discount ? steam.price.initial : null,
    discount: quick ? quick.discount || 0 : steam?.price?.discount || 0,
    gamePass: w.gamePass ? [...w.gamePass] : [],
    isAAA: !!gs?.isAAA || hype >= 150,
    drm: gs?.denuvo ? 'Denuvo' : null,
    esrb: rawg?.esrb || null,
    playtime: rawg?.playtime || null,
    metadata: { firstSeen, lastUpdated, dataSources: sources }
  };
}

/**
 * Lightweight projection used by the list/grid views. It is loaded in one go
 * (~50 bytes/game gzipped), so only fields needed to render, filter and sort
 * cards live here; everything else is in data/games/<id>.json.
 */
export function toIndexEntry(g) {
  const e = {
    id: g.id,
    name: g.name,
    releaseDate: g.releaseDate,
    releaseDatePrecision: g.releaseDatePrecision,
    platforms: g.platforms,
    genres: g.genres,
    rating: { score: g.rating.score, count: g.rating.count },
    hype: g.hype,
    popularity: g.popularity,
    image: g.images.card,
    sources: g.metadata.dataSources
  };
  if (g.rating.critic) e.rating.critic = g.rating.critic;
  if (g.price) e.price = g.price;
  if (g.discount) e.discount = g.discount;
  if (g.gamePass.length) e.gamePass = g.gamePass;
  if (g.isAAA) e.isAAA = true;
  return e;
}
