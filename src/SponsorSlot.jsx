import React from 'react';
import { MONETIZATION } from './monetization';
import { safeHref } from './safe.js';

// At most one per page, never between a game's score and its facts. Nothing renders when no sponsor is set.
export default function SponsorSlot({ className = '' }) {
  const s = MONETIZATION.sponsor;
  if (!s) return null;
  return (
    <aside className={`sponsor-slot ${className}`} aria-label="Sponsored">
      <span className="sponsor-label">Sponsored</span>
      <a href={safeHref(s.url)} target="_blank" rel="sponsored noopener noreferrer">
        <img src={s.image} alt="" loading="lazy" />
        <span className="sponsor-text">
          <strong>{s.name}</strong>
          {s.text && <span>{s.text}</span>}
        </span>
      </a>
    </aside>
  );
}
