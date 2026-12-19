import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normTitle } from '../lib/util.js';
import { mergeCatalog, releaseLabel, toIndexEntry } from '../merge.js';
import { emptyStore } from '../lib/store.js';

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
  assert.equal(fable.isAAA, true);
  assert.equal(fable.drm, 'Denuvo');
  assert.deepEqual(fable.gamePass, ['console']);
  assert.ok(fable.genres.includes('RPG') && fable.genres.includes('Action'));
  assert.equal(fable.description, 'Long text');
  assert.equal(games.filter((g) => g.name === 'Fable').length, 1, 'no duplicates');
});

test('unmatched notable RAWG / GameStatus games are kept as their own entries', () => {
  const ids = mergeCatalog(fixture(), Date.parse('2026-12-19')).map((g) => g.id).sort();
  assert.deepEqual(ids, ['gs-new-pc', 'igdb-1', 'rawg-11']);
});

test('index entries stay small and never carry crack/torrent data', () => {
  const [g] = mergeCatalog(fixture(), Date.parse('2026-12-19'));
  const e = toIndexEntry(g);
  assert.ok(JSON.stringify(e).length < 600);
  assert.ok(!/crack|torrent/i.test(JSON.stringify(g)));
});

test('company names are de-duplicated across sources', () => {
  const s = fixture();
  s.steam[2769570].developers = ['Playground Games Ltd.'];
  const fable = mergeCatalog(s, Date.parse('2026-12-19')).find((g) => g.id === 'igdb-1');
  assert.deepEqual(fable.developers, ['Playground Games']);
});
