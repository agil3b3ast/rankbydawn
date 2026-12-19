import React from 'react';
import { releaseLabel } from './format';
import GameCard from './GameCard';

const monthKey = (g) => {
  if (!g.releaseDate || g.releaseDatePrecision === 'tba') return 'TBA';
  if (g.releaseDatePrecision === 'year') return `${g.releaseDate.slice(0, 4)} (date TBA)`;
  if (g.releaseDatePrecision === 'quarter') return releaseLabel(g.releaseDate, 'quarter');
  return new Date(g.releaseDate + 'T00:00:00Z').toLocaleString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
};

function Cards({ games, onGameClick }) {
  return (
    <div className="columns is-multiline">
      {games.map((game) => (
        <div key={game.id} className="column is-6-tablet is-4-desktop is-3-widescreen game-card-col">
          <GameCard game={game} onClick={() => onGameClick(game)} />
        </div>
      ))}
    </div>
  );
}

const GamesGrid = ({ games, onGameClick, groupByMonth = false }) => {
  if (!groupByMonth) return <Cards games={games} onGameClick={onGameClick} />;
  const groups = [];
  for (const g of games) {
    const key = monthKey(g);
    if (!groups.length || groups[groups.length - 1].key !== key) groups.push({ key, games: [] });
    groups[groups.length - 1].games.push(g);
  }
  return groups.map((grp) => (
    <div key={grp.key}>
      <h3 className="month-header">{grp.key}</h3>
      <Cards games={grp.games} onGameClick={onGameClick} />
    </div>
  ));
};

export default GamesGrid;
