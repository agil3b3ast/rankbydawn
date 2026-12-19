import React, { useEffect, useState, useMemo, useCallback, useDeferredValue } from 'react';
import Navbar from './Navbar';
import HeroSection from './HeroSection';
import GamesGrid from './GamesGrid';
import GameModal from './GameModal';
import AnimatedBg from './AnimatedBg';
import FeaturedPage from './FeaturedPage';
import RankingsPage from './RankingsPage';
import FilterSortBar from './FilterSortBar';
import Footer from './Footer';
import { filterGames, sortGames } from './filters';
import { loadIndex, loadMeta, todayIso } from './data';
import { useInfinite } from './useInfinite';

const PAGE_SIZE = 24;
export const TABS = ['featured', 'upcoming', 'released', 'rankings'];
const DEFAULT_SORT = { upcoming: 'releaseDate', released: 'releaseDate' };

// URL hash routing: #/upcoming, #/released, #/rankings, #/game/<id> (shareable, works on static hosting)
function parseHash() {
  const [, a, b] = window.location.hash.split('/');
  if (a === 'game' && b) return { tab: null, gameId: decodeURIComponent(b) };
  return { tab: TABS.includes(a) ? a : 'featured', gameId: null };
}

function App() {
  const [games, setGames] = useState([]);
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const initial = parseHash();
  const [activeTab, setActiveTabState] = useState(initial.tab || 'featured');
  const [modalId, setModalId] = useState(initial.gameId);
  const [filters, setFilters] = useState({});
  const [sort, setSort] = useState('releaseDate');
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearch = useDeferredValue(searchQuery);

  useEffect(() => {
    Promise.all([loadIndex(), loadMeta().catch(() => null)])
      .then(([index, m]) => {
        setGames(index);
        setMeta(m);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const onHash = () => {
      const h = parseHash();
      if (h.gameId) setModalId(h.gameId);
      else {
        setModalId(null);
        setActiveTabState(h.tab);
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const setActiveTab = useCallback((tab) => {
    window.location.hash = tab === 'featured' ? '/' : `/${tab}`;
    setActiveTabState(tab);
    setFilters({});
    setSort(DEFAULT_SORT[tab] || 'releaseDate');
    setSearchQuery('');
    window.scrollTo({ top: 0 });
  }, []);

  const openGame = useCallback((game) => {
    window.location.hash = `/game/${encodeURIComponent(game.id)}`;
    setModalId(game.id);
  }, []);
  const closeGame = useCallback(() => {
    setModalId(null);
    window.location.hash = activeTab === 'featured' ? '/' : `/${activeTab}`;
  }, [activeTab]);

  const allPlatforms = useMemo(() => {
    const counts = {};
    games.forEach((g) => g.platforms.forEach((p) => (counts[p] = (counts[p] || 0) + 1)));
    return Object.keys(counts).filter((p) => counts[p] >= 5).sort((a, b) => counts[b] - counts[a]);
  }, [games]);
  const allGenres = useMemo(() => [...new Set(games.flatMap((g) => g.genres))].sort(), [games]);
  const allDataSources = useMemo(() => [...new Set(games.flatMap((g) => g.sources))].sort(), [games]);
  const byId = useMemo(() => new Map(games.map((g) => [g.id, g])), [games]);

  const today = todayIso();
  const tabGames = useMemo(() => {
    if (activeTab === 'upcoming') return games.filter((g) => !g.releaseDate || g.releaseDate > today);
    if (activeTab === 'released') return games.filter((g) => g.releaseDate && g.releaseDate <= today);
    return [];
  }, [games, activeTab, today]);
  const years = useMemo(
    () => (activeTab === 'released' ? [...new Set(tabGames.map((g) => g.releaseDate.slice(0, 4)))].sort().reverse() : null),
    [tabGames, activeTab]
  );

  const filteredGames = useMemo(
    () => sortGames(filterGames(tabGames, filters, deferredSearch), sort, activeTab === 'released' ? 'desc' : 'asc'),
    [tabGames, filters, sort, deferredSearch, activeTab]
  );
  const [shown, sentinel] = useInfinite(filteredGames.length, PAGE_SIZE, `${activeTab}|${JSON.stringify(filters)}|${sort}|${deferredSearch}`);
  const visibleGames = useMemo(() => filteredGames.slice(0, shown), [filteredGames, shown]);

  // Search from the hero jumps to "released" sorted by popularity (most results live there)
  const onFeaturedSearch = (q) => {
    setActiveTab('released');
    setSort('popularity');
    setSearchQuery(q);
  };

  const groupByMonth = activeTab === 'upcoming' && sort === 'releaseDate';
  const ready = !loading && !error;

  return (
    <>
      <AnimatedBg />
      <Navbar activeTab={activeTab} setActiveTab={setActiveTab} />
      <main className="site-main">
        {loading && <div className="status-message"><span className="spinner" /> Loading {meta?.totalGames?.toLocaleString() || ''} games…</div>}
        {error && <div className="status-message is-error">Could not load the catalog ({error}).</div>}
        {ready && activeTab === 'featured' && (
          <>
            <HeroSection meta={meta} totalGames={games.length} onSearch={onFeaturedSearch} />
            <FeaturedPage games={games} onGameClick={openGame} />
          </>
        )}
        {ready && activeTab === 'rankings' && (
          <RankingsPage games={games} platforms={allPlatforms} genres={allGenres} dataSources={allDataSources} onGameClick={openGame} />
        )}
        {ready && (activeTab === 'upcoming' || activeTab === 'released') && (
          <div className="container page-container">
            <FilterSortBar
              platforms={allPlatforms}
              genres={allGenres}
              years={years}
              dataSources={allDataSources}
              filters={filters}
              onFilter={setFilters}
              sort={sort}
              onSort={setSort}
              searchQuery={searchQuery}
              onSearch={setSearchQuery}
              resultCount={filteredGames.length}
            />
            <GamesGrid games={visibleGames} onGameClick={openGame} groupByMonth={groupByMonth} />
            {shown < filteredGames.length && <div ref={sentinel} className="status-message small">Loading more games…</div>}
            {filteredGames.length === 0 && <div className="status-message small is-warning">No games found for your filter.</div>}
          </div>
        )}
      </main>
      <Footer meta={meta} />
      <GameModal gameId={modalId} indexEntry={byId.get(modalId)} open={!!modalId} onClose={closeGame} />
    </>
  );
}

export default App;
