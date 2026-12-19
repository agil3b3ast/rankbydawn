import React from 'react';
import { releaseLabel } from './format';

const ratingColor = (score) => {
  if (score >= 85) return 'neon-success';
  if (score >= 70) return 'neon-cyan';
  if (score >= 50) return 'neon-warning';
  return 'neon-danger';
};

const GameCard = ({ game, onClick }) => {
  const genre = game.genres?.[0] || '';
  const onGamePass = (game.gamePass || []).some((l) => l !== 'leavingSoon' && l !== 'comingSoon');
  const comingToGamePass = (game.gamePass || []).includes('comingSoon');

  return (
    <div
      className="card game-card is-clickable animated-pop"
      tabIndex={0}
      role="button"
      onClick={onClick}
      onKeyDown={(e) => e.key === 'Enter' && onClick()}
    >
      <div className="card-image">
        <figure className="image is-16by9 card-figure">
          {game.image ? (
            <img
              src={game.image}
              alt={game.name}
              loading="lazy"
              decoding="async"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          ) : (
            <div className="card-placeholder">🎮</div>
          )}
          <div className="card-date">{releaseLabel(game.releaseDate, game.releaseDatePrecision)}</div>
          <div className="card-badges">
            {game.isAAA && <span className="badge badge-aaa">AAA</span>}
            {onGamePass && <span className="badge badge-gp">Game Pass</span>}
            {comingToGamePass && <span className="badge badge-gp-soon">Soon on GP</span>}
            {game.discount > 0 && <span className="badge badge-sale">-{game.discount}%</span>}
          </div>
        </figure>
      </div>
      <div className="card-content p-4 card-body">
        <p className="title is-5 has-text-weight-bold mb-1 card-title">{game.name}</p>
        <p className="is-size-7 mb-2 has-text-weight-medium card-meta">
          {game.rating?.score > 0 && (
            <span className={`tag is-rounded is-light ${ratingColor(game.rating.score)}`} title={`${game.rating.count} ratings`}>
              {game.rating.score}
            </span>
          )}
          {genre && <span className="card-genre">{genre}</span>}
          {game.platforms?.length > 0 && <span className="card-platforms">{game.platforms.slice(0, 3).join(' · ')}</span>}
        </p>
      </div>
      <footer className="card-footer card-foot">
        <span className="card-footer-item is-size-7">
          {game.rating?.count > 0
            ? `🌟 ${game.rating.count.toLocaleString()} ratings`
            : game.hype > 0
              ? `🔥 ${game.hype} hyped`
              : !game.releaseDate || game.releaseDate > new Date().toISOString().slice(0, 10)
                ? '⏳ Coming soon'
                : '🌟 No ratings yet'}
        </span>
        <span className="card-footer-item is-size-7">{game.price ? `💲 ${game.price}` : `🎮 ${genre || 'Game'}`}</span>
      </footer>
    </div>
  );
};

export default React.memo(GameCard);
