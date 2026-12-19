import React, { useEffect, useMemo } from 'react';
import { renderMarkdown } from './markdown';
import { BRAND } from './brand';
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
const ISSUES = 'https://github.com/agil3b3ast/therankofus/issues';
const FILL = {
  OPERATOR: name ? `${name}, Italy (GitHub: @agil3b3ast)` : 'The maintainer of this site (GitHub: @agil3b3ast), Italy',
  CONTACT: email ? `[${email}](mailto:${email})` : `[GitHub issues](${ISSUES}) (please do not post personal data there: ask for a private channel and we will provide one)`,
  PUBLIC_CONTACT: `[GitHub issues](${ISSUES})`
};
const fill = (md) => md.replace(/\{\{(OPERATOR|CONTACT|PUBLIC_CONTACT)\}\}/g, (m, k) => FILL[k]);

const TITLES = { about: 'How the score works', privacy: 'Privacy', terms: 'Terms', credits: 'Credits', disclosure: 'Affiliate disclosure' };

export default function DocPage({ page }) {
  const html = useMemo(() => renderMarkdown(fill(DOCS[page] || '').replace(/ — The Rank of Us$/m, '')), [page]);
  useEffect(() => {
    document.title = `${TITLES[page] || ''} – ${BRAND.name}`;
    window.scrollTo({ top: 0 });
  }, [page]);
  // eslint-disable-next-line react/no-danger -- our own Markdown, escaped by renderMarkdown
  return <article className="doc-page" dangerouslySetInnerHTML={{ __html: html }} />;
}
