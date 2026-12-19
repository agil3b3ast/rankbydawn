import React, { useState, useEffect, useRef } from 'react';
import { safeHref } from './safe.js';
import CinematicHero from './CinematicHero';
import { loadGame, SOURCE_LABELS, GAMEPASS_LABELS, CRACK_LABELS, todayIso } from './data';
import { releaseLabel, fmtDate, fmtDateTime, num, yearOf, scoreWords } from './format';
import { MetricsPanel, CrackPanel } from './MetricsPanel';
import { ScoreBadge } from './Badges';
import LiveDeals from './LiveDeals';
import Community from './Community';
import SponsorSlot from './SponsorSlot';
import { keyShopLinks } from './monetization';
import { fmtEur } from './filters';
import { BRAND } from './brand';

function FieldRow({ label, value }) {
  if (value == null || value === '' || (Array.isArray(value) && !value.length)) return null;
  return (
    <p className="field-row">
      <strong>{label}</strong>
      <span>{Array.isArray(value) ? value.join(', ') : value}</span>
    </p>
  );
}

function LinkButtons({ title, links }) {
  if (!links.length) return null;
  return (
    <div className="link-block">
      <strong className="link-block-title">{title}</strong>
      <div className="link-buttons">
        {links.map((link) => (
          <a key={link.url} href={safeHref(link.url)} target="_blank" rel={link.affiliate ? 'sponsored noopener noreferrer' : 'noopener noreferrer'} className="link-button" title={link.title}>
            {link.name}
            {link.affiliate && <span className="aff" title="Affiliate link: we may earn a small commission, at no extra cost to you">ADV</span>}
          </a>
        ))}
      </div>
    </div>
  );
}

// Small versions for the strip; the lightbox loads the full-size picture.
export const thumbOf = (src) =>
  src
    .replace(/\.1920x1080\.jpg/, '.600x338.jpg')
    .replace(/\/t_(screenshot_huge|screenshot_big|1080p|720p|original)\//, '/t_screenshot_med/')
    .replace('media.rawg.io/media/screenshots/', 'media.rawg.io/media/resize/640/-/screenshots/')
    .replace('media.rawg.io/media/games/', 'media.rawg.io/media/resize/640/-/games/');

function Screenshots({ screenshots }) {
  const [selected, setSelected] = useState(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => setLoaded(false), [selected]);
  useEffect(() => setSelected(null), [screenshots]);
  useEffect(() => {
    if (selected === null) return;
    const onKey = (e) => {
      if (e.key === 'ArrowRight') setSelected((s) => Math.min(screenshots.length - 1, s + 1));
      if (e.key === 'ArrowLeft') setSelected((s) => Math.max(0, s - 1));
      if (e.key === 'Escape') { e.stopPropagation(); setSelected(null); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [selected, screenshots]);
  // swipe on phones
  const touch = useRef(null);
  if (!screenshots?.length) return null;
  return (
    <div className="modal-section">
      <h2>Screenshots</h2>
      <div className="screenshot-strip">
        {screenshots.map((src, i) => (
          <button key={src} type="button" className="shot-btn" onClick={() => setSelected(i)} aria-label={`Open screenshot ${i + 1}`}>
            <img src={thumbOf(src)} alt="" loading="lazy" decoding="async" onError={(e) => (e.currentTarget.parentElement.style.display = 'none')} />
          </button>
        ))}
      </div>
      {selected !== null && (
        <div
          className="lightbox"
          role="dialog"
          aria-label={`Screenshot ${selected + 1} of ${screenshots.length}`}
          onClick={() => setSelected(null)}
          onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
          onTouchEnd={(e) => {
            const dx = e.changedTouches[0].clientX - (touch.current ?? 0);
            if (Math.abs(dx) > 50) setSelected((s) => Math.max(0, Math.min(screenshots.length - 1, s + (dx < 0 ? 1 : -1))));
          }}
        >
          {!loaded && <span className="spinner lightbox-spinner" aria-label="Loading" />}
          <img
            key={screenshots[selected]}
            src={screenshots[selected]}
            alt={`Screenshot ${selected + 1}`}
            className={loaded ? '' : 'is-loading'}
            onLoad={() => setLoaded(true)}
            onError={() => setLoaded(true)}
            onClick={(e) => e.stopPropagation()}
          />
          <div className="lightbox-nav" onClick={(e) => e.stopPropagation()}>
            <button disabled={selected === 0} onClick={() => setSelected(selected - 1)} aria-label="Previous">←</button>
            <span>{selected + 1} / {screenshots.length}</span>
            <button disabled={selected === screenshots.length - 1} onClick={() => setSelected(selected + 1)} aria-label="Next">→</button>
            <button onClick={() => setSelected(null)}>✕ Close</button>
          </div>
        </div>
      )}
    </div>
  );
}

function YouTubeVideo({ video, poster }) {
  const [playing, setPlaying] = useState(false);
  if (playing) {
    return (
      <div className="video-frame">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1`}
          title={video.name || 'Trailer'}
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
        />
      </div>
    );
  }
  return (
    <button className="video-thumb" onClick={() => setPlaying(true)} title={video.name}>
      {/* our own screenshot as poster: nothing loads from YouTube until the visitor clicks play */}
      {poster ? <img src={poster} alt="" loading="lazy" /> : <span className="video-thumb-blank" />}
      <span className="play-icon">▶</span>
      {video.name && <span className="video-name">{video.name}</span>}
    </button>
  );
}

/** "Trailer, Trailer, Trailer" → "Trailer, Trailer 2, Trailer 3". */
function numberDuplicateNames(list) {
  const seen = {};
  return list.map((v) => {
    const n = (v.name || 'Trailer').trim();
    seen[n] = (seen[n] || 0) + 1;
    return { ...v, name: seen[n] > 1 ? `${n} ${seen[n]}` : n };
  });
}

function Videos({ videos, posters = [] }) {
  const yt = numberDuplicateNames(videos.filter((v) => v.type === 'youtube').slice(0, 6));
  const steam = videos.filter((v) => v.type === 'steam' && v.url).slice(0, 2);
  if (!yt.length && !steam.length) return null;
  return (
    <div className="modal-section">
      <h2>Trailers & videos</h2>
      <div className="video-grid">
        {yt.map((v, i) => <YouTubeVideo key={v.id} video={v} poster={posters.length ? thumbOf(posters[i % posters.length]) : null} />)}
        {steam.map((v) => (
          <div key={v.url} className="video-frame">
            <video controls preload="none" poster={v.thumb} src={v.url} />
          </div>
        ))}
      </div>
      {yt.length > 0 && <p className="yt-note">Videos with ▶ play from YouTube (Google): clicking loads YouTube, which may store data on your device. <a href="#/privacy">Privacy</a></p>}
    </div>
  );
}

/** One row per date (and kind of release), platforms grouped: no repeated dates. */
function ReleaseDates({ dates }) {
  if (!dates?.length) return null;
  const rows = new Map();
  for (const d of dates) {
    const key = `${d.date}|${d.kind || ''}`;
    if (!rows.has(key)) rows.set(key, { date: d.date, kind: d.kind, precision: d.precision, platforms: [] });
    rows.get(key).platforms.push(d.platform);
  }
  const list = [...rows.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (list.length === 1 && !list[0].kind) return null; // already in the header
  return (
    <div className="modal-section">
      <h2>Release dates</h2>
      <ul className="release-rows">
        {list.map((r) => (
          <li key={`${r.date}${r.kind}`}>
            <span className="rd-date">{releaseLabel(r.date, r.precision || 'day')}</span>
            {r.kind && <span className="rd-kind">{r.kind === 'Advanced access' ? 'Early access (premium editions)' : r.kind}</span>}
            <span className="rd-platforms">{r.platforms.join(', ')}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SimilarGames({ ids, byId, onOpen }) {
  const list = (ids || []).map((id) => byId?.get(id)).filter(Boolean).slice(0, 8);
  if (!list.length) return null;
  return (
    <div className="modal-section">
      <h2>If you like this game</h2>
      <div className="similar-strip">
        {list.map((g) => (
          <button key={g.id} className="similar-card" onClick={() => onOpen(g)}>
            <img src={g.image} alt="" loading="lazy" />
            <span className="similar-name">{g.name}</span>
            <span className="similar-meta">
              {yearOf(g.releaseDate) || 'TBA'}
              {g.rating?.score ? ` · ${g.rating.score}` : ''}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Requirements({ req }) {
  if (!req?.minimum) return null;
  return (
    <details className="modal-section requirements">
      <summary><h2>PC system requirements</h2></summary>
      <div className="req-cols">
        <div><h3>Minimum</h3><p>{req.minimum}</p></div>
        {req.recommended && <div><h3>Recommended</h3><p>{req.recommended}</p></div>}
      </div>
    </details>
  );
}

// Steam "About" texts are sometimes all caps marketing; fall back to IGDB's summary.
const shouting = (t) => {
  const letters = (t || '').replace(/[^A-Za-z]/g, '');
  return letters.length > 80 && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.5;
};

// Official stores first, then key price comparison (never for free games).
function buyLinks(game) {
  const links = game.stores.map((s) => ({ ...s }));
  if (game.price !== 'Free' && !game.f2p) links.push(...keyShopLinks(game.name));
  return links;
}

function usefulLinks(game) {
  const q = encodeURIComponent(game.name);
  const links = [
    { name: 'YouTube', url: `https://www.youtube.com/results?search_query=${q}+trailer`, icon: '' },
    { name: 'HowLongToBeat', url: `https://howlongtobeat.com/?q=${q}`, icon: '' },
    { name: 'IsThereAnyDeal', url: `https://isthereanydeal.com/search/?q=${q}`, icon: '' }
  ];
  if (!game.links?.metacritic) links.push({ name: 'Metacritic', url: `https://www.metacritic.com/search/${q}/`, icon: '' });
  if (!game.links?.opencritic) links.push({ name: 'OpenCritic', url: `https://opencritic.com/search?q=${q}`, icon: '' });
  if (game.platforms?.includes('PC')) links.push({ name: 'PCGamingWiki', url: `https://www.pcgamingwiki.com/w/index.php?search=${q}`, icon: '' });
  return links;
}

function GameHead({ g, game }) {
  const today = todayIso();
  const released = g.releaseDate && g.releaseDate <= today;
  const ageRatings = game?.ageRatings || {};
  const crack = game?.crack;
  const c = crack && CRACK_LABELS[crack.status];
  const score = game?.metrics?.hub ?? g.rating?.score;
  const earlyAccess = game?.earlyAccess;
  return (
    <div className="game-head">
      <img className="game-cover" src={game?.images?.cover || g.image} alt="" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
      <div className="game-head-main">
        <p className="game-byline">
          {[yearOf(g.releaseDate), game?.developers?.[0], game?.publishers?.[0] !== game?.developers?.[0] && game?.publishers?.[0]].filter(Boolean).join(' · ')}
        </p>
        <div className="chips">
          {(g.platforms || []).map((p) => <span key={p} className="chip">{p}</span>)}
        </div>
        <div className="chips">
          {(g.genres || []).slice(0, 4).map((x) => <span key={x} className="chip chip-genre">{x}</span>)}
        </div>
        {game?.summary && <p className="game-summary">{game.summary}</p>}
        <div className="quick-facts">
          <span className="fact">
            {game?.fullRelease ? (
              <>
                In early access since {fmtDate(g.releaseDate)}
                <small> · full release {releaseLabel(game.fullRelease.date, game.fullRelease.precision)}</small>
              </>
            ) : (
              <>
                {released ? 'Released ' : 'Release: '}
                {releaseLabel(g.releaseDate, g.releaseDatePrecision)}
                {earlyAccess && <small> (early access {fmtDate(earlyAccess)})</small>}
              </>
            )}
          </span>
          {score > 0 && (
            <span className="fact fact-score">
              <ScoreBadge score={score} conf={game?.metrics?.confidence ?? g.conf} size="sm" /> {scoreWords(score)}
            </span>
          )}
          {!g.price && g.f2p && <span className="fact">Free to play</span>}
          {g.price === 'Free' && (
            <span className="fact">
              {g.wentFree ? `Free to play since ${fmtDate(g.wentFree.since || g.wentFree)}${g.wentFree.was ? ` (was ${g.wentFree.was})` : ''}` : 'Free to play'}
            </span>
          )}
          {g.price !== 'Free' && !g.f2p && (game?.pricesEur ? Object.entries(game.pricesEur) : g.eur != null ? [[g.eurXbox ? 'xbox' : 'steam', { cents: g.eur, discount: g.eurCut }]] : []).map(([store, p]) => (
            <span className="fact" key={store} title="Today's price in the Italian store">
              {fmtEur(p.cents)} on {store === 'xbox' ? 'Xbox Store' : 'Steam'}
              {p.discount > 0 && <small> −{p.discount}%{p.originalCents ? `, was ${fmtEur(p.originalCents)}` : ''}</small>}
            </span>
          ))}
          {(g.gamePass || []).map((l) => <span key={l} className="fact gp">{GAMEPASS_LABELS[l] || l}</span>)}
          {(ageRatings.PEGI || ageRatings.ESRB) && (
            <span className="fact">{/18|^M$|AO/.test(`${ageRatings.PEGI || ''} ${ageRatings.ESRB || ''}`) ? '' : ''} {[ageRatings.PEGI && `PEGI ${ageRatings.PEGI}`, ageRatings.ESRB && `ESRB ${ageRatings.ESRB}`].filter(Boolean).join(' · ')}</span>
          )}
          {c && crack.status !== 'n/a' && (
            <span className={`fact crack-fact ${c.className}`} title={`DRM & protection: ${c.hint}`}><i className="dot" aria-hidden="true" /> {c.label}</span>
          )}
          {!released && g.hype > 0 && <span className="fact">{num(g.hype)} following</span>}
        </div>
      </div>
    </div>
  );
}

const GameModal = ({ gameId, indexEntry, open, onClose, byId, onOpen }) => {
  const [game, setGame] = useState(null);
  const [error, setError] = useState(null);
  const bodyRef = useRef(null);

  useEffect(() => {
    if (!open || !gameId) return;
    let alive = true;
    setGame(null);
    setError(null);
    bodyRef.current?.scrollTo({ top: 0 });
    loadGame(gameId)
      .then((g) => alive && setGame(g))
      .catch((err) => alive && setError(err.message));
    return () => {
      alive = false;
    };
  }, [gameId, open]);

  const dialogRef = useRef(null);
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement;
    const focusables = () =>
      [...(dialogRef.current?.querySelectorAll('a[href], button:not([disabled]), input, select, iframe, video[controls], [tabindex]:not([tabindex="-1"])') || [])].filter((el) => el.offsetParent !== null);
    const onKey = (e) => {
      if (e.key === 'Escape') return onClose();
      if (e.key !== 'Tab') return;
      const list = focusables();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (!dialogRef.current.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    document.documentElement.classList.add('is-clipped');
    requestAnimationFrame(() => dialogRef.current?.querySelector('.modal-close-btn')?.focus({ preventScroll: true }));
    return () => {
      document.removeEventListener('keydown', onKey);
      document.documentElement.classList.remove('is-clipped');
      if (opener && opener.focus && document.contains(opener)) opener.focus({ preventScroll: true });
    };
  }, [open, onClose]);

  // per-game tab title, so shared links and history entries read well
  const name = (game || indexEntry)?.name;
  useEffect(() => {
    if (!open || !name) return;
    const prev = document.title;
    document.title = `${name} – ${BRAND.name}`;
    return () => {
      document.title = prev;
    };
  }, [open, name]);

  if (!open) return null;
  const g = game || indexEntry; // show the light entry while details load
  const title = g?.name || 'Game';
  const today = todayIso();
  const released = !!(g?.releaseDate && g.releaseDate <= today);
  const about = game && (shouting(game.description) ? [game.summary, game.storyline].filter(Boolean).join('\n\n') : game.description);
  const onPc = g?.platforms?.includes('PC');

  return (
    <div ref={dialogRef} className="modal is-active game-modal" role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal-background" onClick={onClose} />
      <div className="modal-card">
        <header className="modal-card-head">
          <p className="modal-card-title">{title}</p>
          <button className="modal-close-btn" aria-label="Close" onClick={onClose}>✕</button>
        </header>
        <section className="modal-card-body" ref={bodyRef}>
          {error && <p className="status-message small is-error">Could not load this game ({error}).</p>}
          {!g && !error && <p className="status-message small">Loading…</p>}
          {g && (
            <>
              <CinematicHero entry={g} game={game} />
              <GameHead g={g} game={game} />
              {!game && !error && <p className="status-message small">Loading details…</p>}
              {game && (
                <>
                  <MetricsPanel game={game} released={released} />
                  {onPc && released && g.price !== 'Free' && !g.f2p && <LiveDeals steamId={game.steamId} name={game.name} />}
                  {onPc && <CrackPanel crack={game.crack} />}
                  <LinkButtons title="Where to buy" links={buyLinks(game)} />
                  <Videos videos={game.videos || []} posters={game.screenshots || []} />
                  <Screenshots screenshots={game.images?.screenshots} />
                  {about && (
                    <div className="modal-section description">
                      <h2>About</h2>
                      <p>{about}</p>
                    </div>
                  )}
                  <Community game={game} />
                  <ReleaseDates dates={game.releaseDates} />
                  {game.dlcs?.length > 0 && (
                    <div className="modal-section">
                      <h2>Expansions & DLC</h2>
                      <ul className="dlc-list">{game.dlcs.map((d) => <li key={d}>{d}</li>)}</ul>
                    </div>
                  )}
                  <SimilarGames ids={game.similar} byId={byId} onOpen={onOpen} />
                  <Requirements req={game.requirements} />
                  <div className="modal-section content modal-info">
                    <h2>Details</h2>
                    <FieldRow label="Developer" value={game.developers} />
                    <FieldRow label="Publisher" value={game.publishers} />
                    <FieldRow label="Series" value={game.franchises} />
                    <FieldRow label="Genres" value={game.genres} />
                    <FieldRow label="Game modes" value={game.gameModes} />
                    <FieldRow label="Perspective" value={game.perspectives} />
                    <FieldRow label="Themes" value={game.themes} />
                    <FieldRow label="Age rating" value={Object.entries(game.ageRatings || {}).map(([k, v]) => `${k} ${v}`)} />
                  </div>
                  <LinkButtons title="Official links" links={game.websites.map((w) => ({ name: w.label, url: w.url, icon: '' }))} />
                  <LinkButtons title="More about this game" links={usefulLinks(game)} />
                  <SponsorSlot className="in-modal" />
                  <div className="meta-info">
                    <p className="field-row">
                      <strong>Data from</strong>
                      <span>
                        {Object.entries(game.links || {})
                          .filter(([, url]) => url)
                          .map(([k, url]) => (
                            <a key={k} href={safeHref(url)} target="_blank" rel="noopener noreferrer" className="source-link">
                              {SOURCE_LABELS[k] || k}
                            </a>
                          ))}
                      </span>
                    </p>
                    <FieldRow label="Updated" value={fmtDateTime(game.metadata.lastUpdated)} />
                  </div>
                </>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
};

export default GameModal;
