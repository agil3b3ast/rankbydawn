import React, { useState, useEffect } from 'react';
import { loadGame, SOURCE_LABELS, GAMEPASS_LABELS } from './data';
import { releaseLabel } from './format';
import { MetricsPanel, CrackPanel } from './MetricsPanel';
import { ScoreBadge } from './Badges';

function FieldRow({ label, value }) {
  if (value == null || value === '' || (Array.isArray(value) && !value.length)) return null;
  return (
    <p className="field-row">
      <strong>{label}:</strong>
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
          <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer" className="link-button">
            {link.icon && <span>{link.icon}</span>} {link.name}
          </a>
        ))}
      </div>
    </div>
  );
}

function Screenshots({ screenshots }) {
  const [selected, setSelected] = useState(null);
  useEffect(() => setSelected(null), [screenshots]);
  if (!screenshots?.length) return null;
  return (
    <div className="modal-section">
      <h2>📸 Screenshots</h2>
      <div className="screenshot-strip">
        {screenshots.map((src, i) => (
          <img key={src} src={src} alt={`Screenshot ${i + 1}`} loading="lazy" onClick={() => setSelected(i)} onError={(e) => (e.currentTarget.style.display = 'none')} />
        ))}
      </div>
      {selected !== null && (
        <div className="lightbox" onClick={() => setSelected(null)}>
          <img src={screenshots[selected]} alt={`Screenshot ${selected + 1}`} onClick={(e) => e.stopPropagation()} />
          <div className="lightbox-nav" onClick={(e) => e.stopPropagation()}>
            <button disabled={selected === 0} onClick={() => setSelected(selected - 1)}>← Previous</button>
            <span>{selected + 1} / {screenshots.length}</span>
            <button disabled={selected === screenshots.length - 1} onClick={() => setSelected(selected + 1)}>Next →</button>
            <button onClick={() => setSelected(null)}>✕ Close</button>
          </div>
        </div>
      )}
    </div>
  );
}

function YouTubeVideo({ video }) {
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
      <img src={`https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`} alt={video.name || 'Trailer'} loading="lazy" />
      <span className="play-icon">▶</span>
      {video.name && <span className="video-name">{video.name}</span>}
    </button>
  );
}

function Videos({ videos }) {
  const yt = videos.filter((v) => v.type === 'youtube').slice(0, 6);
  const steam = videos.filter((v) => v.type === 'steam' && v.url).slice(0, 2);
  if (!yt.length && !steam.length) return null;
  return (
    <div className="modal-section">
      <h2>📺 Trailers & videos</h2>
      <div className="video-grid">
        {steam.map((v) => (
          <div key={v.url} className="video-frame">
            <video controls preload="none" poster={v.thumb} src={v.url} />
          </div>
        ))}
        {yt.map((v) => <YouTubeVideo key={v.id} video={v} />)}
      </div>
    </div>
  );
}

function ReleaseDates({ dates }) {
  if (!dates?.length) return null;
  const sorted = [...dates].sort((a, b) => a.date.localeCompare(b.date) || a.platform.localeCompare(b.platform));
  return (
    <div className="modal-section">
      <h2>📅 Release dates</h2>
      <div className="release-dates">
        {sorted.slice(0, 24).map((d) => (
          <span key={`${d.platform}-${d.date}`} className="release-pill">
            <b>{d.platform}</b> {d.date}
          </span>
        ))}
      </div>
    </div>
  );
}

function usefulLinks(game) {
  const q = encodeURIComponent(game.name);
  const links = [
    { name: 'YouTube trailers', url: `https://www.youtube.com/results?search_query=${q}+trailer`, icon: '📺' },
    { name: 'Metacritic', url: game.links?.metacritic || `https://www.metacritic.com/search/${q}/`, icon: '⭐' },
    { name: 'OpenCritic', url: `https://opencritic.com/search?q=${q}`, icon: '📰' },
    { name: 'HowLongToBeat', url: `https://howlongtobeat.com/?q=${q}`, icon: '⏱' },
    { name: 'IsThereAnyDeal', url: `https://isthereanydeal.com/search/?q=${q}`, icon: '💸' }
  ];
  if (game.platforms?.includes('PC')) links.push({ name: 'PCGamingWiki', url: `https://www.pcgamingwiki.com/w/index.php?search=${q}`, icon: '🛠' });
  return links;
}

const GameModal = ({ gameId, indexEntry, open, onClose }) => {
  const [game, setGame] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!open || !gameId) return;
    let alive = true;
    setGame(null);
    setError(null);
    loadGame(gameId)
      .then((g) => alive && setGame(g))
      .catch((err) => alive && setError(err.message));
    return () => {
      alive = false;
    };
  }, [gameId, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.documentElement.classList.add('is-clipped');
    return () => {
      document.removeEventListener('keydown', onKey);
      document.documentElement.classList.remove('is-clipped');
    };
  }, [open, onClose]);

  if (!open) return null;
  const g = game || indexEntry; // show the light entry while details load
  const title = g?.name || 'Game';

  return (
    <div className="modal is-active game-modal" tabIndex={-1}>
      <div className="modal-background" onClick={onClose} />
      <div className="modal-card">
        <header className="modal-card-head">
          <p className="modal-card-title">🕹 {title}</p>
          <button className="delete" aria-label="close" onClick={onClose} />
        </header>
        <section className="modal-card-body">
          {error && <p className="status-message small is-error">Could not load this game ({error}).</p>}
          {!g && !error && <p className="status-message small">Loading…</p>}
          {g && (
            <>
              {(g.images?.background || g.image) && (
                <figure className="modal-hero">
                  <img src={g.images?.background || g.image} alt={title} onError={(e) => (e.currentTarget.style.display = 'none')} />
                </figure>
              )}

              <div className="quick-facts">
                <span className="fact">📅 {releaseLabel(g.releaseDate, g.releaseDatePrecision)}</span>
                {(game?.metrics?.hub || g.rating?.score) > 0 && (
                  <span className="fact fact-score">
                    <ScoreBadge score={game?.metrics?.hub || g.rating.score} conf={game?.metrics?.confidence ?? g.conf} size="sm" /> GameHub Score
                  </span>
                )}
                {game?.metrics?.rank?.overall && <span className="fact">🏆 #{game.metrics.rank.overall.toLocaleString()} overall</span>}
                {game?.signals?.steamLabel && <span className="fact">🚂 {game.signals.steamLabel} ({game.signals.steamPercent}%)</span>}
                {g.price && (
                  <span className="fact">
                    💲 {g.price}
                    {g.discount > 0 && <small> (-{g.discount}%{g.originalPrice ? `, was ${g.originalPrice}` : ''})</small>}
                  </span>
                )}
                {g.hype > 0 && <span className="fact">🔥 {g.hype} hyped</span>}
                {(g.gamePass || []).map((l) => <span key={l} className="fact gp">{GAMEPASS_LABELS[l] || l}</span>)}
              </div>
              {game && <MetricsPanel game={game} />}
              {game && <CrackPanel crack={game.crack} />}

              {!game && !error && <p className="status-message small">Loading details…</p>}
              {game && (
                <>
                  <LinkButtons title="🛒 Stores" links={game.stores.map((s) => ({ ...s, icon: '🛒' }))} />
                  <LinkButtons title="🌐 Websites" links={game.websites.map((w) => ({ name: w.label, url: w.url, icon: '🔗' }))} />
                  <LinkButtons title="🔎 More about this game" links={usefulLinks(game)} />

                  <div className="content modal-info">
                    <FieldRow label="Platforms" value={game.platforms} />
                    <FieldRow label="Genres" value={game.genres} />
                    <FieldRow label="Developers" value={game.developers} />
                    <FieldRow label="Publishers" value={game.publishers} />
                    <FieldRow label="Series" value={game.franchises} />
                    <FieldRow label="Game modes" value={game.gameModes} />
                    <FieldRow label="Perspective" value={game.perspectives} />
                    <FieldRow label="Themes" value={game.themes} />
                    <FieldRow label="Tags" value={game.tags} />
                    <FieldRow label="ESRB" value={game.esrb} />
                    {game.description && (
                      <div className="description">
                        <strong>About</strong>
                        <p>{game.description}</p>
                      </div>
                    )}
                  </div>

                  <Videos videos={game.videos || []} />
                  <Screenshots screenshots={game.images?.screenshots} />
                  <ReleaseDates dates={game.releaseDates} />

                  <div className="meta-info">
                    <FieldRow label="Data sources" value={game.metadata.dataSources.map((s) => SOURCE_LABELS[s] || s)} />
                    <p className="field-row">
                      <strong>Source pages:</strong>
                      <span>
                        {Object.entries(game.links || {})
                          .filter(([, url]) => url)
                          .map(([k, url]) => (
                            <a key={k} href={url} target="_blank" rel="noopener noreferrer" className="source-link">
                              {SOURCE_LABELS[k] || k}
                            </a>
                          ))}
                      </span>
                    </p>
                    <FieldRow label="First seen" value={new Date(game.metadata.firstSeen).toLocaleDateString()} />
                    <FieldRow label="Last updated" value={new Date(game.metadata.lastUpdated).toLocaleString()} />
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
