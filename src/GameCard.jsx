import React from 'react';
import { releaseLabel, compact } from './format';
import { ScoreBadge, CrackBadge } from './Badges';
import { fmtEur, saleOf } from './filters';

const today = () => new Date().toISOString().slice(0, 10);

const GameCard = ({ game, onClick }) => {
  const genre = game.genres?.[0] || '';
  const onGamePass = (game.gamePass || []).some((l) => l !== 'leavingSoon' && l !== 'comingSoon');
  const comingToGamePass = (game.gamePass || []).includes('comingSoon');
  const upcoming = !game.releaseDate || game.releaseDate > today();

  return (
    <article className="game-card" tabIndex={0} role="button" aria-label={game.name} onClick={onClick} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } }}>
      <div className="card-figure">
        {game.image ? (
          <img src={game.image} alt="" loading="lazy" decoding="async" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
        ) : (
          <div className="card-placeholder"></div>
        )}
        <div className="card-date">{releaseLabel(game.releaseDate, game.releaseDatePrecision)}</div>
        <div className="card-badges">
          {game.rank && game.rank <= 1000 && <span className="badge badge-rank">#{game.rank}</span>}
          {game.tier === 'aaa' && <span className="badge badge-aaa">AAA</span>}
          {game.tier === 'indie' && <span className="badge badge-indie">Indie</span>}
          {onGamePass && <span className="badge badge-gp">Game Pass</span>}
          {comingToGamePass && <span className="badge badge-gp-soon">Soon on GP</span>}
          {saleOf(game) > 0 && <span className="badge badge-sale">-{saleOf(game)}%</span>}
          {game.wentFree && <span className="badge badge-free" title={`Went free-to-play on ${game.wentFree}`}>Now free</span>}
        </div>
        {game.rating?.score > 0 && (
          <div className="card-score">
            <ScoreBadge score={game.rating.score} conf={game.conf} />
          </div>
        )}
      </div>
      <div className="card-body">
        <h3 className="card-title">{game.name}</h3>
        <p className="card-meta">
          {game.earlyAccess === true && <span className="card-ea">Early access</span>}
          {game.remake && <span className="card-ea">{game.remake}</span>}
          {genre && <span className="card-genre">{genre}</span>}
        </p>
        {game.platforms?.length > 0 && (
          <p className="card-platforms">
            {game.platforms.slice(0, 4).join(' · ')}
            {game.platforms.length > 4 ? ` +${game.platforms.length - 4}` : ''}
          </p>
        )}
      </div>
      <footer className="card-foot">
        <span>
          {upcoming
            ? game.hype > 0
              ? `${compact(game.hype)} following`
              : 'Coming soon'
            : game.rating?.count > 0
              ? `${compact(game.rating.count)} ratings`
              : 'No ratings yet'}
        </span>
        {game.crack && game.crack !== 'unreleased' && <CrackBadge status={game.crack} denuvo={game.denuvo} compact />}
        {game.price === 'Free' || game.f2p ? (
          <span className="card-price" title="Free to play">Free</span>
        ) : game.eur != null ? (
          <span className="card-price" title={`Lowest price today, ${game.eurXbox ? 'Xbox Store' : 'Steam'} (Italy)`}>{fmtEur(game.eur)}</span>
        ) : null}
      </footer>
    </article>
  );
};

export default React.memo(GameCard);
