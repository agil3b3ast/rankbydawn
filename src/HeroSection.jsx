import React, { useMemo } from 'react';
import { num, compact } from './format';
import { ScoreBadge } from './Badges';

// One idea, huge type, and the "product" on the horizon: today's most talked-about
// great game, with its score. Dunes drift slowly behind (static with reduced motion).
const Dunes = () => (
  <div className="hero-dunes" aria-hidden="true">
    <svg className="d1" viewBox="0 0 1600 150" preserveAspectRatio="none"><path d="M0 92 C 180 60, 360 70, 540 88 S 900 116, 1100 84 S 1450 52, 1600 76 V150 H0 Z" fill="#1a1414" /></svg>
    <svg className="d2" viewBox="0 0 1600 150" preserveAspectRatio="none"><path d="M0 112 C 220 84, 420 96, 640 110 S 1020 132, 1240 106 S 1500 90, 1600 100 V150 H0 Z" fill="#141010" /></svg>
    <svg className="d3" viewBox="0 0 1600 150" preserveAspectRatio="none"><path d="M0 128 C 260 112, 520 120, 760 130 S 1180 144, 1400 126 S 1560 120, 1600 124 V150 H0 Z" fill="#0d0b0b" /></svg>
  </div>
);

function pickFeatured(games) {
  const today = new Date().toISOString().slice(0, 10);
  const year = Number(today.slice(0, 4));
  const candidates = games.filter(
    (g) => !g.adult && g.rank && g.rating.score >= 85 && g.releaseDate && g.releaseDate <= today && Number(g.releaseDate.slice(0, 4)) >= year - 2 && (g.trend ?? 0) >= 90
  );
  return candidates.sort((a, b) => (b.trend ?? 0) + b.rating.score / 2 - ((a.trend ?? 0) + a.rating.score / 2))[0] || null;
}

const HeroSection = ({ meta, totalGames, games = [], onSearch, onGameClick, onShowAll }) => {
  const updated = meta?.generatedAt ? new Date(meta.generatedAt) : null;
  const hoursAgo = updated ? Math.max(0, Math.round((Date.now() - updated) / 3600000)) : null;
  const featured = useMemo(() => pickFeatured(games), [games]);
  return (
    <section className="hero-mj">
      <div className="hero-sky" aria-hidden="true">
        <span className="hero-moon" />
        <span className="hero-sun" />
        <Dunes />
        <span className="hero-horizon" />
      </div>
      <div className="hero-inner">
        <p className="eyebrow">{num(meta?.totalGames || totalGames)} games · 8 sources · refreshed every dawn</p>
        <h1 className="hero-title">
          Every game. <span>Measured.</span>
        </h1>
        <p className="hero-sub">Critics and players from eight sources, merged into one score. Prices, free games and DRM alongside.</p>
        <div className="hero-actions">
          <form
            className="hero-search"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              const q = new FormData(e.currentTarget).get('q');
              if (String(q).trim()) onSearch(String(q).trim());
            }}
          >
            <input name="q" type="search" placeholder="Search “elden ring”, “gta 6”, “bg3”…" aria-label="Search games" enterKeyHint="search" />
            <button type="submit">Search</button>
          </form>
          <a className="hero-link" href="#/about" onClick={(e) => { e.preventDefault(); onShowAll('about'); }}>
            How the score works ›
          </a>
        </div>
        {featured && (
          <button type="button" className="hero-card" onClick={() => onGameClick(featured)} aria-label={`${featured.name}: score ${featured.rating.score}`}>
            <ScoreBadge score={featured.rating.score} conf={featured.conf} size="xl" />
            <span>
              <span className="hero-card-kicker">Rising now{featured.rank && featured.rank <= 100 ? ` · #${featured.rank} all-time` : ''}</span>
              <span className="hero-card-name">{featured.name}</span>
              <span className="hero-card-sub">{[featured.genres[0], featured.releaseDate.slice(0, 4)].filter(Boolean).join(' · ')}</span>
              {(featured.rating.critic != null || featured.rating.user != null) && (
                <span className="hero-card-bars">
                  {featured.rating.critic != null && (
                    <span className="hb"><span>Critics</span><i style={{ '--w': `${featured.rating.critic}%` }} /><b>{featured.rating.critic}</b></span>
                  )}
                  {featured.rating.user != null && (
                    <span className="hb"><span>Players</span><i style={{ '--w': `${featured.rating.user}%` }} /><b>{featured.rating.user}</b></span>
                  )}
                </span>
              )}
            </span>
          </button>
        )}
        <p className="hero-meta">
          {compact(meta?.upcoming ?? 0)} upcoming · {meta?.ranked ? `${compact(meta.ranked)} ranked · ` : ''}
          {hoursAgo != null && (hoursAgo < 1 ? 'updated less than an hour ago' : `updated ${hoursAgo} h ago`)}
        </p>
      </div>
    </section>
  );
};

export default HeroSection;
