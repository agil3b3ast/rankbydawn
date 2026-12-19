// Monetization switches, read at build time from GitHub repository Variables
// (Settings → Secrets and variables → Actions → Variables) or from a local .env:
//   VITE_DONATE_URL          Ko-fi / PayPal.me / GitHub Sponsors page
//   VITE_ALLKEYSHOP_TEMPLATE Allkeyshop affiliate link with {q} where the game name goes
//   VITE_INSTANT_GAMING_IGR  Instant Gaming referral code (the value of igr=)
//   VITE_SPONSOR             one direct sponsor: "Name|https://link|image|One line of text", where image is a
//                            file under public/sponsor/ (e.g. sponsor/banner.webp) or a Steam CDN image URL
// Unset values keep the site plain: ordinary links, no affiliate parameters, no donate button.
// Rule (CheapShark terms): never add our own affiliate code to stores CheapShark tracks
// (Steam, GOG, Epic, Fanatical, GMG, Gamesplanet…). See docs/LAUNCH.md.
const env = import.meta.env || {};
const clean = (v, re) => (typeof v === 'string' && re.test(v.trim()) ? v.trim() : null);
export const MONETIZATION = {
  allkeyshopTemplate: clean(env.VITE_ALLKEYSHOP_TEMPLATE, /^https:\/\/(www\.)?allkeyshop\.com\/.*\{q\}/),
  instantGamingIgr: clean(env.VITE_INSTANT_GAMING_IGR, /^[A-Za-z0-9_-]{1,40}$/),
  donateUrl: clean(env.VITE_DONATE_URL, /^https:\/\/[^\s"'<>]+$/),
  sponsor: parseSponsor(env.VITE_SPONSOR)
};

// One clearly labelled slot, no third-party script: the image is ours or from a CDN the CSP already allows.
function parseSponsor(v) {
  if (typeof v !== 'string') return null;
  const [name, url, image, text = ''] = v.split('|').map((x) => x.trim());
  const okImage = /^sponsor\/[\w.-]+\.(webp|png|jpe?g|avif)$/i.test(image || '') ||
    /^https:\/\/(shared\.)?(cdn\.)?(akamai|fastly|cloudflare)\.steamstatic\.com\/[^\s"'<>]+$/.test(image || '');
  if (!name || name.length > 60 || !/^https:\/\/[^\s"'<>]+$/.test(url || '') || !okImage) return null;
  return { name, url, image, text: text.slice(0, 140) };
}

const q = (name) => encodeURIComponent(name);

/** Key price comparison / key shop links for a paid game: [{ name, url, affiliate }] */
export function keyShopLinks(name) {
  const links = [];
  const t = MONETIZATION.allkeyshopTemplate;
  links.push({
    name: 'Compare key prices · Allkeyshop',
    url: t ? t.replace('{q}', q(name)) : `https://www.allkeyshop.com/blog/products/?search_name=${q(name)}`,
    affiliate: !!t,
    title: 'Compares official stores and key resellers. Resellers can be cheaper: check the seller rating and the key’s region.'
  });
  if (MONETIZATION.instantGamingIgr)
    links.push({
      name: 'Key price · Instant Gaming',
      url: `https://www.instant-gaming.com/en/search/?q=${q(name)}&igr=${encodeURIComponent(MONETIZATION.instantGamingIgr)}`,
      affiliate: true,
      title: 'Key reseller'
    });
  return links;
}
