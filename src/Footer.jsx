import React from 'react';
import { SOURCE_LABELS } from './data';
import { fmtDateTime } from './format';

const fmt = (iso) => (iso ? fmtDateTime(iso) : 'never');

export default function Footer({ meta }) {
  const sources = meta?.sources || {};
  return (
    <footer className="site-footer">
      <div className="container">
        <p>
          Game data from{' '}
          <a href="https://www.igdb.com" target="_blank" rel="noopener noreferrer">IGDB.com</a>,{' '}
          <a href="https://rawg.io" target="_blank" rel="noopener noreferrer">RAWG</a>,{' '}
          <a href="https://store.steampowered.com" target="_blank" rel="noopener noreferrer">Steam</a>,{' '}
          <a href="https://gamestatus.info" target="_blank" rel="noopener noreferrer">GameStatus</a> and{' '}
          <a href="https://www.xbox.com/xbox-game-pass" target="_blank" rel="noopener noreferrer">Xbox Game Pass</a>.
          Trademarks and images belong to their respective owners. Non-commercial fan project.
        </p>
        {meta && (
          <p className="footer-sources">
            Catalog built {fmt(meta.generatedAt)} ·{' '}
            {Object.entries(sources).map(([k, v]) => (
              <span key={k} title={`last success: ${fmt(v.lastSuccess)}`} className={`source-pill is-${v.status}`}>
                {SOURCE_LABELS[k] || k}
              </span>
            ))}
          </p>
        )}
      </div>
    </footer>
  );
}
