import React, { useEffect, useMemo } from 'react';
import { renderMarkdown } from './markdown';
import { BRAND } from './brand';
import about from './content/about.md?raw';
import privacy from './content/privacy.md?raw';
import terms from './content/terms.md?raw';
import credits from './content/credits.md?raw';
import disclosure from './content/affiliate.md?raw';

export const DOCS = { about, privacy, terms, credits, disclosure };
const TITLES = { about: 'How the score works', privacy: 'Privacy', terms: 'Terms', credits: 'Credits', disclosure: 'Affiliate disclosure' };

export default function DocPage({ page }) {
  const html = useMemo(() => renderMarkdown((DOCS[page] || '').replace(/ — The Rank of Us$/m, '')), [page]);
  useEffect(() => {
    document.title = `${TITLES[page] || ''} – ${BRAND.name}`;
    window.scrollTo({ top: 0 });
  }, [page]);
  // eslint-disable-next-line react/no-danger -- our own Markdown, escaped by renderMarkdown
  return <article className="doc-page" dangerouslySetInnerHTML={{ __html: html }} />;
}
