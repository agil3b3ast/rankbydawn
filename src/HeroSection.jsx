import React from 'react';
import { num, compact } from './format';

// Compact header: what the site is, a search box, and freshness — the content
// (trending, upcoming, best) starts right below, above the fold.
const HeroSection = ({ meta, totalGames, onSearch }) => {
  const updated = meta?.generatedAt ? new Date(meta.generatedAt) : null;
  const hoursAgo = updated ? Math.max(0, Math.round((Date.now() - updated) / 3600000)) : null;
  const sources = Object.keys(meta?.bySource || {}).length;
  return (
    <section className="hero-compact">
      <div className="container">
        <h1 className="hero-section-title">Every game. Every score. Updated daily.</h1>
        <p className="hero-section-subtitle">
          Critics and players from {sources || 'many'} sources combined into one honest score, plus what's trending, what's coming and whether it's cracked.
        </p>
        <form
          className="hero-search"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            const q = new FormData(e.currentTarget).get('q');
            if (String(q).trim()) onSearch(String(q).trim());
          }}
        >
          <input name="q" type="search" placeholder="Try “gta 6”, “elden ring”, “best rpg”…" aria-label="Search games" enterKeyHint="search" />
          <button type="submit">Search</button>
        </form>
        <p className="hero-updated">
          {num(totalGames)} games · {compact(meta?.upcoming ?? 0)} upcoming · {meta?.ranked ? `${compact(meta.ranked)} ranked · ` : ''}
          {hoursAgo != null && (hoursAgo < 1 ? 'updated less than an hour ago' : `updated ${hoursAgo} h ago`)}
        </p>
      </div>
    </section>
  );
};

export default HeroSection;
