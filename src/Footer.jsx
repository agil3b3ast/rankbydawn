import React from 'react';
import { fmtDateTime } from './format';
import { Wordmark } from './Logo';
import { BRAND } from './brand';
import { MONETIZATION } from './monetization';

const ext = { target: '_blank', rel: 'noopener noreferrer' };
const go = (onNavigate, page) => (e) => {
  e.preventDefault();
  onNavigate(page);
};

export default function Footer({ meta, onNavigate }) {
  const link = (page, label) => (
    <a href={`#/${page}`} onClick={go(onNavigate, page)}>
      {label}
    </a>
  );
  return (
    <footer className="site-footer">
      <div className="footer-grid">
        <div className="footer-brand">
          <Wordmark />
          <p>{BRAND.tagline} One score from critics and players across eight sources, refreshed every dawn.</p>
          {MONETIZATION.donateUrl && (
            <a className="support-link" href={MONETIZATION.donateUrl} {...ext}>
              Support {BRAND.name}
            </a>
          )}
        </div>
        <nav className="footer-col" aria-label="Explore">
          <h4>Explore</h4>
          <ul>
            <li>{link('rankings', 'Rankings')}</li>
            <li>{link('upcoming', 'Upcoming')}</li>
            <li>{link('free', 'Free games')}</li>
            <li>{link('about', 'How the score works')}</li>
          </ul>
        </nav>
        <nav className="footer-col" aria-label="Legal">
          <h4>About</h4>
          <ul>
            <li>{link('credits', 'Credits & trademarks')}</li>
            <li>{link('privacy', 'Privacy')}</li>
            <li>{link('terms', 'Terms')}</li>
            <li>{link('disclosure', 'Affiliate disclosure')}</li>
            <li><a href="https://github.com/agil3b3ast/therankofus/issues" {...ext}>Report a mistake</a></li>
          </ul>
        </nav>
      </div>
      <div className="footer-legal">
        <p>
          Game data provided by <a href="https://www.igdb.com" {...ext}>IGDB.com</a> · data and images from <a href="https://rawg.io" {...ext}>RAWG</a> · Steam data via the{' '}
          <a href="https://store.steampowered.com" {...ext}>Steam</a> store · critic scores from <a href="https://www.metacritic.com" {...ext}>Metacritic</a> and <a href="https://opencritic.com" {...ext}>OpenCritic</a> via RAWG, Steam and <a href="https://www.wikidata.org" {...ext}>Wikidata</a> · DRM info from{' '}
          <a href="https://gamestatus.info" {...ext}>GameStatus</a> · Game Pass and Xbox prices from <a href="https://www.xbox.com" {...ext}>Xbox</a> · live prices by{' '}
          <a href="https://www.cheapshark.com" {...ext}>CheapShark</a> · giveaways by <a href="https://www.gamerpower.com" {...ext}>GamerPower</a>.
        </p>
        <p>
          {BRAND.name} is an independent project, not affiliated with Sony Interactive Entertainment, Naughty Dog, any publisher or any data source. Trademarks and images
          belong to their owners. No partner pays for or influences scores and rankings.
          {meta?.generatedAt ? ` Data updated ${fmtDateTime(meta.generatedAt)}.` : ''}
        </p>
      </div>
    </footer>
  );
}
