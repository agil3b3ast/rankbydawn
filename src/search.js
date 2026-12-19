// Game search the way players type: "gta 6", "baldurs gate 3", "elden rnig", "re4",
// "the witcher iv". Names and queries are folded the same way (accents, apostrophes,
// roman numerals, letter/digit boundaries); common abbreviations are expanded; each
// query word may match a name word exactly, as a prefix, or with a small typo.

const ROMAN = Object.assign(Object.create(null), { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10', xi: '11', xii: '12', xiii: '13', xvi: '16' });

const ALIASES = Object.assign(Object.create(null), {
  gta: 'grand theft auto', fifa: 'ea sports fc', cod: 'call of duty', re: 'resident evil', ff: 'final fantasy', bg: 'baldurs gate',
  tlou: 'last of us', rdr: 'red dead redemption', mh: 'monster hunter', mhw: 'monster hunter world', botw: 'breath of the wild',
  totk: 'tears of the kingdom', ac: 'assassins creed', cs: 'counter strike', csgo: 'counter strike global offensive',
  lol: 'league of legends', wow: 'world of warcraft', fh: 'forza horizon', dbd: 'dead by daylight', nfs: 'need for speed',
  mk: 'mortal kombat', sf: 'street fighter', tes: 'elder scrolls', poe: 'path of exile', gow: 'god of war',
  hzd: 'horizon zero dawn', kh: 'kingdom hearts', ds: 'dark souls', ow: 'overwatch', bf: 'battlefield', hl: 'half life',
  ffxiv: 'final fantasy 14', mgs: 'metal gear solid', dmc: 'devil may cry', ffvii: 'final fantasy 7', smb: 'super mario bros',
  hk: 'hollow knight', sts: 'slay the spire', r6: 'rainbow six', eafc: 'ea sports fc'
});

/** Folds a title or a query into comparable words. */
export function words(text) {
  return String(text || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/([a-z])(\d)/g, '$1 $2') // gta6 → gta 6, re4 → re 4
    .replace(/(\d)([a-z]{3,})/g, '$1 $2')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((w) => ROMAN[w] ?? w)
    .filter((w) => w !== 'the');
}

/** Damerau-Levenshtein distance capped at `max` (early exit). */
function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev2 = new Array(b.length + 1).fill(0);
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > max) return max + 1;
    prev2.splice(0, prev2.length, ...prev);
    prev = cur;
  }
  return prev[b.length];
}

/** How well one query word matches the best name word: 3 exact, 2 prefix, 1 typo, 0 none. */
function wordScore(q, nameWords) {
  let best = 0;
  for (const w of nameWords) {
    if (w === q) return 3;
    if (q.length >= 2 && w.startsWith(q)) best = Math.max(best, 2);
    else if (best < 1 && q.length >= 4 && !/^\d+$/.test(q)) {
      const max = q.length >= 8 ? 2 : 1;
      if (distance(q, w, max) <= max) best = 1;
    }
  }
  return best;
}

const cache = new WeakMap();
const nameWords = (g) => {
  let v = cache.get(g);
  if (!v) {
    const w = words(g.name);
    // "spiderman" must find "Spider-Man": adjacent words joined are extra tokens
    const joined = w.slice(1).map((x, i) => w[i] + x);
    cache.set(g, (v = { list: [...w, ...joined], title: w.join(' ') }));
  }
  return v;
};

/** Query alternatives: as typed, and with abbreviations expanded. */
export function queryVariants(query) {
  const base = words(query);
  if (!base.length) return [];
  const expanded = base.flatMap((w) => (ALIASES[w] ? words(ALIASES[w]) : [w]));
  return expanded.join(' ') === base.join(' ') ? [base] : [expanded, base];
}

/** 0 = no match; higher is better. Every query word must match something. */
export function matchScore(game, variants) {
  const { list: nw, title } = nameWords(game);
  let best = 0;
  variants.forEach((qw, vi) => {
    let total = 0;
    for (const q of qw) {
      const s = wordScore(q, nw);
      if (!s) return;
      total += s;
    }
    let score = total / qw.length; // 1..3
    if (qw.join(' ') === title) score += 2; // the whole title
    else if (title.startsWith(qw.join(' '))) score += 0.3;
    if (vi === 0 && variants.length > 1) score += 0.5; // expanded abbreviation wins over literal
    best = Math.max(best, score);
  });
  return best;
}

/** Filters and sorts by relevance (ties: the more popular game first). */
export function searchGames(games, query) {
  const variants = queryVariants(query);
  if (!variants.length) return games;
  const scored = [];
  for (const g of games) {
    const s = matchScore(g, variants);
    if (s) scored.push([s + 0.25 * Math.log10(1 + (g.popularity || 0)), g]);
  }
  scored.sort((a, b) => b[0] - a[0]);
  return scored.map(([, g]) => g);
}
