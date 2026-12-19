import React, { useEffect, useMemo } from 'react';
import { renderMarkdown } from './markdown';
import { BRAND } from './brand';
import { MONETIZATION } from './monetization';
import about from './content/about.md?raw';
import privacy from './content/privacy.md?raw';
import terms from './content/terms.md?raw';
import credits from './content/credits.md?raw';
import disclosure from './content/affiliate.md?raw';

export const DOCS = { about, privacy, terms, credits, disclosure };
// Operator identity and private contact come from build-time Variables (docs/LAUNCH.md),
// so no personal data sits in the repository.
const env = import.meta.env || {};
const email = /^[^\s@<>()[\]]+@[^\s@<>()[\]]+\.[a-z]{2,}$/i.test(env.VITE_CONTACT_EMAIL || '') ? env.VITE_CONTACT_EMAIL : null;
const name = (env.VITE_OPERATOR_NAME || '').replace(/[^\p{L}\p{N} .,'’-]/gu, '').trim();
const ISSUES = 'https://github.com/agil3b3ast/rankbydawn/issues';
const FILL = {
  OPERATOR: name ? `${name}, Italy (GitHub: @agil3b3ast)` : 'The maintainer of this site (GitHub: @agil3b3ast), Italy',
  CONTACT: email ? `[${email}](mailto:${email})` : `[GitHub issues](${ISSUES}) (please do not post personal data there: ask for a private channel and we will provide one)`,
  PUBLIC_CONTACT: `[GitHub issues](${ISSUES})`,
  // the disclosure always matches what the build really has switched on
  AFFILIATE_STATUS: (() => {
    const on = [MONETIZATION.allkeyshopTemplate && 'Allkeyshop', MONETIZATION.instantGamingIgr && 'Instant Gaming'].filter(Boolean);
    return on.length
      ? `Active affiliate programmes: **${on.join('** and **')}**. If you click one of these links and buy something, the store pays us a commission. The price you pay is the same.`
      : 'Right now **no affiliate programme is active**: no link on this site earns us anything.';
  })(),
  SPONSOR_STATUS: MONETIZATION.sponsor
    ? `This month's sponsor is **${MONETIZATION.sponsor.name.replace(/[*_[\]`]/g, '')}**. Its slot is marked "Sponsored", appears at most once per page, never sits between a game's score and its details, and sets no cookies. Sponsors pay a flat fee and have no say over scores, rankings or what we write.`
    : 'No sponsor is active right now.',
  DONATE_STATUS: MONETIZATION.donateUrl
    ? `You can support the project here: [${MONETIZATION.donateUrl.replace(/^https:\/\//, '')}](${MONETIZATION.donateUrl}). Donations are voluntary, give no extra features or influence over content, and are not refundable except as required by law.`
    : 'No donation link is active right now.'
};
const fill = (md) => md.replace(/\{\{(OPERATOR|CONTACT|PUBLIC_CONTACT|AFFILIATE_STATUS|DONATE_STATUS|SPONSOR_STATUS)\}\}/g, (m, k) => FILL[k]);

const TITLES = { about: 'How the score works', privacy: 'Privacy', terms: 'Terms', credits: 'Credits', disclosure: 'Affiliate disclosure' };

export default function DocPage({ page }) {
  const html = useMemo(() => renderMarkdown(fill(DOCS[page] || '').replace(/ — Rank by Dawn$/m, '')), [page]);
  useEffect(() => {
    document.title = `${TITLES[page] || ''} – ${BRAND.name}`;
    window.scrollTo({ top: 0 });
  }, [page]);
  // eslint-disable-next-line react/no-danger -- our own Markdown, escaped by renderMarkdown
  return <article className="doc-page" dangerouslySetInnerHTML={{ __html: html }} />;
}
