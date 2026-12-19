import React, { useEffect, useState, useMemo, useCallback } from 'react';
import Navbar from './Navbar';
import HeroSection from './HeroSection';
import GamesGrid from './GamesGrid';
import GameModal from './GameModal';
import AnimatedBg from './AnimatedBg';
import FeaturedPage from './FeaturedPage';
import FilterSortBar from './FilterSortBar';
import Footer from './Footer';
import { filterGames, sortGames } from './filters';
import { loadIndex, loadMeta, todayIso } from './data';

const PAGE_SIZE = 24;
const TABS = ['featured', 'upcoming', 'released'];
const DEFAULT_SORT = { upcoming: 'releaseDate', released: 'releaseDate' };

// URL hash routing: #/upcoming, #/released, #/game/<id> (shareable links, works on static hosting)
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
  const [showCount, setShowCount] = useState(PAGE_SIZE);
  const [searchQuery, setSearchQuery] = useState('');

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

  const filteredGames = useMemo(() => {
    if (activeTab === 'featured') return [];
    const today = todayIso();
    let result =
      activeTab === 'upcoming'
        ? games.filter((g) => !g.releaseDate || g.releaseDate > today)
        : games.filter((g) => g.releaseDate && g.releaseDate <= today);
    result = filterGames(result, filters, searchQuery);
    return sortGames(result, sort, activeTab === 'released' ? 'desc' : 'asc');
  }, [games, activeTab, filters, sort, searchQuery]);

  const visibleGames = useMemo(() => filteredGames.slice(0, showCount), [filteredGames, showCount]);

  useEffect(() => {
    if (activeTab === 'featured') return;
    function onScroll() {
      if (window.innerHeight + window.scrollY >= document.body.offsetHeight - 800) {
        setShowCount((c) => Math.min(c + PAGE_SIZE, filteredGames.length));
      }
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [activeTab, filteredGames.length]);

  useEffect(() => setShowCount(PAGE_SIZE), [activeTab, filters, sort, searchQuery]);

  // Global search from the featured page jumps to "released" (most results live there)
  const onFeaturedSearch = (q) => {
    setActiveTab('released');
    setSort('popularity');
    setSearchQuery(q);
  };

  const groupByMonth = activeTab === 'upcoming' && sort === 'releaseDate';

  return (
    <>
      <AnimatedBg />
      <Navbar activeTab={activeTab} setActiveTab={setActiveTab} />
      {loading && <div className="status-message">Loading games…</div>}
      {error && <div className="status-message is-error">Could not load the catalog ({error}).</div>}
      {!loading && !error && activeTab === 'featured' && (
        <>
          <HeroSection meta={meta} totalGames={games.length} onSearch={onFeaturedSearch} />
          <FeaturedPage games={games} onGameClick={openGame} />
        </>
      )}
      {!loading && !error && activeTab !== 'featured' && (
        <>
          <div className="container" style={{ marginTop: 28 }}>
            <FilterSortBar
              platforms={allPlatforms}
              genres={allGenres}
              dataSources={allDataSources}
              filters={filters}
              onFilter={setFilters}
              sort={sort}
              onSort={setSort}
              searchQuery={searchQuery}
              onSearch={setSearchQuery}
              resultCount={filteredGames.length}
            />
          </div>
          <section>
            <div className="container">
              <GamesGrid games={visibleGames} onGameClick={openGame} groupByMonth={groupByMonth} />
              {visibleGames.length < filteredGames.length && <div className="status-message small">Scroll for more games…</div>}
              {visibleGames.length === 0 && <div className="status-message small is-warning">No games found for your filter.</div>}
            </div>
          </section>
        </>
      )}
      <Footer meta={meta} />
      <GameModal gameId={modalId} indexEntry={games.find((g) => g.id === modalId)} open={!!modalId} onClose={closeGame} />
    </>
  );
}

export default App;
