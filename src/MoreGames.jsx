import React, { useEffect, useMemo, useRef, useState } from 'react';
import { loadSearchNames, loadSearchShard } from './data';

// Games IGDB knows that nobody has rated yet: findable by search only, so they never
// crowd the lists. Names load on the first search; covers and links per result.

const fold = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const cover = (id) => (id ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${id}.jpg` : null);
const STEP = 24;

function useSearchNames(active) {
  const [state, setState] = useState({ list: null, shards: 256, error: null });
  useEffect(() => {
    if (!active || state.list) return;
    let alive = true;
    loadSearchNames()
      .then((d) => alive && setState({ list: d.games.map(([id, name, year]) => ({ id, name, year, key: fold(name) })), shards: d.shards || 256, error: null }))
      .catch((err) => alive && setState((s) => ({ ...s, error: err.message })));
    return () => {
      alive = false;
    };
  }, [active, state.list]);
  return state;
}

function useDetails(items, shards) {
  const [details, setDetails] = useState({});
  useEffect(() => {
    let alive = true;
    const need = [...new Set(items.map((g) => g.id % shards))];
    Promise.all(need.map((n) => loadSearchShard(n))).then((parts) => {
      if (!alive) return;
      const merged = {};
      for (const p of parts) Object.assign(merged, p);
      setDetails(merged);
    });
    return () => {
      alive = false;
    };
  }, [items, shards]);
  return details;
}

function LiteModal({ game, info, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const opener = document.activeElement;
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.documentElement.classList.add('is-clipped');
    requestAnimationFrame(() => ref.current?.querySelector('.modal-close-btn')?.focus({ preventScroll: true }));
    return () => {
      document.removeEventListener('keydown', onKey);
      document.documentElement.classList.remove('is-clipped');
      opener?.focus?.({ preventScroll: true });
    };
  }, [onClose]);
  const [slug, coverId, platforms, steam] = info || [];
  return (
    <div ref={ref} className="modal is-active game-modal lite-modal" role="dialog" aria-modal="true" aria-label={game.name}>
      <div className="modal-background" onClick={onClose} />
      <div className="modal-card">
        <header className="modal-card-head">
          <p className="modal-card-title">{game.name}</p>
          <button className="modal-close-btn" aria-label="Close" onClick={onClose}>✕</button>
        </header>
        <section className="modal-card-body">
          <div className="lite-body">
            {coverId && <img className="lite-cover" src={cover(coverId)} alt="" />}
            <div>
              <p className="lite-meta">{[game.year || 'Release date unknown', ...(platforms || [])].join(' · ')}</p>
              <p className="lite-note">
                <strong>Not rated yet.</strong> None of our sources has critic reviews or player ratings for this game, so it has no
                score and does not appear in the lists. It joins them automatically as soon as it gets rated.
              </p>
              <div className="link-buttons">
                {slug && (
                  <a className="link-button" href={`https://www.igdb.com/games/${encodeURIComponent(slug)}`} target="_blank" rel="noopener noreferrer">
                    Details on IGDB ↗
                  </a>
                )}
                {steam > 0 && (
                  <a className="link-button" href={`https://store.steampowered.com/app/${steam}`} target="_blank" rel="noopener noreferrer">
                    Steam store ↗
                  </a>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

export default function MoreGames({ query }) {
  const q = fold(query);
  const active = q.length >= 2;
  const { list, shards, error } = useSearchNames(active);
  const [shown, setShown] = useState(STEP);
  const [open, setOpen] = useState(null);
  useEffect(() => setShown(STEP), [q]);

  const matches = useMemo(() => {
    if (!list || !active) return [];
    const words = q.split(' ');
    const score = (g) => (g.key === q ? 0 : g.key.startsWith(q) ? 1 : (' ' + g.key).includes(' ' + q) ? 2 : 3);
    return list
      .filter((g) => words.every((w) => g.key.includes(w)))
      .map((g) => ({ g, s: score(g) }))
      .sort((a, b) => a.s - b.s || b.g.year - a.g.year || a.g.name.localeCompare(b.g.name))
      .map((x) => x.g);
  }, [list, q, active]);
  const visible = useMemo(() => matches.slice(0, shown), [matches, shown]);
  const details = useDetails(visible, shards);

  if (!active) return null;
  if (error) return null;
  if (!list) return <div className="status-message small"><span className="spinner" /> Searching all the other games…</div>;
  if (!matches.length) return null;
  return (
    <section className="more-games">
      <header className="more-games-head">
        <h2>More games, not rated yet · {matches.length.toLocaleString('en')}</h2>
        <p>Known to IGDB but without critic reviews or player ratings: no score, so they stay out of the lists.</p>
      </header>
      <div className="more-games-grid">
        {visible.map((g) => {
          const info = details[g.id];
          return (
            <button key={g.id} type="button" className="lite-card" onClick={() => setOpen(g)}>
              <span className="lite-card-img">{info?.[1] ? <img src={cover(info[1])} alt="" loading="lazy" /> : null}</span>
              <span className="lite-card-name">{g.name}</span>
              <span className="lite-card-meta">{[g.year || 'TBA', ...(info?.[2] || []).slice(0, 2)].join(' · ')}</span>
            </button>
          );
        })}
      </div>
      {shown < matches.length && (
        <button type="button" className="more-games-more" onClick={() => setShown((s) => s + STEP * 2)}>
          Show more ({(matches.length - shown).toLocaleString('en')} left)
        </button>
      )}
      {open && <LiteModal game={open} info={details[open.id]} onClose={() => setOpen(null)} />}
    </section>
  );
}
