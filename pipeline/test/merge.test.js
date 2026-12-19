import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normTitle } from '../lib/util.js';
import { mergeCatalog, releaseLabel, toIndexEntry } from '../merge.js';
import { emptyStore } from '../lib/store.js';
import { computeMetrics } from '../metrics.js';

test('normTitle folds punctuation, accents, roman numerals and editions', () => {
  assert.equal(normTitle('The Witcher III: Wild Hunt™'), normTitle('witcher 3 wild hunt'));
  assert.equal(normTitle('Pokémon Legends: Z-A'), 'pokemon legends z a');
  assert.equal(normTitle('Elden Ring Deluxe Edition'), normTitle('ELDEN RING'));
});

test('releaseLabel honours precision', () => {
  assert.equal(releaseLabel('2027-02-23', 'day'), 'Feb 23, 2027');
  assert.equal(releaseLabel('2027-03-31', 'quarter'), 'Q1 2027');
  assert.equal(releaseLabel('2027-12-31', 'year'), '2027');
  assert.equal(releaseLabel('', 'tba'), 'TBA');
});

function fixture() {
  const s = emptyStore();
  s.igdb[1] = {
    id: 1, name: 'Fable', slug: 'fable', url: 'https://www.igdb.com/games/fable', first: 1803340800, precision: 'day',
    platforms: ['PC', 'Xbox Series X|S'], genres: ['Role-playing (RPG)'], themes: ['Fantasy'], modes: ['Single player'],
    perspectives: [], franchises: [], developers: ['Playground Games'], publishers: ['Xbox Game Studios'],
    cover: 'co1', artworks: ['ar1'], screenshots: ['sc1'], videos: [{ id: 'yt1', name: 'Trailer' }],
    rating: null, ratingCount: 0, hypes: 459, steamId: 2769570, msIds: ['9ABC'], websites: [], releaseDates: [], summary: 'Albion.'
  };
  s.rawg[10] = { id: 10, slug: 'fable-4', name: 'Fable', released: '2027-02-23', added: 900, rating: 0, ratingsCount: 0, platforms: ['PC'], genres: ['Action', 'RPG'], tags: [], screenshots: [], backgroundImage: 'https://media.rawg.io/media/games/x.jpg' };
  s.rawg[11] = { id: 11, slug: 'indie-only', name: 'Indie Only', released: '2026-12-10', added: 200, rating: 4, ratingsCount: 50, platforms: ['PC'], genres: ['Indie'], tags: [], screenshots: [], backgroundImage: 'https://media.rawg.io/media/games/y.jpg' };
  s.gamestatus['fable'] = { slug: 'fable', title: 'Fable', releaseDate: '2027-02-18', steamId: 2769570, isAAA: true, denuvo: true };
  s.gamestatus['new-pc'] = { slug: 'new-pc', title: 'New PC Game', releaseDate: '2027-01-04', steamId: 42, isAAA: false };
  s.steam[2769570] = { id: 2769570, ok: true, about: 'Long text', screenshots: ['https://cdn/s1.jpg'], movies: [], quick: { ok: true, price: '$69.99', discount: 0, reviews: null } };
  s.gamepass = { lists: { console: ['9ABC'], comingSoon: [] }, products: { '9ABC': { title: 'Fable' } } };
  return s;
}

test('mergeCatalog unifies a game across all sources', () => {
  const games = mergeCatalog(fixture(), Date.parse('2026-12-19'));
  const fable = games.find((g) => g.id === 'igdb-1');
  assert.deepEqual(fable.metadata.dataSources.sort(), ['gamepass', 'gamestatus', 'igdb', 'rawg', 'steam']);
  assert.equal(fable.price, '$69.99');
  assert.equal(fable.tier, 'aaa');
  assert.equal(fable.crack.status, 'unreleased');
  assert.equal(fable.crack.denuvo, true);
  assert.deepEqual(fable.gamePass, ['console']);
  assert.ok(fable.genres.includes('RPG') && fable.genres.includes('Action'));
  assert.equal(fable.description, 'Long text');
  assert.equal(games.filter((g) => g.name === 'Fable').length, 1, 'no duplicates');
});

test('unmatched notable RAWG / GameStatus games are kept as their own entries', () => {
  const ids = mergeCatalog(fixture(), Date.parse('2026-12-19')).map((g) => g.id).sort();
  assert.deepEqual(ids, ['gs-new-pc', 'igdb-1', 'rawg-11']);
});

test('index entries stay small and never carry torrent links or scene groups', () => {
  const s = fixture();
  s.gamestatus['fable'].torrentLink = 'magnet:?xt=bad';
  const games = mergeCatalog(s, Date.parse('2026-12-19'));
  computeMetrics(games, s, Date.parse('2026-12-19'));
  const e = toIndexEntry(games[0]);
  assert.ok(JSON.stringify(e).length < 700);
  assert.ok(!/magnet:|torrent_link|hacked_groups/i.test(JSON.stringify(games)));
});

test('crack status: cracked, uncracked, DRM-free, not applicable', () => {
  const s = fixture();
  s.gamestatus['new-pc'] = { slug: 'new-pc', title: 'New PC Game', releaseDate: '2026-11-01', crackDate: '2026-11-11', steamId: 42 };
  s.gamestatus['hard'] = { slug: 'hard', title: 'Hard DRM', releaseDate: '2026-10-01', steamId: 43, denuvo: true };
  s.igdb[2] = { ...s.igdb[1], id: 2, name: 'Console Only', steamId: null, msIds: [], platforms: ['PS5'], first: 1700000000 };
  s.igdb[3] = { ...s.igdb[1], id: 3, name: 'Old GOG Game', steamId: null, msIds: [], platforms: ['PC'], first: 1500000000, gogId: '123' };
  const by = Object.fromEntries(mergeCatalog(s, Date.parse('2026-12-19')).map((g) => [g.name, g.crack]));
  assert.equal(by['New PC Game'].status, 'cracked');
  assert.equal(by['New PC Game'].daysToCrack, 10);
  assert.equal(by['Hard DRM'].status, 'uncracked');
  assert.equal(by['Hard DRM'].daysUncracked, 79);
  assert.equal(by['Console Only'].status, 'n/a');
  assert.equal(by['Old GOG Game'].status, 'drm-free');
});

test('metrics blend critics and players, shrink sparse ratings and rank', () => {
  const s = fixture();
  s.igdb[4] = { ...s.igdb[1], id: 4, name: 'Masterpiece', steamId: 77, msIds: [], first: 1600000000, critic: 94, criticCount: 40, user: 90, userCount: 3000, ratingCount: 3040, hypes: 0 };
  s.igdb[5] = { ...s.igdb[1], id: 5, name: 'Tiny Gem', steamId: 78, msIds: [], first: 1600000000, user: 100, userCount: 3, ratingCount: 3, hypes: 0 };
  s.steam[77] = { id: 77, quick: { ok: true, reviews: { percent: 95, total: 100000 }, price: '$29.99', discount: 50 } };
  s.gamestatus['masterpiece'] = { slug: 'masterpiece', title: 'Masterpiece', steamId: 77, metascore: 96, opencriticRecommend: 98, releaseDate: '2020-09-13', crackDate: '2020-09-14' };
  const games = mergeCatalog(s, Date.parse('2026-12-19'));
  computeMetrics(games, s, Date.parse('2026-12-19'));
  const m = Object.fromEntries(games.map((g) => [g.name, g.metrics]));
  assert.ok(m.Masterpiece.critic >= 94 && m.Masterpiece.user >= 90);
  assert.ok(m.Masterpiece.confidence > 90);
  assert.equal(m.Masterpiece.rank.overall, 1);
  assert.equal(m['Tiny Gem'].hub, null, '3 votes are not enough for a score');
  assert.ok(!m['Tiny Gem'].rank, 'few votes do not top the chart');
  assert.equal(m.Masterpiece.deal, Math.round((50 * m.Masterpiece.hub) / 100));
  assert.ok(m.Masterpiece.breakdown.some((b) => b.key === 'metacritic' && b.score === 96));
});

test('trend appears from the second daily run', () => {
  const s = fixture();
  const t0 = Date.parse('2026-12-01');
  let games = mergeCatalog(s, t0);
  computeMetrics(games, s, t0);
  assert.equal(games[0].metrics.trend, undefined);
  s.igdb[1].hypes = 600; // more anticipation the next day
  games = mergeCatalog(s, t0 + 86400000);
  computeMetrics(games, s, t0 + 86400000);
  const fable = games.find((g) => g.id === 'igdb-1');
  assert.ok(fable.metrics.trendDelta > 0);
  assert.ok(fable.metrics.trend != null);
});

test('company names are de-duplicated across sources', () => {
  const s = fixture();
  s.steam[2769570].developers = ['Playground Games Ltd.'];
  const fable = mergeCatalog(s, Date.parse('2026-12-19')).find((g) => g.id === 'igdb-1');
  assert.deepEqual(fable.developers, ['Playground Games']);
});

test('crack inference from Steam, GOG and free-to-play signals', async () => {
  const { crackStatus } = await import('../merge.js');
  const base = { platforms: ['PC'], stores: [], releaseDate: '2025-01-10', now: Date.parse('2026-12-19'), genres: [] };
  const steam = { ok: true, drmNotice: null, categories: ['Single-player'] };
  assert.equal(crackStatus({ ...base, steam }).status, 'weak-drm');
  assert.equal(crackStatus({ ...base, steam: { ...steam, drmNotice: 'Denuvo Anti-tamper' } }).status, 'protected');
  assert.equal(crackStatus({ ...base, steam: { ...steam, drmNotice: 'Denuvo Anti-tamper' } }).denuvo, true);
  assert.equal(crackStatus({ ...base, steam: { ...steam, isFree: true } }).status, 'online');
  assert.equal(crackStatus({ ...base, steam, stores: [{ name: 'GOG' }] }).status, 'drm-free');
  assert.equal(crackStatus({ ...base, steam: null }).status, 'unknown');
  // GameStatus facts always win over inference
  const gs = { crackDate: '2025-01-12', releaseDate: '2025-01-10', denuvo: true };
  assert.deepEqual(
    [crackStatus({ ...base, steam, gs }).status, crackStatus({ ...base, steam, gs }).daysToCrack],
    ['cracked', 2]
  );
  assert.equal(crackStatus({ ...base, steam, releaseDate: '2027-03-01' }).status, 'unreleased');
});

test('Metacritic page and OpenCritic browse parsers', async () => {
  const { parseMetacritic, mcSlug } = await import('../sources/metacritic.js');
  const { parseBrowse } = await import('../sources/opencritic.js');
  const mc = parseMetacritic(
    '<script type="application/ld+json">{"@type":"VideoGame","name":"Test Game","aggregateRating":{"ratingValue":88,"reviewCount":51}}</script>' +
      '<div>Released On: </div><div>Mar 3, 2024</div><span>Metascore</span><span>Generally Favorable</span><span>Based on 51 Critic Reviews</span><span>88</span>' +
      '<span>User score</span><span>Mixed or Average</span><span>Based on 1,204 User Ratings</span><span>6.9</span>'
  );
  assert.deepEqual(
    [mc.name, mc.year, mc.metascore, mc.criticCount, mc.userScore, mc.userCount],
    ['Test Game', 2024, 88, 51, 69, 1204]
  );
  assert.equal(mcSlug("Baldur's Gate 3"), 'baldurs-gate-3');
  const html =
    '<script id="serverApp-state" type="application/json">{&q;api/game?skip=0&a;sort=score&q;:[{&q;id&q;:7,&q;name&q;:&q;Test&q;,&q;topCriticScore&q;:91.4,&q;percentRecommended&q;:97,&q;tier&q;:&q;Mighty&q;,&q;numReviews&q;:120,&q;firstReleaseDate&q;:&q;2024-03-03T00:00:00.000Z&q;}]}</script>';
  assert.deepEqual(parseBrowse(html)[0], {
    id: 7, name: 'Test', url: 'https://opencritic.com/game/7/x', score: 91, recommend: 97, tier: 'Mighty', reviews: 120, released: '2024-03-03', platforms: []
  });
});
