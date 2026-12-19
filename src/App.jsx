import React, { useEffect, useState, useMemo, useCallback, useDeferredValue, useRef } from 'react';
import Navbar from './Navbar';
import HeroSection from './HeroSection';
import GamesGrid from './GamesGrid';
import GameModal from './GameModal';
import AnimatedBg from './AnimatedBg';
import FeaturedPage from './FeaturedPage';
import RankingsPage from './RankingsPage';
import FreePage from './FreePage';
import DocPage, { DOCS } from './DocPage';
import MoreGames from './MoreGames';
import { BRAND } from './brand';
import FilterSortBar from './FilterSortBar';
import Footer from './Footer';
import { filterGames, sortGames, onMyPlatforms } from './filters';
import MyPlatforms from './MyPlatforms';
import { searchGames } from './search';
import { loadIndex, loadTopIndex, loadMeta, todayIso } from './data';
import { useInfinite } from './useInfinite';
import { num } from './format';

const PAGE_SIZE = 24;
export const TABS = ['featured', 'upcoming', 'released', 'rankings', 'free', 'search', ...Object.keys(DOCS)];
const DEFAULT_SORT = { upcoming: 'releaseDate', released: 'releaseDate', search: 'relevance' };
// Upcoming and Released hide games nobody has heard of unless asked.
const defaultFilters = (tab) => (tab === 'upcoming' || tab === 'released' ? { notable: true } : {});
const MY_PLATFORMS_KEY = 'gamehub.myPlatforms';
const readMine = () => {
  try {
    return JSON.parse(localStorage.getItem(MY_PLATFORMS_KEY)) || [];
  } catch {
    return [];
  }
};

// URL hash routing (shareable, works on static hosting):
// #/upcoming, #/released, #/rankings, #/search/<query>, #/game/<id>
function parseHash() {
  const [, a, ...rest] = window.location.hash.split('/');
  if (a === 'game' && rest[0]) return { tab: null, gameId: decodeURIComponent(rest[0]) };
  if (a === 'search') return { tab: 'search', gameId: null, q: decodeURIComponent(rest.join('/') || '') };
  return { tab: TABS.includes(a) ? a : 'featured', gameId: null };
}

function App() {
  const [games, setGames] = useState([]);
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [complete, setComplete] = useState(false);
  const initial = useMemo(parseHash, []);
  const [activeTab, setActiveTabState] = useState(initial.tab || 'featured');
  const [modalId, setModalId] = useState(initial.gameId);
  const [filters, setFilters] = useState(() => defaultFilters(initial.tab));
  const [myPlatforms, setMyPlatformsState] = useState(readMine);
  const setMyPlatforms = useCallback((list) => {
    setMyPlatformsState(list);
    try {
      localStorage.setItem(MY_PLATFORMS_KEY, JSON.stringify(list));
    } catch {
      /* private mode: keep it for this visit only */
    }
  }, []);
  const [sort, setSort] = useState(DEFAULT_SORT[initial.tab] || 'releaseDate');
  const [searchQuery, setSearchQuery] = useState(initial.q || '');
  const deferredSearch = useDeferredValue(searchQuery);
  const lastTab = useRef(activeTab);
  const openedInApp = useRef(false);

  // Two-step load: a small index of the most relevant games paints the page
  // quickly, then the full catalogue replaces it in the background.
  useEffect(() => {
    let full = false;
    const fullIndex = loadIndex();
    loadMeta().then(setMeta, () => null);
    loadTopIndex()
      .then((top) => {
        if (!full) {
          setGames(top);
          setLoading(false);
        }
      })
      .catch(() => null);
    fullIndex
      .then((index) => {
        full = true;
        setGames(index);
        setComplete(true);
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
        if (h.tab === 'search') setSearchQuery(h.q || '');
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // every way of changing tab (buttons, links, Back) starts from that tab's defaults
  const prevTab = useRef(activeTab);
  useEffect(() => {
    if (activeTab !== 'search') lastTab.current = activeTab;
    if (prevTab.current === activeTab) return;
    prevTab.current = activeTab;
    setFilters(defaultFilters(activeTab));
    setSort(DEFAULT_SORT[activeTab] || 'releaseDate');
  }, [activeTab]);

  useEffect(() => {
    if (!modalId && !DOCS[activeTab]) document.title = `${BRAND.name} — every game, measured`;
  }, [activeTab, modalId]);

  const setActiveTab = useCallback((tab) => {
    window.location.hash = tab === 'featured' ? '/' : `/${tab}`;
    setActiveTabState(tab);
    setSearchQuery('');
    window.scrollTo({ top: 0 });
  }, []);

  // global search: every keystroke updates #/search/<q> without piling up history
  const onGlobalSearch = useCallback((q) => {
    setSearchQuery(q);
    setActiveTabState('search');
    setSort('relevance');
    const url = `#/search/${encodeURIComponent(q)}`;
    if (window.location.hash.startsWith('#/search')) history.replaceState(null, '', url);
    else history.pushState(null, '', url);
  }, []);

  const openGame = useCallback((game) => {
    openedInApp.current = true;
    window.location.hash = `/game/${encodeURIComponent(game.id)}`;
    setModalId(game.id);
  }, []);
  const closeGame = useCallback(() => {
    setModalId(null);
    // back to where the game was opened from (keeps the browser history tidy)
    if (openedInApp.current && window.location.hash.startsWith('#/game/')) window.history.back();
    else window.location.hash = activeTab === 'featured' ? '/' : activeTab === 'search' ? `/search/${encodeURIComponent(searchQuery)}` : `/${activeTab}`;
    openedInApp.current = false;
  }, [activeTab, searchQuery]);

  // Euro prices come from Steam (PC) and the Xbox Store: hide them when the visitor plays
  // only on platforms where that price does not apply (e.g. PlayStation, Switch).
  const myGames = useMemo(() => {
    if (!myPlatforms.length) return games;
    const pcPrices = myPlatforms.includes('PC');
    const xboxPrices = myPlatforms.includes('Xbox') || myPlatforms.includes('Game Pass');
    return games
      .filter((g) => onMyPlatforms(g, myPlatforms))
      .map((g) =>
        pcPrices || (xboxPrices && g.eurXbox) || (g.eur == null && !g.discount)
          ? g
          : { ...g, eur: null, eurXbox: false, eurCut: 0, discount: 0, priceHidden: true }
      );
  }, [games, myPlatforms]);

  const allPlatforms = useMemo(() => {
    const counts = {};
    myGames.forEach((g) => g.platforms.forEach((p) => (counts[p] = (counts[p] || 0) + 1)));
    return Object.keys(counts).filter((p) => counts[p] >= 20).sort((a, b) => counts[b] - counts[a]);
  }, [myGames]);
  const allGenres = useMemo(() => {
    const counts = {};
    games.forEach((g) => g.genres.forEach((x) => (counts[x] = (counts[x] || 0) + 1)));
    return Object.keys(counts).filter((x) => counts[x] >= 20).sort();
  }, [games]);
  const byId = useMemo(() => new Map(games.map((g) => [g.id, g])), [games]);

  const today = todayIso();
  const tabGames = useMemo(() => {
    if (activeTab === 'upcoming') return myGames.filter((g) => !g.releaseDate || g.releaseDate > today);
    if (activeTab === 'released') return myGames.filter((g) => g.releaseDate && g.releaseDate <= today);
    if (activeTab === 'search') return games; // a search should find the game whatever the platform
    return [];
  }, [games, myGames, activeTab, today]);
  const years = useMemo(
    () => (activeTab !== 'upcoming' ? [...new Set(tabGames.filter((g) => g.releaseDate && g.releaseDate <= today).map((g) => g.releaseDate.slice(0, 4)))].sort().reverse() : null),
    [tabGames, activeTab, today]
  );

  const filteredGames = useMemo(() => {
    const q = deferredSearch.trim();
    const matched = q ? searchGames(tabGames, q) : tabGames; // relevance order
    const filtered = filterGames(matched, filters);
    if (sort === 'relevance' && q) return filtered;
    return sortGames(filtered, sort === 'relevance' ? 'popularity' : sort, activeTab === 'upcoming' ? 'asc' : 'desc');
  }, [tabGames, filters, sort, deferredSearch, activeTab]);
  const [shown, sentinel] = useInfinite(filteredGames.length, PAGE_SIZE, `${activeTab}|${JSON.stringify(filters)}|${sort}|${deferredSearch}`);
  const visibleGames = useMemo(() => filteredGames.slice(0, shown), [filteredGames, shown]);

  const groupByMonth = activeTab === 'upcoming' && sort === 'releaseDate' && !deferredSearch;
  const ready = !loading && !error;
  const listTab = activeTab === 'upcoming' || activeTab === 'released' || activeTab === 'search';

  return (
    <>
      <AnimatedBg />
      <a className="skip-link" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
      <Navbar activeTab={activeTab} setActiveTab={setActiveTab} searchQuery={searchQuery} onSearch={onGlobalSearch} total={games.length} />
      <main className="site-main" id="main" tabIndex={-1}>
        {loading && !DOCS[activeTab] && <div className="status-message"><span className="spinner" /> Loading {meta?.totalGames ? num(meta.totalGames) : ''} games…</div>}
        {error && <div className="status-message is-error">Could not load the catalog ({error}).</div>}
        {DOCS[activeTab] && <DocPage page={activeTab} />}
        {ready && activeTab !== 'search' && !DOCS[activeTab] && <MyPlatforms value={myPlatforms} onChange={setMyPlatforms} />}
        {ready && !complete && activeTab !== 'featured' && (
          <div className="status-message small"><span className="spinner" /> Showing the {num(games.length)} most popular games, the full catalogue is still loading…</div>
        )}
        {ready && activeTab === 'featured' && (
          <>
            <HeroSection meta={meta} totalGames={games.length} games={myGames} onSearch={onGlobalSearch} onGameClick={openGame} onShowAll={setActiveTab} />
            <FeaturedPage games={myGames} onGameClick={openGame} onShowAll={setActiveTab} />
          </>
        )}
        {ready && activeTab === 'rankings' && (
          <RankingsPage games={myGames} platforms={allPlatforms} genres={allGenres} onGameClick={openGame} />
        )}
        {ready && activeTab === 'free' && <FreePage games={myGames} allGames={games} myPlatforms={myPlatforms} onGameClick={openGame} />}
        {ready && listTab && (
          <div className="container page-container">
            {activeTab === 'search' && (
              <header className="page-header">
                <h1>{deferredSearch ? `Results for “${deferredSearch}”` : 'Search'}</h1>
                {!deferredSearch && <p>Type a game name above: abbreviations (gta 6, re4, bg3), roman numerals and small typos are fine.</p>}
              </header>
            )}
            {(activeTab !== 'search' || deferredSearch) && (
              <FilterSortBar
                platforms={allPlatforms}
                genres={allGenres}
                years={years}
                defaults={defaultFilters(activeTab)}
                filters={filters}
                onFilter={setFilters}
                sort={sort}
                onSort={setSort}
                searchQuery={activeTab === 'search' ? null : searchQuery}
                onSearch={setSearchQuery}
                resultCount={filteredGames.length}
                sorts={activeTab === 'upcoming' ? ['releaseDate', 'hype', 'popularity', 'name'] : activeTab === 'search' ? ['relevance', 'score', 'popularity', 'releaseDate', 'price', 'priceHigh', 'name'] : ['releaseDate', 'score', 'trend', 'popularity', 'critic', 'user', 'deal', 'price', 'priceHigh', 'name']}
                tab={activeTab}
              />
            )}
            <GamesGrid games={visibleGames} onGameClick={openGame} groupByMonth={groupByMonth} />
            {shown < filteredGames.length && <div ref={sentinel} className="status-message small">Loading more games…</div>}
            {filteredGames.length === 0 && (activeTab !== 'search' || deferredSearch) && (
              <div className="status-message small is-warning">No rated games found. Try fewer words or another spelling.</div>
            )}
            {activeTab === 'search' && shown >= filteredGames.length && <MoreGames query={deferredSearch} />}
          </div>
        )}
      </main>
      <Footer meta={meta} onNavigate={setActiveTab} />
      <GameModal gameId={modalId} indexEntry={byId.get(modalId)} open={!!modalId} onClose={closeGame} byId={byId} onOpen={openGame} />
    </>
  );
}

export default App;
