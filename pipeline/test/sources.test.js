import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseScore, collectScores } from '../sources/wikidata.js';
import { normalizeGiveaway } from '../lib/giveaways.js';

const MC = 'http://www.wikidata.org/entity/Q150248';
const OC = 'http://www.wikidata.org/entity/Q21039459';
const row = (item, by, score, n, extra = {}) => ({
  item: { value: `http://www.wikidata.org/entity/${item}` },
  by: { value: by },
  score: { value: score },
  ...(n != null && { n: { value: String(n) } }),
  ...extra
});

test('wikidata: parses /100 and % scores, ignores other scales', () => {
  assert.deepEqual(parseScore('87/100'), { score: 87 });
  assert.deepEqual(parseScore('96%'), { pct: 96 });
  assert.equal(parseScore('8.5/10'), null);
  assert.equal(parseScore(''), null);
});

test('wikidata: keeps the Metacritic platform with most reviews and both OpenCritic numbers', () => {
  const items = collectScores([
    row('Q1', MC, '96/100', 19, { igdb: { value: 'elden-ring' } }),
    row('Q1', MC, '94/100', 63),
    row('Q1', OC, '95/100', 211, { steam: { value: '1245620' } }),
    row('Q1', OC, '97%', 216)
  ]);
  assert.deepEqual(items.Q1.mc, { score: 94, n: 63 });
  assert.deepEqual(items.Q1.oc, { score: 95, n: 211, pct: 97, pctN: 216 });
  assert.deepEqual(items.Q1.igdb, ['elden-ring']);
  assert.deepEqual(items.Q1.steam, ['1245620']);
});

test('giveaways: only https links and images survive', () => {
  const g = normalizeGiveaway({ id: 1, title: 'X Giveaway', platforms: 'PC, Steam', open_giveaway_url: 'javascript:alert(1)', gamerpower_url: 'https://www.gamerpower.com/x', thumbnail: 'http://evil/x.png', end_date: 'N/A' });
  assert.equal(g.url, 'https://www.gamerpower.com/x');
  assert.equal(g.image, null);
});

import { mergeChannels, newsItems } from '../sources/social.js';
import { productionTier } from '../merge.js';

test('Twitch channels: merged across days, expired after 30, bad logins dropped', () => {
  const prev = [['old', 'Old', 900, 'en', 100], ['kept', 'Kept', 50, 'it', 125]];
  const out = mergeChannels(prev, [{ user_login: 'Kept', user_name: 'Kept', viewer_count: 80, language: 'it' }, { user_login: 'bad login!', viewer_count: 9999 }, { user_login: 'new1', user_name: 'New1', viewer_count: 10, language: 'de' }], 140);
  assert.deepEqual(out.map((c) => [c[0], c[2]]), [['kept', 80], ['new1', 10]]);
});

test('Steam news: headline, https link and date only', () => {
  const out = newsItems([
    { title: ' Patch  1.2 ', url: 'https://store.steampowered.com/news/1', date: 1766000000, feed_type: 1, feedlabel: 'Community Announcements', contents: 'long text' },
    { title: 'Bad', url: 'javascript:alert(1)', date: 1766000000 },
    { title: 'Review', url: 'https://example.com/r', date: 1766000000, feed_type: 0, feedlabel: 'PC Gamer' }
  ]);
  assert.equal(out.length, 2);
  assert.deepEqual(out[0].slice(0, 2), ['Patch 1.2', 'https://store.steampowered.com/news/1']);
  assert.equal(out[0][3], '');
  assert.equal(out[1][3], 'PC Gamer');
});

test('production tier: AAA vs indie', () => {
  assert.equal(productionTier({ genres: ['Action'], tags: [], developers: ['Santa Monica Studio'], publishers: ['Sony Interactive Entertainment'], ratingCount: 500, hype: 0, criticCount: 20 }), 'aaa');
  assert.equal(productionTier({ genres: ['Platform', 'Indie'], tags: [], developers: ['Team Cherry'], publishers: ['Team Cherry'], ratingCount: 900 }), 'indie');
  assert.equal(productionTier({ genres: ['Shooter'], tags: [], developers: ['Devolver Studio'], publishers: ['Devolver Digital'], ratingCount: 900 }), 'indie');
  assert.equal(productionTier({ genres: ['Simulator', 'Indie'], tags: [], developers: ['Mojang'], publishers: ['Microsoft Studios', 'Mojang'], ratingCount: 4000 }), 'aaa');
});
