// GamerPower giveaway normalisation, shared by the pipeline (daily copy) and
// the browser (live list on the Free page). No Node-only code in here.

/** "PlateUp! (Epic Games) Giveaway" → "PlateUp!" */
export function giveawayTitle(title) {
  return String(title || '')
    .replace(/\s*(?:key\s+)?giveaways?\s*$/i, '')
    .replace(/\s*\((?:steam|epic games?(?: store)?|gog|itch\.?io|mobile|ios|android|ps[45]|xbox[^)]*|switch|ubisoft|prime gaming|battle\.net|ea app|origin|stove|indiegala|rift|meta quest|oculus)\)\s*/gi, ' ')
    .replace(/\s+(?:steam|epic games?|gog)\s*(?:key)?\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const STORE_OF = [
  [/epic.*(android|ios)/i, 'Epic Games Store (mobile)'],
  [/epic/i, 'Epic Games Store'],
  [/stove/i, 'STOVE'],
  [/indiegala/i, 'IndieGala'],
  [/rift|oculus|meta quest/i, 'Meta (VR)'],
  [/steam/i, 'Steam'],
  [/gog/i, 'GOG'],
  [/itch/i, 'itch.io'],
  [/ubisoft/i, 'Ubisoft Connect'],
  [/prime/i, 'Prime Gaming'],
  [/ps[45]|playstation/i, 'PlayStation'],
  [/xbox/i, 'Xbox'],
  [/switch/i, 'Nintendo Switch'],
  [/android|ios/i, 'Mobile']
];
const storeOf = (platforms, title = '') =>
  STORE_OF.find(([re]) => re.test(platforms))?.[1] || STORE_OF.find(([re]) => re.test(title))?.[1] || platforms.split(',').pop().trim();

/** Keep only https URLs: giveaway data comes from a third party. */
const https = (u) => (typeof u === 'string' && /^https:\/\//i.test(u.trim()) ? u.trim() : null);

export function normalizeGiveaway(g) {
  const end = /^\d{4}-\d\d-\d\d/.test(g.end_date || '') ? g.end_date.slice(0, 10) : null;
  return {
    id: g.id,
    title: giveawayTitle(g.title),
    store: storeOf(g.platforms || '', g.title),
    platforms: g.platforms || '',
    worth: g.worth && g.worth !== 'N/A' ? g.worth : null,
    image: https(g.thumbnail) || https(g.image),
    published: (g.published_date || '').slice(0, 10),
    ends: end,
    url: https(g.open_giveaway_url) || https(g.gamerpower_url),
    page: https(g.gamerpower_url)
  };
}
