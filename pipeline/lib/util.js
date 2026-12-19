// Shared normalisation helpers used to match the same game across sources.

const ROMAN = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10' };

/**
 * Canonical key for title matching: lowercase, no accents/punctuation,
 * roman numerals → digits, trademark noise and edition suffixes removed.
 */
export function normTitle(title) {
  if (!title) return '';
  let t = String(title)
    .replace(/[™®©℠]/g, '') // before NFKD, which would turn ™ into "TM"
    .replace(/\s*\((?:pc|mac|steam|windows|switch|ps[45]|xbox[^)]*|early access|demo|(?:19|20)\d\d)\)\s*$/i, '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[’'`]/g, '')
    .replace(/\b(standard|deluxe|digital|ultimate|gold|complete|definitive|goty|game of the year|enhanced|premium)\s+edition\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  t = t
    .split(' ')
    .map((w) => (Object.hasOwn(ROMAN, w) ? ROMAN[w] : w))
    .filter((w) => w !== 'the')
    .join(' ');
  return t;
}

export function slugify(text) {
  return String(text || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const isoDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
export const unixToIso = (s) => (s ? new Date(s * 1000).toISOString().slice(0, 10) : '');
export const yearOf = (iso) => (iso ? Number(String(iso).slice(0, 4)) : null);
export const daysAgo = (n) => Date.now() - n * 86400000;

export function stripHtml(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t\u00a0]+\n/g, '\n')
    .replace(/\n[ \t\u00a0]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function truncate(text, n) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
}

export const uniq = (arr) => [...new Set((arr || []).filter(Boolean))];

/** Friendly platform labels; anything not listed keeps its IGDB abbreviation. */
const PLATFORM_BY_IGDB_ID = {
  6: 'PC', 14: 'Mac', 3: 'Linux',
  48: 'PS4', 167: 'PS5', 9: 'PS3', 46: 'PS Vita', 165: 'PS VR', 390: 'PS VR2',
  49: 'Xbox One', 169: 'Xbox Series X|S', 12: 'Xbox 360',
  130: 'Switch', 508: 'Switch 2', 41: 'Wii U', 37: '3DS',
  34: 'Android', 39: 'iOS', 82: 'Browser',
  471: 'Meta Quest 3', 386: 'Meta Quest 2', 384: 'Oculus Quest', 162: 'Oculus VR', 163: 'SteamVR',
  // retro: one familiar name per console family (Famicom = NES, Super Famicom = SNES, New 3DS = 3DS)
  18: 'NES', 99: 'NES', 51: 'NES', 19: 'SNES', 58: 'SNES', 306: 'SNES', 4: 'N64', 21: 'GameCube', 5: 'Wii',
  20: 'DS', 159: 'DSi', 137: '3DS', 24: 'Game Boy Advance', 33: 'Game Boy', 22: 'Game Boy Color',
  7: 'PS1', 8: 'PS2', 38: 'PSP', 11: 'Xbox', 23: 'Dreamcast', 32: 'Saturn', 29: 'Mega Drive', 78: 'Sega CD',
  35: 'Game Gear', 64: 'Master System', 30: 'Sega 32X', 52: 'Arcade', 13: 'DOS', 16: 'Amiga', 15: 'C64',
  26: 'ZX Spectrum', 25: 'Amstrad CPC', 27: 'MSX', 80: 'Neo Geo', 79: 'Neo Geo', 59: 'Atari 2600', 62: 'Atari Jaguar',
  170: 'Stadia', 87: 'Virtual Boy', 86: 'TurboGrafx-16', 150: 'TurboGrafx-16', 74: 'Windows Phone', 55: 'Mobile',
  34: 'Android', 39: 'iOS', 14: 'Mac', 3: 'Linux', 6: 'PC'
};

export function platformLabel(p) {
  if (!p) return null;
  if (typeof p === 'string') return p;
  if (PLATFORM_BY_IGDB_ID[p.id]) return PLATFORM_BY_IGDB_ID[p.id];
  // a readable name beats a cryptic abbreviation ("NGC", "sfam")
  if (p.name && p.name.length <= 18) return p.name;
  return p.abbreviation || p.name || null;
}

/** Normalise RAWG/Steam platform names onto the same labels as IGDB. */
export function normalizePlatformName(name) {
  const n = String(name || '').toLowerCase();
  const map = {
    pc: 'PC', macos: 'Mac', mac: 'Mac', linux: 'Linux', windows: 'PC',
    'playstation 5': 'PS5', 'playstation 4': 'PS4', 'playstation 3': 'PS3', 'ps vita': 'PS Vita',
    'xbox series s/x': 'Xbox Series X|S', 'xbox series x|s': 'Xbox Series X|S', 'xbox one': 'Xbox One', 'xbox 360': 'Xbox 360',
    'nintendo switch': 'Switch', 'nintendo switch 2': 'Switch 2', 'wii u': 'Wii U', 'nintendo 3ds': '3DS',
    android: 'Android', ios: 'iOS', web: 'Browser'
  };
  return map[n] || name;
}
