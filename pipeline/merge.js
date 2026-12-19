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

// most defining first: "Racing" says more about a game than "Adventure"
const GENRE_PRIORITY = [
  // the genre that best describes the game first: BG3 is an RPG before a strategy game,
  // GTA is not a racing game, Minecraft is not an MMO
  'Fighting', 'MOBA', 'Shooter', 'RPG', 'Platformer', 'Racing', 'Sports', 'Strategy', 'Simulation', 'Puzzle',
  'Visual Novel', 'Card & Board', 'Music & Rhythm', 'Point & Click', 'Quiz', 'Pinball', 'MMO', 'Hack and Slash',
  'Action-Adventure', 'Adventure', 'Action', 'Arcade', 'Indie', 'Casual', 'Family', 'Educational'
];
const genreRank = (g) => { const i = GENRE_PRIORITY.indexOf(g); return i < 0 ? 99 : i; };

/**
 * Genres with the main one first. IGDB lists genres by id, not relevance (Breath of
 * the Wild: "Puzzle, Adventure"), so the main genre is one both IGDB and RAWG agree
 * on; failing that "Action" (RAWG) + "Adventure" (IGDB) means Action-Adventure.
 */
export function orderGenres(igdbGenres = [], rawgGenres = [], themes = []) {
  const a = uniq(igdbGenres.map(normGenre));
  const b = uniq(rawgGenres.map(normGenre));
  const both = a.filter((g) => b.includes(g) && g !== 'Indie');
  let main;
  if (both.length) main = both.sort((x, y) => genreRank(x) - genreRank(y))[0];
  else if (b.includes('Action') && a.includes('Adventure')) main = 'Action-Adventure';
  else main = [...a, ...b].filter((g) => g !== 'Indie').sort((x, y) => genreRank(x) - genreRank(y))[0];
  const extra = themes.filter((t) => ['Horror', 'Survival'].includes(t));
  return uniq([main, ...a, ...b, ...extra]);
}

/** "FromSoftware" and "FromSoftware, Inc." are the same company. */
const companyKey = (n) =>
  String(n).toLowerCase().replace(/[,.]?\s*\b(inc|ltd|llc|co|corp|corporation|gmbh|s\.?a|s\.?r\.?l|limited|k\.?k|plc)\b\.?/g, '').replace(/[^a-z0-9]/g, '');
// Publishers whose games are big-budget productions (first parties and the major third parties).
const AAA_PUBLISHER = /\b(sony|playstation|nintendo|microsoft|xbox game studios|bethesda|electronic arts|\bea\b|ubisoft|activision|blizzard|take-two|2k\b|rockstar|square enix|capcom|bandai namco|sega|warner bros|wb games|konami|cd projekt|bungie|epic games|riot games|tencent|netease|hoyoverse|mihoyo|krafton|nexon|ncsoft|embracer|plaion|deep silver|koei tecmo|level-5|valve)\b/i;
// Indie labels and self-publishing developers: a big name is never needed to ship these.
const INDIE_PUBLISHER = /\b(devolver|annapurna|team17|raw fury|humble (games|bundle)|chucklefish|finji|fellow traveller|tinybuild|curve (games|digital)|kepler|dear villagers|serenity forge|playism|akupara|whitethorn|super rare|aksys|ysbryd|freedom games|hooded horse|no more robots|thunderful|headup|ratalaika|untold tales|armor games|newgrounds|graffiti games|kwalee|neowiz|dangen|8-4)\b/i;

/**
 * 'aaa' (big-budget), 'indie' (independent) or null (in between / unknown). Big publisher +
 * real audience = AAA; an "Indie" genre/tag, an indie label, or a small studio publishing its
 * own game = indie. Hype alone never makes a game AAA (Silksong is indie).
 */
export function productionTier({ genres = [], tags = [], developers = [], publishers = [], gsAAA = false, ratingCount = 0, hype = 0, criticCount = 0 }) {
  const indieTagged = [...genres, ...tags].some((t) => /^indie$/i.test(t));
  const bigPub = publishers.some((p) => AAA_PUBLISHER.test(p)) || (!publishers.length && developers.some((d) => AAA_PUBLISHER.test(d)));
  const indieLabel = publishers.some((p) => INDIE_PUBLISHER.test(p));
  const selfPublished = publishers.length > 0 && publishers.every((p) => developers.some((d) => companyKey(d) === companyKey(p)));
  if (!indieLabel && !indieTagged && (gsAAA || (bigPub && (ratingCount >= 30 || hype >= 10 || criticCount >= 8)))) return 'aaa';
  // an old "Indie" tag does not make a big publisher's blockbuster indie (Minecraft)
  if (!indieLabel && bigPub && (ratingCount >= 1500 || criticCount >= 40)) return 'aaa';
  if (indieTagged || indieLabel || (selfPublished && !bigPub)) return 'indie';
  return null;
}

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
// links leave the site as https: nearly every site redirects anyway, and mixed links look broken
const SOCIAL_ORDER = ['Twitch', 'YouTube', 'TikTok', 'Instagram', 'X', 'Bluesky', 'Facebook', 'Reddit', 'Discord'];
const toHttps = (u) => u.replace(/^http:\/\//i, 'https://');
const safe = (list) => list.filter((l) => isHttp(l.url)).map((l) => ({ ...l, url: toHttps(l.url) }));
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

  // 1) IGDB is the backbone (cancelled games are left out)
  const steamOwners = new Map();
  for (const rec of Object.values(store.igdb)) {
    if (rec.steamId) (steamOwners.get(rec.steamId) || steamOwners.set(rec.steamId, []).get(rec.steamId)).push(rec);
  }
  // when several entries share one Steam app (a trilogy pointing at its Legendary
  // Edition), only the entry named like the app keeps its reviews and prices
  const steamOwner = new Map();
  for (const [sid, recs] of steamOwners) {
    if (recs.length === 1) { steamOwner.set(sid, recs[0].id); continue; }
    const appName = normTitle(store.steam[sid]?.name || store.steam[sid]?.quick?.name || '');
    const named = recs.find((r) => normTitle(r.name) === appName);
    steamOwner.set(sid, named ? named.id : null);
  }
  for (const rec of Object.values(store.igdb)) {
    if (rec.status === 'cancelled') continue;
    const uid = `igdb-${rec.id}`;
    const ownsSteam = !rec.steamId || steamOwner.get(rec.steamId) === rec.id;
    games.set(uid, { uid, igdb: rec, noSteam: !ownsSteam });
    if (rec.steamId && ownsSteam) bySteam.set(rec.steamId, uid);
    for (const ms of rec.msIds || []) byMs.set(ms, uid);
    indexTitle(rec.name, uid);
  }

  // DLC and expansions IGDB knows about: RAWG lists many of them as games
  const dlcNames = new Set();
  for (const rec of Object.values(store.igdb)) for (const d of rec.dlcs || []) dlcNames.add(normTitle(d));

  // 2) RAWG: attach, or add notable games IGDB doesn't have
  for (const rec of Object.values(store.rawg)) {
    const match = findByTitle(rec.name, yearOf(rec.released));
    if (match) {
      const w = games.get(match);
      if (!w.rawg || (rec.added || 0) > (w.rawg.added || 0)) w.rawg = rec;
      continue;
    }
    const released = rec.released ? Date.parse(rec.released) : null;
    const notable = rec.added >= 300 || (released && released > now - 60 * DAY && rec.added >= 10) || (rec.tba && rec.added >= 50);
    if (!notable || !rec.backgroundImage) continue;
    if (dlcNames.has(normTitle(rec.name)) || /\b(dlc|soundtrack|season pass|expansion pass|demo|playtest|benchmark)\b/i.test(rec.name)) continue;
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

  // 5) OpenCritic: the id GameStatus knows, else title + year (never adds games)
  const byOcId = new Map();
  for (const w of games.values()) if (w.gs?.opencriticId) byOcId.set(Number(w.gs.opencriticId), w.uid);
  // Data scraped from Metacritic / OpenCritic pages is used only when explicitly enabled:
  // their terms forbid scraping, so the public build relies on the scores the APIs provide.
  for (const rec of Object.values(CRITIC_SCRAPING ? store.opencritic || {} : {})) {
    const uid = byOcId.get(Number(rec.id)) || findByTitle(rec.name, yearOf(rec.released));
    const w = uid && games.get(uid);
    if (w && (!w.oc || (rec.reviews || 0) > (w.oc.reviews || 0))) w.oc = rec;
  }

  // 6) Build unified records
  const out = [];
  for (const w of games.values()) {
    const mc = CRITIC_SCRAPING ? store.metacritic?.[w.uid] : null;
    if (mc?.slug) w.mc = mc;
    w.msId ||= w.igdb?.msIds?.[0] || null; // Microsoft Store product (Xbox Store link and euro price)
    const steamId = w.noSteam ? null : w.igdb?.steamId || w.gs?.steamId || null;
    // Aggregator scores and review counts published on Wikidata (CC0)
    const wd = (w.igdb?.slug && store.wikidata?.byIgdb?.[w.igdb.slug]) || (steamId && store.wikidata?.bySteam?.[steamId]) || null;
    if (wd) {
      w.wikidata = wd.qid;
      if (wd.mc && wd.mc.n >= (w.mc?.criticCount || 0)) w.mc = { ...(w.mc || {}), metascore: wd.mc.score, criticCount: wd.mc.n };
      if (wd.oc && (wd.oc.score != null || wd.oc.pct != null) && (wd.oc.n || 0) >= (w.oc?.reviews || 0))
        w.oc = { ...(w.oc || {}), score: wd.oc.score ?? w.oc?.score ?? null, reviews: wd.oc.n || wd.oc.pctN || 0, recommend: wd.oc.pct ?? w.oc?.recommend ?? null };
    }
    const rec = steamId ? store.steam[steamId] : null;
    const steam = rec?.ok ? rec : null;
    const quick = rec?.quick?.ok ? rec.quick : null;
    const u = toUnified(w, steam, quick, steamId, store, now);
    // Microsoft's catalogue also lists free-to-play games: a Game Pass badge on them misleads
    if (u.f2p) u.gamePass = [];
    out.push(u);
  }
  return out;
}

/**
 * Crack / DRM status, cross-checking every source. Confirmed facts come from
 * GameStatus (crack date, or tracked and still uncracked); everything else is an
 * inference that says so (`source: 'inferred'`, `confidence: 'likely'`):
 *  - GOG edition                → DRM-free: nothing to crack
 *  - free-to-play / online-only → no crack needed (server-side game)
 *  - Steam "drm_notice" Denuvo  → protected, crack not confirmed
 *  - Steam store page without any third-party DRM notice (Steam DRM only) → weak DRM,
 *    games like this are normally cracked within days of release
 */
export function crackStatus({ gs, platforms, stores, releaseDate, now, steam, genres = [], quick }) {
  const today = new Date(now).toISOString().slice(0, 10);
  const released = releaseDate && releaseDate <= today;
  const drmNotice = steam?.drmNotice || null;
  const steamDenuvo = /denuvo/i.test(drmNotice || '');
  const launcher = String(steam?.extAccount || '').replace(/\s*account\s*$/i, '').trim() || null;
  const drm = {
    drm: gs?.protections || drmNotice || null,
    denuvo: !!gs?.denuvo || steamDenuvo,
    hypervisor: !!gs?.hypervisor,
    offlineActivation: !!gs?.offlineActivation,
    launcher
  };
  for (const k of Object.keys(drm)) if (!drm[k]) delete drm[k];
  // console-only: GameStatus also tracks console emulation, which is not a PC crack
  if (!platforms.includes('PC')) return { status: 'n/a', note: 'Console-only: PC cracks do not apply' };
  const rd = releaseDate || gs?.releaseDate;
  const isFree = quick?.isFree || steam?.isFree;
  const online = genres.includes('MMO') || genres.includes('Massively Multiplayer') ||
    (steam?.categories || []).some((c) => /^MMO$|Online PvP$/i.test(c)) && !(steam?.categories || []).includes('Single-player');
  // free-to-play / online-only: a crack is meaningless, even if a tracker lists it as uncracked
  if (released && (isFree || online))
    return { status: 'online', note: isFree ? 'Free-to-play: nothing to crack' : 'Online-only game: it runs on the publisher’s servers', source: 'inferred', ...drm };
  if (gs?.crackDate) {
    return { status: 'cracked', crackDate: gs.crackDate, daysToCrack: rd ? Math.max(0, daysBetween(rd, gs.crackDate)) : null, source: 'GameStatus', ...drm };
  }
  if (gs && rd && rd <= today) {
    const light = !drm.denuvo && !drm.hypervisor && (!gs.protections || /^(steam|none|-)?$/i.test(String(gs.protections).trim()));
    return {
      status: 'uncracked',
      daysUncracked: daysBetween(rd, today),
      note: light ? 'No crack released yet, but it only has light protection (no Denuvo)' : null,
      source: 'GameStatus',
      ...drm
    };
  }
  if (gs || !released) return { status: 'unreleased', note: releaseDate ? null : 'PC version not dated yet', source: gs ? 'GameStatus' : 'inferred', ...drm };

  if (stores.some((s) => s.name === 'GOG')) return { status: 'drm-free', note: 'DRM-free edition on GOG: nothing to crack', source: 'inferred', ...drm };
  if (steamDenuvo) return { status: 'protected', note: 'Protected by Denuvo; no crack confirmed by our sources', source: 'inferred', ...drm };
  if (steam && released && daysBetween(releaseDate, today) >= 7)
    return {
      status: 'weak-drm',
      note: launcher
        ? `Only Steam DRM plus a ${launcher} account, no third-party protection declared`
        : 'Only Steam’s own DRM: no Denuvo or other third-party protection declared',
      source: 'inferred',
      ...drm
    };
  return { status: 'unknown', note: 'Not tracked by our sources yet', ...drm };
}

function toUnified(w, steam, quick, steamId, store, now) {
  const { igdb, rawg, gs, mc, oc } = w;
  const name = igdb?.name || rawg?.name || gs?.title;

  let releaseDate = '', precision = 'tba';
  // IGDB only lists alpha/beta/playtest rows: not released yet, whatever RAWG says
  const igdbPlaytest = !!igdb && !igdb.first && (igdb.releaseDates || []).some((r) => /alpha|beta/i.test(r.kind || ''));
  if (igdb?.first) { releaseDate = unixToIso(igdb.first); precision = igdb.precision || 'day'; }
  else if (rawg?.released && !rawg.tba && !igdbPlaytest) { releaseDate = rawg.released; precision = 'day'; }
  else if (gs?.releaseDate) { releaseDate = gs.releaseDate; precision = 'day'; }
  // IGDB has no date (or only a year/TBA) but Steam says it is out: trust Steam
  const steamTs = quick?.releaseTs || null;
  const steamOut = steamTs && !quick?.comingSoon && steamTs * 1000 <= now;
  if (steamOut && (precision === 'tba' || (!igdb?.first && !rawg?.released))) {
    releaseDate = unixToIso(steamTs);
    precision = 'day';
  }
  // "31 December" far ahead is a year placeholder, not a date
  if (precision === 'day' && releaseDate.endsWith('-12-31') && Date.parse(releaseDate) > now + 60 * DAY) precision = 'year';
  // Playable in early access while the 1.0 release is still ahead: for players it is out
  // (it has reviews, players and a price), so list it as released and keep the 1.0 date apart.
  let fullRelease = null;
  const todayIso = new Date(now).toISOString().slice(0, 10);
  const eaDate = igdb?.earlyAccess && igdb.earlyAccess <= todayIso ? igdb.earlyAccess : steamOut ? unixToIso(steamTs) : null;
  if (releaseDate && releaseDate > todayIso && eaDate && eaDate <= todayIso) {
    fullRelease = { date: releaseDate, precision };
    releaseDate = eaDate;
    precision = 'day';
  }

  const reviews = quick?.reviews || steam?.reviews || null;
  const metacritic = mc?.metascore || gs?.metascore || steam?.metacritic?.score || rawg?.metacritic || null;
  const sources = uniq([
    igdb && 'igdb', rawg && 'rawg', (steam || quick) && 'steam', gs && 'gamestatus', w.gamePass && 'gamepass',
    (metacritic || mc?.userScore) && 'metacritic', (oc?.score || gs?.opencriticRecommend) && 'opencritic'
  ]);
  const pop = (igdb && store.popularity?.igdb?.[igdb.id]) || {};
  const chart = (steamId && store.popularity?.steamTop?.[steamId]) || null;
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

  // Steam "About" texts are sometimes all-caps marketing: prefer RAWG/IGDB then
  const shouting = (t) => {
    const letters = (t || '').replace(/[^A-Za-z]/g, '');
    return letters.length > 80 && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.5;
  };
  const steamAbout = shouting(steam?.about) ? '' : steam?.about;
  const description = (steamAbout || rawg?.description || [igdb?.summary, igdb?.storyline].filter(Boolean).join('\n\n'))
    .replace(/[ \t\u00a0]+\n/g, '\n')
    .replace(/\n[ \t\u00a0]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const summary = igdb?.summary || steam?.shortDescription || truncate(description, 300);

  const genres = orderGenres(igdb?.genres, rawg?.genres, igdb?.themes);
  // GameStatus also tracks console games (emulation), so it only proves a PC version with a Steam id
  // IGDB is authoritative when it has platforms: RAWG does not tell Switch from Switch 2
  const basePlatforms = igdb?.platforms?.length ? igdb.platforms : rawg?.platforms || [];
  const platforms = sortPlatforms([...basePlatforms.map(cleanPlatform), ...(gs?.steamId || steamId ? ['PC'] : [])]);
  const tags = uniq(rawg?.tags || []).filter((t) => !genres.includes(t)).slice(0, 12);
  // the PC release specifically (a console game may come to PC much later, or never)
  const igdbDates = igdb?.releaseDates || [];
  const pcRow = igdbDates.find((r) => r.platform === 'PC' && !r.kind) || igdbDates.find((r) => r.platform === 'PC');
  const pcReleaseDate = steamOut ? unixToIso(steamTs) : fullRelease ? releaseDate : pcRow?.date || (igdbDates.length ? null : releaseDate) || null;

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
    ...(igdb?.websites || []).filter((s) => ['Official site', 'Wikipedia'].includes(s.label)),
    ...(rawg?.website && !igdb?.websites?.some((s) => s.label === 'Official site') ? [{ label: 'Official site', url: rawg.website }] : [])
  ];
  // official social accounts (one per network) and the community buzz the pipeline fetched
  const socials = [];
  for (const s of igdb?.websites || [])
    if (SOCIAL_ORDER.includes(s.label) && !socials.some((x) => x.label === s.label)) socials.push(s);
  socials.sort((a, b) => SOCIAL_ORDER.indexOf(a.label) - SOCIAL_ORDER.indexOf(b.label));
  const buzz = igdb && store.social?.[igdb.id];
  const community = {
    socials: safe(socials),
    twitch: buzz?.twitch || null,
    channels: buzz?.channels || [],
    news: (buzz?.news || []).filter((n) => isHttp(n[1]) && (!n[3] || !/[^\u0000-\u024F\u2000-\u206F\u20AC\u2122]/.test(n[0]))),
    at: buzz?.at || null
  };
  const links = {
    igdb: igdb?.url || null,
    rawg: rawg ? `https://rawg.io/games/${rawg.slug}` : null,
    steam: steamId ? `https://store.steampowered.com/app/${steamId}` : null,
    metacritic: mc?.slug ? `https://www.metacritic.com/game/${mc.slug}/` : steam?.metacritic?.url || rawg?.metacriticUrl || null,
    opencritic: oc?.url || gs?.opencriticUrl || (gs?.opencriticId ? `https://opencritic.com/game/${gs.opencriticId}/${slugify(name)}` : null),
    gamestatus: gs ? `https://gamestatus.info/${gs.slug}/en` : null,
    wikidata: w.wikidata ? `https://www.wikidata.org/wiki/${w.wikidata}` : null
  };

  const price = quick ? (quick.isFree ? 'Free' : quick.price) : steam ? (steam.isFree ? 'Free' : steam.price?.final || null) : null;
  const discount = quick ? quick.discount || 0 : steam?.price?.discount || 0;
  // euro prices (Italian stores): Steam for PC, Xbox Store for console/PC
  const eurSteam = quick?.eur?.free ? { cents: 0, originalCents: 0, discount: 0 } : quick?.eur?.cents != null ? quick.eur : null;
  const eurXbox = w.msId ? store.xbox?.[w.msId]?.eur || null : null;
  const pricesEur = { ...(eurSteam && { steam: eurSteam }), ...(eurXbox && { xbox: eurXbox }) };
  const bestEur = [['steam', eurSteam], ['xbox', eurXbox]].filter(([, p]) => p).sort((a, b) => a[1].cents - b[1].cents)[0] || null;

  const firstSeen = (store.firstSeen[w.uid] ||= new Date(now).toISOString());
  const lastUpdated = new Date(
    Math.max((igdb?.updatedAt || 0) * 1000, steam?.fetchedAt || 0, quick?.fetchedAt || 0, rawg?.fetchedAt || 0, gs?.fetchedAt || 0) || now
  ).toISOString();

  // Raw per-source signals; metrics.js turns them into scores, ranks and indices.
  const signals = {
    metacritic,
    metacriticCount: mc?.criticCount || 0,
    metacriticPlatforms: rawg?.metacriticPlatforms || [],
    mcUser: mc?.userScore ?? null,
    mcUserCount: mc?.userCount || 0,
    opencritic: oc?.score || null,
    opencriticTier: oc?.tier || null,
    opencriticReviews: oc?.reviews || 0,
    opencriticRecommend: oc?.recommend || gs?.opencriticRecommend || null,
    pop, // IGDB popularity ranks (1 = top): visits, playing, want, peak24h, topSeller, wishlist, twitch
    steamChart: chart,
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
    releaseDates: igdbDates,
    earlyAccess: fullRelease ? releaseDate : igdb?.earlyAccess || null,
    inEarlyAccess: !!fullRelease,
    fullRelease,
    status: igdb?.status || null,
    ageRatings: igdb?.ageRatings || {},
    similar: (igdb?.similar || []).map((id) => `igdb-${id}`),
    dlcs: igdb?.dlcs || [],
    requirements: steam?.requirements || null,
    platforms,
    genres,
    tags,
    themes: igdb?.themes || [],
    adult: isAdult(igdb, rawg, name),
    remake: { 8: 'Remake', 9: 'Remaster', 10: 'Expanded edition', 11: 'Port' }[igdb?.gameType] || null,
    gameModes: igdb?.modes || [],
    perspectives: igdb?.perspectives || [],
    franchises: igdb?.franchises || [],
    developers: uniqCompanies([...(igdb?.developers || []), ...(steam?.developers || []), ...(rawg?.developers || [])]),
    publishers: uniqCompanies([...(igdb?.publishers || []), ...(steam?.publishers || []), ...(rawg?.publishers || [])]),
    summary,
    storyline: igdb?.storyline || '',
    description,
    hype,
    images: { card, cover: igdbImage(igdb?.cover, 'cover_big') || card, background, screenshots },
    videos,
    stores: safe(stores),
    websites: safe(websites),
    community,
    links: Object.fromEntries(Object.entries(links).map(([k, v]) => [k, isHttp(v) ? toHttps(v) : null])),
    steamId,
    msId: w.msId || null,
    price,
    // free-to-play: Steam says so, or (games not sold on Steam, e.g. Fortnite) RAWG tags it
    // (a game with a Steam page and no price is usually delisted, not free: there only Steam decides)
    f2p: price === 'Free' || (!price && (KNOWN_F2P.has(normTitle(name)) || (!steamId && (rawg?.f2p || (rawg?.tags || []).some((t) => /^free to play$/i.test(t)))))),
    wentFree: quick?.wentFree || null,
    originalPrice: quick?.discount ? quick.originalPrice : steam?.price?.discount ? steam.price.initial : null,
    discount,
    pricesEur,
    priceEur: bestEur ? { ...bestEur[1], store: bestEur[0] } : null,
    gamePass: w.gamePass ? [...w.gamePass] : [],
    tier: productionTier({
      genres,
      tags,
      developers: uniqCompanies([...(igdb?.developers || []), ...(steam?.developers || []), ...(rawg?.developers || [])]),
      publishers: uniqCompanies([...(igdb?.publishers || []), ...(steam?.publishers || []), ...(rawg?.publishers || [])]),
      gsAAA: !!gs?.isAAA,
      ratingCount: (igdb?.ratingCount || 0) + (rawg?.ratingsCount || 0),
      hype,
      criticCount: igdb?.criticCount || 0
    }),
    crack: crackStatus({ gs, platforms, stores, releaseDate: pcReleaseDate, now, steam, quick, genres }),
    esrb: igdb?.ageRatings?.ESRB || rawg?.esrb || null,
    playtime: rawg?.playtime || null,
    signals,
    metadata: { firstSeen, lastUpdated, dataSources: sources }
  };
}

// Big free-to-play games that are not sold on Steam (so Steam can't say they are free)
// and that RAWG does not always tag: kept by hand, checked against the publishers' sites.
const KNOWN_F2P = new Set(
  [
    'Fortnite', 'League of Legends', 'Valorant', 'Rocket League', 'Honkai: Star Rail', 'Genshin Impact', 'Zenless Zone Zero',
    'Wuthering Waves', 'Hearthstone', 'Teamfight Tactics', 'Legends of Runeterra', 'Fall Guys', 'Roblox', 'Pokémon Unite',
    'Brawl Stars', 'Clash Royale', 'Clash of Clans', 'MultiVersus', 'eFootball', 'Call of Duty: Warzone', 'Overwatch 2',
    'Marvel Snap', 'Splitgate 2', 'Smite 2', 'Infinity Nikki', 'Honkai Impact 3rd', 'Rec Room', 'Krunker'
  ].map(normTitle)
);

export const CRITIC_SCRAPING = process.env.CRITIC_SCRAPING === '1';

const CRACK_CODES = Object.fromEntries(['cracked', 'uncracked', 'drm-free', 'unreleased', 'weak-drm', 'protected', 'online'].map((k) => [k, k]));

/**
 * Lightweight projection used by the list/grid views. It is loaded in one go,
 * so only fields needed to render, filter and sort cards live here; everything
 * else is in data/games/<id>.json.
 */
// Adult-only (erotic) games are hidden from the home page and default lists.
// Only strong signals count: plenty of mainstream games carry a "Nudity" tag.
const ADULT_TAGS = new Set(['hentai', 'porn', 'erotic', 'adult-game', 'sex-game', 'porn-game', 'for-adults-only', 'giantess-hentai']);
// titles that leave no doubt, for games no source has tagged yet
const ADULT_TITLE = /\b(hentai|nsfw|lewd|porn\w*|erotic\w*|uncensored|busty|peeping|strip poker|nude\w*)\b/i;
export function isAdult(igdb, rawg, name = "") {
  if ((igdb?.themes || []).includes('Erotic')) return true;
  // RAWG's "Adults Only" is unreliable (Helldivers 2, Ghost of Yotei...): only the official ESRB AO counts
  if (/^AO$/i.test(igdb?.ageRatings?.ESRB || '')) return true;
  if ((rawg?.tags || []).some((t) => ADULT_TAGS.has(String(t).toLowerCase()))) return true;
  return ADULT_TITLE.test(name || igdb?.name || rawg?.name || "");
}

// labels stored by older fetches ("XBOX", "NGC") → readable names
const PLATFORM_FIX = {
  XBOX: 'Xbox', NGC: 'GameCube', SFAM: 'SNES', famicom: 'NES', fds: 'Famicom Disk System', ZXS: 'ZX Spectrum', ACPC: 'Amstrad CPC',
  'Apple][': 'Apple II', bbcmicro: 'BBC Micro', x1: 'Sharp X1', DC: 'Dreamcast', SMS: 'Master System', turbografx16: 'TurboGrafx-16',
  Sega32: 'Sega 32X', NGage: 'N-Gage', neogeoaes: 'Neo Geo', neogeomvs: 'Neo Geo MVS', colecovision: 'ColecoVision',
  intellivision: 'Intellivision', vectrex: 'Vectrex', virtualboy: 'Virtual Boy', sg1000: 'SG-1000', 'ti-99': 'TI-99/4A',
  'vic-20': 'VIC-20', APCW: 'Amstrad PCW', cpet: 'Commodore PET', supergrafx: 'SuperGrafx', zod: 'Tapwave Zodiac',
  blackberry: 'BlackBerry', 'G&W': 'Game & Watch', astrocade: 'Bally Astrocade', odyssey: 'Odyssey', MSX2: 'MSX2'
};
export const cleanPlatform = (p) => PLATFORM_FIX[p] || p;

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
    image: g.images.card
  };
  if (m.critic != null) e.rating.critic = m.critic;
  if (m.user != null) e.rating.user = m.user;
  if (m.rankScore != null) e.rankScore = m.rankScore;
  if (m.confidence) e.conf = m.confidence;
  if (m.popularity != null) e.pop = m.popularity;
  if (m.hypeIndex != null) e.hypeIdx = m.hypeIndex;
  if (m.trend != null) e.trend = m.trend;
  if (m.hot != null) e.hot = m.hot;
  if (m.chart) e.chart = m.chart.rank;
  if (m.rank?.overall) e.rank = m.rank.overall;
  if (CRACK_CODES[g.crack?.status]) e.crack = CRACK_CODES[g.crack.status];
  if (g.crack?.denuvo) e.denuvo = true;
  if (g.price) e.price = g.price;
  if (g.discount) e.discount = g.discount;
  if (g.gamePass.length) e.gamePass = g.gamePass;
  if (g.tier) e.tier = g.tier;
  if (g.tier === 'aaa') e.isAAA = true;
  if (g.adult) e.adult = true;
  if (g.inEarlyAccess) e.ea = true;
  if (g.remake) e.remake = g.remake;
  if (g.f2p) e.f2p = true;
  if (g.priceEur) {
    e.eur = g.priceEur.cents;
    if (g.priceEur.store === 'xbox') e.eurXbox = true;
    if (g.priceEur.discount > 0) e.eurCut = g.priceEur.discount;
  }
  // IGDB "playing" rank across platforms: the most-played signal for games not on Steam's chart
  if (g.signals?.pop?.playing <= 200) e.playing = g.signals.pop.playing;
  if (g.wentFree) e.wentFree = g.wentFree.since;
  return e;
}

// Compact wire format for the browser: short keys, dictionary-coded platforms
// and genres, shortened image URLs. src/data.js expands it back into the
// index-entry shape, so the UI never sees the packed form.
const PACK_KEYS = {
  hype: 'h', popularity: 'po', rankScore: 'rs', conf: 'cf', pop: 'pp', hypeIdx: 'hi', trend: 't', hot: 'ho',
  chart: 'ch', rank: 'r', crack: 'k', denuvo: 'dv', price: 'pr', discount: 'dc', gamePass: 'gp', isAAA: 'a', tier: 'tr', adult: 'x', ea: 'ea', remake: 'rm', f2p: 'f', wentFree: 'wf', playing: 'pl', eur: 'e', eurXbox: 'ex', eurCut: 'ec'
};
const PRECISION_CODE = { month: 'm', quarter: 'q', year: 'y', tba: 't' };

export function packImage(url) {
  if (!url) return undefined;
  let m = url.match(/^https:\/\/images\.igdb\.com\/igdb\/image\/upload\/(.+)\.jpg$/);
  if (m) return `i:${m[1]}`;
  m = url.match(/^https:\/\/media\.rawg\.io\/media\/(.+)$/);
  if (m) return `r:${m[1]}`;
  return url;
}

export function packIndex(entries) {
  const dict = { p: [], g: [] };
  const idx = { p: new Map(), g: new Map() };
  const code = (k, v) => {
    if (!idx[k].has(v)) { idx[k].set(v, dict[k].length); dict[k].push(v); }
    return idx[k].get(v);
  };
  const rows = entries.map((e) => {
    const o = { i: /^igdb-\d+$/.test(e.id) ? Number(e.id.slice(5)) : e.id, n: e.name };
    if (e.releaseDate) o.d = e.releaseDate;
    if (PRECISION_CODE[e.releaseDatePrecision]) o.dp = PRECISION_CODE[e.releaseDatePrecision];
    if (e.platforms?.length) o.p = e.platforms.map((x) => code('p', x));
    if (e.genres?.length) o.g = e.genres.map((x) => code('g', x));
    if (e.rating.score) o.s = e.rating.score;
    if (e.rating.count) o.c = e.rating.count;
    if (e.rating.critic != null) o.cr = e.rating.critic;
    if (e.rating.user != null) o.u = e.rating.user;
    const im = packImage(e.image);
    if (im) o.im = im;
    for (const [k, short] of Object.entries(PACK_KEYS)) if (e[k] != null && e[k] !== 0 && e[k] !== false) o[short] = e[k];
    return o;
  });
  return { v: 2, dict, games: rows };
}
