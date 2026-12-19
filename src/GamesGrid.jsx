import React from 'react';
import { releaseLabel } from './format';
import GameCard from './GameCard';

const monthKey = (g) => {
  if (!g.releaseDate || g.releaseDatePrecision === 'tba') return 'No release date yet';
  if (g.releaseDatePrecision === 'year')
    return g.releaseDate.slice(0, 4) <= new Date().toISOString().slice(0, 4)
      ? `Due in ${g.releaseDate.slice(0, 4)}, no date announced yet`
      : `Sometime in ${g.releaseDate.slice(0, 4)}`;
  if (g.releaseDatePrecision === 'quarter') return `${releaseLabel(g.releaseDate, 'quarter')} (no exact date)`;
  const label = new Date(g.releaseDate + 'T00:00:00Z').toLocaleString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return g.releaseDatePrecision === 'month' ? `${label} (no exact date)` : label;
};

function Cards({ games, onGameClick }) {
  return (
    <div className="games-grid">
      {games.map((game) => (
        <GameCard key={game.id} game={game} onClick={() => onGameClick(game)} />
      ))}
    </div>
  );
}

const GamesGrid = ({ games, onGameClick, groupByMonth = false }) => {
  if (!groupByMonth) return <Cards games={games} onGameClick={onGameClick} />;
  // one section per heading, even if the list order interleaves them
  const byKey = new Map();
  for (const g of games) {
    const key = monthKey(g);
    if (!byKey.has(key)) byKey.set(key, { key, games: [] });
    byKey.get(key).games.push(g);
  }
  return [...byKey.values()].map((grp) => (
    <section key={grp.key}>
      <h3 className="month-header">{grp.key}</h3>
      <Cards games={grp.games} onGameClick={onGameClick} />
    </section>
  ));
};

export default GamesGrid;
