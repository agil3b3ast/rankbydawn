import React, { useEffect, useMemo, useState } from 'react';
import { safeHref } from './safe.js';
import GamesGrid from './GamesGrid';
import { ScoreBadge } from './Badges';
import { loadFree, todayIso } from './data';
import { isFree, isNotable, rankScoreOf, playInterest } from './filters';
import { normalizeGiveaway } from '../pipeline/lib/giveaways.js';
import { normTitle } from '../pipeline/lib/util.js';

// the catalogue has a few duplicates (same game listed twice by IGDB): keep the best-known one
function dedupe(list) {
  const best = new Map();
  for (const g of list) {
    const k = normTitle(g.name);
    if (!best.has(k) || g.popularity > best.get(k).popularity) best.set(k, g);
  }
  return [...best.values()];
}
// enough people played it for a ranking by score or date to mean something
const hasAudience = (g) => g.rating.count >= 300 || g.playing || ((g.hot ?? 0) >= 95 && g.rating.count >= 50);

// Free games in one place:
//  1. free to keep for a limited time (GamerPower live, daily copy as fallback; Epic's next games)
//  2. the free-to-play games most worth playing right now
//  3. games that recently became free (went free-to-play, or new free-to-play releases)
const GAMERPOWER = 'https://www.gamerpower.com/api/giveaways?type=game';
const DAY = 86400000;
const STEP = 24;

// store → platform family, for the "My platforms" preference
const FAMILY = [
  [/PlayStation/, 'PlayStation'],
  [/Xbox/, 'Xbox'],
  [/Switch/, 'Switch'],
  [/mobile|Mobile/, 'Mobile']
];
const familyOf = (store) => FAMILY.find(([re]) => re.test(store))?.[1] || 'PC';

const fmtDay = (iso) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
// Epic gives exact times: "today, 17:00" / "Sat 20 Dec, 17:00" in the visitor's time zone
const fmtStart = (iso) => {
  const d = new Date(iso);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? `today, ${time}` : `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${time}`;
};
function endsLabel(ends) {
  if (!ends) return 'No deadline announced';
  if (ends.length > 10) {
    const h = (Date.parse(ends) - Date.now()) / 3600000;
    if (h <= 0) return 'Ended';
    if (h < 24) return `Ends in ${Math.max(1, Math.round(h))} h`;
  }
  const days = Math.round((Date.parse(ends.slice(0, 10)) - Date.parse(todayIso())) / DAY);
  if (days < 0) return 'Ended';
  if (days === 0) return 'Ends today';
  if (days === 1) return 'Ends tomorrow';
  if (days <= 6) return `${days} days left`;
  return `Until ${fmtDay(ends)}`;
}
const worthValue = (w) => Number(String(w || '').replace(/[^0-9.]/g, '')) || 0;

function useGiveaways() {
  const [state, setState] = useState({ list: null, epic: [], live: false, at: null });
  useEffect(() => {
    let alive = true;
    loadFree()
      .then((f) => alive && setState((s) => (s.live ? { ...s, epic: f.epic || [] } : { list: f.giveaways || [], epic: f.epic || [], live: false, at: f.generatedAt })))
      .catch(() => alive && setState((s) => (s.list ? s : { ...s, list: [] })));
    // live list: giveaways start and end every day
    fetch(GAMERPOWER)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
      .then((list) => {
        if (!alive || !Array.isArray(list)) return;
        setState((s) => ({ ...s, list: list.filter((g) => g.status === 'Active').map(normalizeGiveaway), live: true, at: new Date().toISOString() }));
      })
      .catch(() => null);
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

function GiveawayCard({ item, game, onGameClick, upcoming }) {
  const ends = upcoming ? null : endsLabel(item.ends);
  const urgent = /h$|today|tomorrow/.test(ends || '');
  const score = game?.rating?.score;
  return (
    <article className="giveaway">
      <div className="giveaway-figure">
        {item.image || game?.image ? <img src={item.image || game.image} alt="" loading="lazy" decoding="async" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} /> : null}
        <span className="giveaway-store">{item.store || 'Epic Games Store'}</span>
        {score > 0 && (
          <span className="giveaway-score">
            <ScoreBadge score={score} conf={game.conf} size="sm" />
          </span>
        )}
      </div>
      <div className="giveaway-body">
        <h3 className="giveaway-title">{item.title}</h3>
        <p className="giveaway-meta">
          {item.worth && <span>Worth <s>{item.worth}</s></span>}
          {upcoming ? (
            <span className="giveaway-when">Free from {fmtStart(item.starts)}</span>
          ) : (
            <span className={`giveaway-when ${urgent ? 'is-urgent' : ''}`}>{ends}</span>
          )}
        </p>
        <div className="giveaway-actions">
          {!upcoming && (
            <a className="giveaway-get" href={safeHref(item.url)} target="_blank" rel="noopener noreferrer">
              Get it free ↗
            </a>
          )}
          {game && (
            <button type="button" className="giveaway-more" onClick={() => onGameClick(game)}>
              Details
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

const F2P_SORTS = {
  now: ['Most interesting now', (a, b) => playInterest(b) - playInterest(a)],
  score: ['Best rated', (a, b) => rankScoreOf(b) - rankScoreOf(a) || (b.hot ?? 0) - (a.hot ?? 0)],
  newest: ['Newest', (a, b) => (b.releaseDate || '').localeCompare(a.releaseDate || '')]
};

export default function FreePage({ games, allGames, myPlatforms, onGameClick }) {
  const { list: rawList, epic, live, at } = useGiveaways();
  // giveaways start and end at a set time (Epic: 17:00 CET): re-check the clock every minute
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const list = useMemo(() => {
    if (!rawList) return null;
    const t = (e) => Date.parse(e.starts || '') || 0;
    const end = (e) => Date.parse(e.ends || '') || 0;
    const mystery = (e) => /^mystery game/i.test(e.title);
    const epicLive = (epic || []).filter((e) => !mystery(e) && t(e) <= now && end(e) > now);
    const epicOver = new Set((epic || []).filter((e) => end(e) && end(e) <= now).map((e) => normTitle(e.title)));
    const liveByTitle = new Map(epicLive.map((e) => [normTitle(e.title), e]));
    const day = new Date(now).toISOString().slice(0, 10);
    const kept = rawList
      .filter((g) => !(g.store === 'Epic Games Store' && epicOver.has(normTitle(g.title)) && !liveByTitle.has(normTitle(g.title))))
      .filter((g) => !(g.ends && g.ends.length === 10 && g.ends < day))
      // Epic's own feed knows the exact hour the offer ends
      .map((g) => (g.store === 'Epic Games Store' && liveByTitle.has(normTitle(g.title)) ? { ...g, ends: liveByTitle.get(normTitle(g.title)).ends } : g));
    const known = new Set(kept.map((g) => normTitle(g.title)));
    const added = epicLive
      .filter((e) => !known.has(normTitle(e.title)))
      .map((e) => ({ id: `epic-${normTitle(e.title)}`, title: e.title, store: 'Epic Games Store', platforms: 'PC', worth: e.worth, image: e.image, ends: e.ends, url: e.url }));
    return [...added, ...kept];
  }, [rawList, epic, now]);
  const [sort, setSort] = useState('now');
  const [shown, setShown] = useState(STEP);
  const [allGiveaways, setAllGiveaways] = useState(false);
  const today = todayIso();

  // giveaways name the game, not our id: match them by normalised title
  const byTitle = useMemo(() => {
    const m = new Map();
    for (const g of [...allGames].sort((a, b) => b.popularity - a.popularity)) {
      const k = normTitle(g.name);
      if (k && !m.has(k)) m.set(k, g);
    }
    return m;
  }, [allGames]);
  const gameFor = (item) => byTitle.get(normTitle(item.title)) || null;

  const giveaways = useMemo(() => {
    if (!list) return null;
    const mine = myPlatforms?.length ? new Set(myPlatforms) : null;
    return list
      .filter((g) => !mine || mine.has(familyOf(g.store)) || (mine.has('Game Pass') && mine.size === 1))
      .map((g) => ({ item: g, game: gameFor(g) }))
      .sort((a, b) => {
        const ia = a.game ? rankScoreOf(a.game) + (a.game.hot ?? 0) / 2 : 0;
        const ib = b.game ? rankScoreOf(b.game) + (b.game.hot ?? 0) / 2 : 0;
        return ib - ia || worthValue(b.item.worth) - worthValue(a.item.worth);
      });
  }, [list, byTitle, myPlatforms]);
  const upcomingEpic = (epic || []).filter((e) => (Date.parse(e.starts || '') || 0) > now);
  const epicNext = upcomingEpic.filter((e) => !/^mystery game/i.test(e.title));
  const epicMystery = upcomingEpic.filter((e) => /^mystery game/i.test(e.title)).length;

  const f2p = useMemo(
    () =>
      dedupe(games.filter((g) => isFree(g) && !g.adult && g.releaseDate && g.releaseDate <= today && isNotable(g) && (sort === 'now' || hasAudience(g))))
        .sort(F2P_SORTS[sort][1]),
    [games, sort, today]
  );
  const recent = useMemo(() => {
    const since = new Date(Date.now() - 120 * DAY).toISOString().slice(0, 10);
    // a real audience, not one of the hundreds of tiny free releases each month
    const noticed = (g) => g.rating.count >= 1000 || g.hype >= 20 || ((g.hot ?? 0) >= 97 && g.rating.count >= 200);
    const went = games.filter((g) => g.wentFree && !g.adult).map((g) => ({ g, date: g.wentFree, kind: 'went' }));
    const launched = games
      .filter((g) => isFree(g) && !g.wentFree && !g.adult && g.releaseDate >= since && g.releaseDate <= today && noticed(g))
      .map((g) => ({ g, date: g.releaseDate, kind: 'new' }));
    return [...went, ...launched].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);
  }, [games, today]);

  const visibleGiveaways = giveaways && (allGiveaways ? giveaways : giveaways.slice(0, 12));

  return (
    <div className="container page-container free-page">
      <header className="page-header">
        <h1>Free games</h1>
        <p>Games you can keep if you claim them in time, the free-to-play games most worth your time, and games that just became free.</p>
      </header>
      <nav className="free-jump" aria-label="Sections">
        <a href="#free-keep" onClick={(e) => { e.preventDefault(); document.getElementById('free-keep')?.scrollIntoView({ behavior: 'smooth' }); }}>
          Free to keep{giveaways ? ` · ${giveaways.length}` : ''}
        </a>
        <a href="#free-play" onClick={(e) => { e.preventDefault(); document.getElementById('free-play')?.scrollIntoView({ behavior: 'smooth' }); }}>
          Free to play · {f2p.length}
        </a>
        <a href="#free-recent" onClick={(e) => { e.preventDefault(); document.getElementById('free-recent')?.scrollIntoView({ behavior: 'smooth' }); }}>
          Recently free · {recent.length}
        </a>
      </nav>

      <section id="free-keep" className="free-section">
        <h2 className="showcase-title">Free to keep, for a limited time</h2>
        <p className="showcase-subtitle">
          Claim them before the deadline and they stay in your library for good.{' '}
          {live ? <small className="live-dot">live</small> : at ? <small className="muted">list of {fmtDay(at)}</small> : null}
        </p>
        {!giveaways && <p className="status-message small"><span className="spinner" /> Checking today’s giveaways…</p>}
        {giveaways && giveaways.length === 0 && <p className="muted">No giveaways on your platforms right now. New ones appear almost every day.</p>}
        {giveaways && giveaways.length > 0 && (
          <div className="giveaway-grid">
            {visibleGiveaways.map(({ item, game }) => <GiveawayCard key={item.id || item.title} item={item} game={game} onGameClick={onGameClick} />)}
          </div>
        )}
        {giveaways && giveaways.length > 12 && !allGiveaways && (
          <button type="button" className="show-more" onClick={() => setAllGiveaways(true)}>Show all {giveaways.length} giveaways</button>
        )}
        {(epicNext.length > 0 || epicMystery > 0) && (!myPlatforms?.length || myPlatforms.includes('PC')) && (
          <>
            <h3 className="free-sub">Next on the Epic Games Store</h3>
            <div className="giveaway-grid">
              {epicNext.map((e) => <GiveawayCard key={e.title} item={{ ...e, store: 'Epic Games Store' }} game={gameFor(e)} onGameClick={onGameClick} upcoming />)}
            </div>
            {epicMystery > 0 && <p className="muted">Plus {epicMystery === 1 ? 'a mystery game' : `${epicMystery} mystery games`}: Epic reveals {epicMystery === 1 ? 'it' : 'them'} on the day.</p>}
          </>
        )}
        <p className="muted free-credit">
          Giveaways via <a href="https://www.gamerpower.com" target="_blank" rel="noopener noreferrer">GamerPower</a> and the Epic Games Store. Some need a free store account.
        </p>
      </section>

      <section id="free-play" className="free-section">
        <div className="free-head">
          <h2 className="showcase-title">The best free-to-play games right now</h2>
          <div className="seg" role="group" aria-label="Sort free-to-play games">
            {Object.entries(F2P_SORTS).map(([k, [label]]) => (
              <button key={k} type="button" className={sort === k ? 'is-on' : ''} aria-pressed={sort === k} onClick={() => { setSort(k); setShown(STEP); }}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <p className="showcase-subtitle">
          {sort === 'now'
            ? 'Ranked by how many people play them now and how good critics and players say they are.'
            : sort === 'score'
              ? 'Ranked by our cross-source score: critics and players, weighted by how many reviewed them.'
              : 'The latest free-to-play releases that people are noticing.'}
        </p>
        <GamesGrid games={f2p.slice(0, shown)} onGameClick={onGameClick} />
        {shown < f2p.length && (
          <button type="button" className="show-more" onClick={() => setShown(shown + STEP * 2)}>Show more ({f2p.length - shown} left)</button>
        )}
      </section>

      <section id="free-recent" className="free-section">
        <h2 className="showcase-title">Recently free</h2>
        <p className="showcase-subtitle">Games that dropped their price to free-to-play, and new free-to-play releases of the last four months.</p>
        {recent.length === 0 ? (
          <p className="muted">Nothing new this season.</p>
        ) : (
          <ol className="free-timeline">
            {recent.map(({ g, date, kind }) => (
              <li key={g.id}>
                <button type="button" onClick={() => onGameClick(g)}>
                  <time dateTime={date}>{fmtDay(date)}</time>
                  {g.image ? <img src={g.image} alt="" loading="lazy" decoding="async" /> : <span className="ft-img" />}
                  <span className="ft-name">
                    <b>{g.name}</b>
                    <small>{kind === 'went' ? 'Went free-to-play' : 'New free-to-play release'}{g.genres[0] ? ` · ${g.genres[0]}` : ''}</small>
                  </span>
                  {g.rating.score > 0 && <ScoreBadge score={g.rating.score} conf={g.conf} size="sm" />}
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
