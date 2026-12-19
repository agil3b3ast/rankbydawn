import React from 'react';
import { ScoreBadge, scoreTier } from './Badges';
import { CRACK_LABELS } from './data';

function SourceBar({ label, score, count, kind }) {
  return (
    <div className="source-bar">
      <span className="source-bar-label">
        <i className={`kind-${kind}`}>{kind === 'critic' ? 'Critics' : 'Players'}</i> {label}
      </span>
      <span className={`source-bar-track ${scoreTier(score)}`}>
        <span style={{ width: `${score}%` }} />
      </span>
      <span className="source-bar-value">
        {score}
        {count ? <small> · {count.toLocaleString()}</small> : null}
      </span>
    </div>
  );
}

function Stat({ label, value, hint }) {
  if (value == null || value === '') return null;
  return (
    <div className="stat" title={hint}>
      <span className="stat-v">{value}</span>
      <span className="stat-l">{label}</span>
    </div>
  );
}

const pct = (v) => (v == null ? null : `${v}%`);
const ordinal = (r, total) => (r ? `#${r.toLocaleString()}${total ? ` / ${total.toLocaleString()}` : ''}` : null);

export function MetricsPanel({ game }) {
  const m = game.metrics || {};
  if (!m.hub && !m.popularity && !m.hypeIndex) return null;
  const controversy =
    m.controversy == null ? null : Math.abs(m.controversy) < 5 ? 'Critics ≈ players' : m.controversy > 0 ? `Critics +${m.controversy}` : `Players +${-m.controversy}`;
  return (
    <div className="modal-section metrics-panel">
      <h2>📊 Scores & metrics</h2>
      <div className="metrics-head">
        {m.hub ? <ScoreBadge score={m.hub} conf={m.confidence} size="xl" /> : null}
        <div className="metrics-head-text">
          <strong>GameHub Score {m.hub ? `${m.hub}/100` : '—'}</strong>
          <span>
            Critics {m.critic ?? '—'} · Players {m.user ?? '—'} · Confidence {m.confidence ?? 0}%
            {m.votes ? ` · ${m.votes.toLocaleString()} player ratings` : ''}
          </span>
        </div>
      </div>
      {m.breakdown?.length > 0 && (
        <div className="source-bars">
          {m.breakdown.map((b) => <SourceBar key={b.key} {...b} />)}
        </div>
      )}
      <div className="stats-grid">
        <Stat label="Overall rank" value={ordinal(m.rank?.overall, m.rank?.total)} hint="Among released games with enough ratings" />
        <Stat label={`Rank in ${m.rank?.yearOf || 'year'}`} value={ordinal(m.rank?.year, m.rank?.yearTotal)} />
        <Stat label={`Rank in ${m.rank?.genreName || 'genre'}`} value={ordinal(m.rank?.genre, m.rank?.genreTotal)} />
        <Stat label="Popularity" value={m.popularity != null ? `top ${100 - m.popularity}%` : null} hint="Percentile of reviews, followers and library adds" />
        <Stat label="Hype index" value={m.hypeIndex != null ? `${m.hypeIndex}/100` : null} hint="Anticipation among unreleased games" />
        <Stat label="Trending (7 days)" value={m.trend != null ? `${m.trend}/100` : null} hint={m.trendDelta ? `+${m.trendDelta.toLocaleString()} engagement in 7 days` : ''} />
        <Stat label="Critics vs players" value={controversy} />
        <Stat label="Players who finished it" value={pct(m.completion)} hint="RAWG: beaten / (owned + playing + beaten + dropped)" />
        <Stat label="Players who dropped it" value={pct(m.dropRate)} />
        <Stat label="Value for money" value={m.value != null ? `${m.value}/100` : null} hint="Score per price, percentile among paid games" />
        <Stat label="Deal score" value={m.deal || null} hint="Discount × quality" />
        <Stat label="Average playtime" value={game.playtime ? `${game.playtime} h` : null} />
      </div>
    </div>
  );
}

export function CrackPanel({ crack }) {
  if (!crack || crack.status === 'n/a') return null;
  const c = CRACK_LABELS[crack.status] || CRACK_LABELS.unknown;
  let text;
  if (crack.status === 'cracked')
    text = crack.daysToCrack === 0 ? `Cracked on release day (${crack.crackDate}).` : `Cracked on ${crack.crackDate}, ${crack.daysToCrack} days after release.`;
  else if (crack.status === 'uncracked') text = `No crack known after ${crack.daysUncracked} days on sale.`;
  else if (crack.status === 'drm-free') text = crack.note;
  else if (crack.status === 'unreleased') text = 'Not released yet.';
  else text = 'This game is not tracked by GameStatus yet.';
  const drm = [crack.drm, crack.denuvo && 'Denuvo', crack.hypervisor && 'Hypervisor bypass only', crack.offlineActivation && 'Offline activation limits']
    .filter(Boolean)
    .filter((v, i, a) => a.indexOf(v) === i);
  return (
    <div className="modal-section crack-panel">
      <h2>🛡 Crack & DRM status</h2>
      <p className={`crack-line ${c.className}`}>
        <span className="crack-icon">{c.icon}</span>
        <span>
          <strong>{c.label}.</strong> {text}
        </span>
      </p>
      {drm.length > 0 && <p className="crack-drm">Protection: {drm.join(' · ')}</p>}
      {crack.source && <p className="crack-source">Source: {crack.source}</p>}
    </div>
  );
}
