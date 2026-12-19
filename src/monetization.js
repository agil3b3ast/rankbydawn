// Monetization switches. Every value left null keeps the site 100% plain: ordinary links,
// no affiliate parameters, no donation button. Fill them in once the programmes are
// approved (see docs/LAUNCH.md). Rules (CheapShark terms): never add our own affiliate
// code to stores CheapShark tracks (Steam, GOG, Epic, Fanatical, GMG, Gamesplanet…).
export const MONETIZATION = {
  // Allkeyshop affiliate: the link template from the Allkeyshop affiliate dashboard,
  // with {q} where the game name goes. Example (made up): 'https://www.allkeyshop.com/blog/products/?search_name={q}&aff=12345'
  allkeyshopTemplate: null,
  // Instant Gaming referral code (the value of igr= in your referral link)
  instantGamingIgr: null,
  // Ko-fi (or other donation) page, e.g. 'https://ko-fi.com/therankofus'
  donateUrl: null
};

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
