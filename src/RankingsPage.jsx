import React, { useMemo, useState, useDeferredValue } from 'react';
import FilterSortBar from './FilterSortBar';
import { ScoreBadge, CrackBadge, scoreTier } from './Badges';
import { filterGames, sortGames } from './filters';
import { searchGames } from './search';
import { num, compact, yearOf } from './format';
import { todayIso } from './data';
import { useInfinite } from './useInfinite';

const Bar = ({ value, label }) =>
  value == null ? (
    <span className="mini-bar empty" title={`${label}: no data`}><b><small className="bar-label">{label}</small> –</b></span>
  ) : (
    <span className={`mini-bar ${scoreTier(value)}`} title={`${label}: ${value}`}>
      <i style={{ width: `${value}%` }} />
      <b><small className="bar-label">{label}</small> {value}</b>
    </span>
  );

function Row({ game, position, onClick }) {
  return (
    <li className="rank-row" onClick={onClick} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } }} tabIndex={0} role="button">
      <span className={`rank-pos ${position <= 3 ? `top-${position}` : ''}`}>{position}</span>
      <img className="rank-thumb" src={game.image} alt="" loading="lazy" decoding="async" />
      <span className="rank-main">
        <span className="rank-name">{game.name}{game.remake && <small className="card-ea rank-tag">{game.remake}</small>}</span>
        <span className="rank-sub">
          {yearOf(game.releaseDate)} · {game.genres.slice(0, 2).join(', ')} · {game.platforms.slice(0, 3).join(' · ')}
          {game.rank && game.rank !== position && <em> · #{num(game.rank)} all time</em>}
        </span>
      </span>
      <span className="rank-metrics">
        <Bar value={game.rating.critic} label="Critics" />
        <Bar value={game.rating.user} label="Players" />
        <span className="rank-meta">
          <small>{compact(game.rating.count)} ratings</small>
        </span>
      </span>
      <span className="rank-side">
        {game.crack && <CrackBadge status={game.crack} denuvo={game.denuvo} compact />}
        <ScoreBadge score={game.rating.score} conf={game.conf} size="lg" />
      </span>
    </li>
  );
}

export default function RankingsPage({ games, platforms, genres, onGameClick }) {
  const [filters, setFilters] = useState({});
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('score');
  const deferredSearch = useDeferredValue(search);
  const today = todayIso();

  const rankable = useMemo(
    () => games.filter((g) => g.rank && g.releaseDate && g.releaseDate <= today),
    [games, today]
  );
  const years = useMemo(
    () => [...new Set(rankable.map((g) => g.releaseDate.slice(0, 4)))].sort().reverse(),
    [rankable]
  );
  const list = useMemo(
    () => {
      const base = filterGames(deferredSearch.trim() ? searchGames(rankable, deferredSearch) : rankable, filters);
      return sortGames(base, sort);
    },
    [rankable, filters, deferredSearch, sort]
  );
  const [shown, sentinel] = useInfinite(list.length, 50, `${JSON.stringify(filters)}|${deferredSearch}|${sort}`);

  return (
    <div className="container page-container">
      <header className="page-header">
        <h1>Rankings</h1>
        <p>
          Critics (Metacritic, OpenCritic, IGDB) and players (Steam, Metacritic users, IGDB, RAWG) averaged into one score.
          Only games with at least 300 player ratings or 8 critic reviews are ranked, and games with fewer ratings are pulled
          towards the average, so a handful of perfect votes can’t beat a proven classic.
        </p>
      </header>
      <FilterSortBar
        platforms={platforms}
        genres={genres}
        years={years}
        filters={filters}
        onFilter={setFilters}
        sort={sort}
        onSort={setSort}
        searchQuery={search}
        onSearch={setSearch}
        resultCount={list.length}
        sorts={['score', 'critic', 'user', 'popularity', 'trend', 'deal']}
      />
      <div className="rank-head" aria-hidden="true">
        <span>#</span><span /><span>Game</span>
        <span className="rank-head-metrics"><span>Critics</span><span>Players</span><span /></span>
        <span>Score</span>
      </div>
      <ol className="rank-list">
        {list.slice(0, shown).map((g, i) => (
          <Row key={g.id} game={g} position={i + 1} onClick={() => onGameClick(g)} />
        ))}
      </ol>
      {shown < list.length && <div ref={sentinel} className="status-message small">Loading more…</div>}
      {!list.length && <div className="status-message small is-warning">No ranked games for this filter.</div>}
    </div>
  );
}
