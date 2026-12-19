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
