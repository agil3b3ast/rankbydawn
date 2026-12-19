import React, { useState } from 'react';
import { SOURCE_LABELS } from './data';

function StatBox({ value, label, color, extra }) {
  return (
    <div className="column is-narrow">
      <div className="box stat-box" style={{ borderColor: color, boxShadow: `0 4px 20px ${color}44` }}>
        <div className="stat-value">{value}</div>
        <div className="stat-label" style={{ color }}>{label}</div>
        {extra && <div className="stat-extra">{extra}</div>}
      </div>
    </div>
  );
}

const HeroSection = ({ meta, totalGames, onSearch }) => {
  const [q, setQ] = useState('');
  const sources = Object.keys(meta?.bySource || {});
  const updated = meta?.generatedAt ? new Date(meta.generatedAt).toLocaleString() : null;

  return (
    <section className="hero is-link is-bold is-medium has-background-primary-gradient" style={{ position: 'relative', overflow: 'hidden' }}>
      <div className="hero-glow">
        <svg width="100%" height="77" viewBox="0 0 1440 77" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M0,76 C480,4 960,4 1440,76" stroke="#18ede5" strokeWidth="9" fill="none" strokeOpacity="0.35" />
          <path d="M0,56 Q720,0 1440,56" stroke="#ff40fd" strokeWidth="5" fill="none" strokeOpacity="0.22" />
          <path d="M0,40 Q720,56 1440,40" stroke="#ffd803" strokeWidth="3" fill="none" strokeOpacity="0.17" />
        </svg>
      </div>
      <div className="hero-body" style={{ position: 'relative', zIndex: 2 }}>
        <div className="container has-text-centered">
          <h1 className="hero-section-title">Next-Gen Game Discovery</h1>
          <h2 className="hero-section-subtitle">Every upcoming and released game, refreshed automatically every day</h2>
          <form
            className="hero-search"
            onSubmit={(e) => {
              e.preventDefault();
              if (q.trim()) onSearch(q.trim());
            }}
          >
            <input type="search" placeholder="Search any game…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search games" />
            <button type="submit">Search</button>
          </form>
          <div className="mt-5" style={{ animation: 'slideUp 1.2s 0.4s both' }}>
            <div className="columns is-multiline is-centered" style={{ gap: '24px', justifyContent: 'center' }}>
              <StatBox value={totalGames.toLocaleString()} label="Games" color="#18ede5" />
              <StatBox value={(meta?.upcoming ?? 0).toLocaleString()} label="Upcoming" color="#ff40fd" />
              <StatBox
                value={sources.length}
                label="Data sources"
                color="#ffd803"
                extra={sources.map((s) => SOURCE_LABELS[s] || s).join(' · ')}
              />
            </div>
            {updated && <p className="hero-updated">Last update: {updated}</p>}
          </div>
        </div>
      </div>
    </section>
  );
};

export default HeroSection;
