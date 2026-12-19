import React from 'react';
import { ScoreBadge, scoreTier } from './Badges';
import { CRACK_LABELS } from './data';
import { num, compact, fmtDate, scoreWords, topPercent } from './format';

// How each source expresses its score, so the number matches what the source shows.
function sourceValue(b) {
  if (b.key === 'mcUser' || b.key === 'gsUser') return `${(b.score / 10).toFixed(1)}/10`;
  if (b.unit === '%') return `${b.score}%`;
  return `${b.score}`;
}
const countLabel = (b) =>
  b.count ? `${compact(b.count)} ${b.kind === 'critic' ? 'reviews' : b.key === 'steam' ? 'reviews' : 'ratings'}` : '';

function SourceRow({ b }) {
  return (
    <div className="source-bar">
      <span className="source-bar-label" title={b.key === 'steam' && b.adjusted ? `Counted as ${b.adjusted}: % positive adjusted for the number of reviews (SteamDB method)` : ''}>
        {b.label}
      </span>
      <span className={`source-bar-track ${scoreTier(b.score)}`}>
        <span style={{ width: `${b.score}%` }} />
      </span>
      <span className="source-bar-value">
        {sourceValue(b)}
        {b.count ? <small> · {countLabel(b)}</small> : null}
      </span>
    </div>
  );
}

function Stat({ label, value, hint }) {
  if (value == null || value === '' || value === false) return null;
  return (
    <div className="stat" title={hint}>
      <span className="stat-v">{value}</span>
      <span className="stat-l">{label}</span>
    </div>
  );
}

const ofTotal = (r, total) => (r ? `#${num(r)}${total ? ` of ${num(total)}` : ''}` : null);

function evidenceWords(m) {
  if (!m.hub) return null;
  if (m.confidence >= 85) return 'Plenty of reviews and ratings behind this score.';
  if (m.confidence >= 50) return 'A fair number of reviews and ratings behind this score.';
  return 'Few reviews or ratings so far: this score may still move a lot.';
}

export function MetricsPanel({ game, released }) {
  const m = game.metrics || {};
  const critics = (m.breakdown || []).filter((b) => b.kind === 'critic');
  const players = (m.breakdown || []).filter((b) => b.kind === 'user');
  if (!m.hub && !critics.length && !players.length && m.hypeIndex == null && m.hot == null) return null;
  const gap =
    m.controversy == null || Math.abs(m.controversy) < 6
      ? null
      : m.controversy > 0
        ? `Critics liked it more (+${m.controversy})`
        : `Players liked it more (+${-m.controversy})`;
  const chart = m.chart;
  return (
    <div className="modal-section metrics-panel">
      <h2>Scores</h2>
      {m.hub ? (
        <div className="metrics-head">
          <ScoreBadge score={m.hub} conf={m.confidence} size="xl" />
          <div className="metrics-head-text">
            <strong>
              {scoreWords(m.hub)} · score {m.hub}
            </strong>
            <span>
              {m.critic != null && m.user != null
                ? `Average of critics (${m.critic}) and players (${m.user}).`
                : m.critic != null
                  ? `Critics only (${m.critic}): not enough player ratings yet.`
                  : `Players only (${m.user}): not enough critic reviews yet.`}{' '}
              {evidenceWords(m)}
            </span>
          </div>
        </div>
      ) : (
        <p className="muted">{released ? 'Not enough reviews or ratings yet for a score.' : 'Not released yet: no score.'}</p>
      )}
      {critics.length > 0 && (
        <div className="source-group">
          <h3>
            Critics {m.critic != null && <b className={scoreTier(m.critic)}>{m.critic}</b>}
            {m.criticReviews ? <small> · {num(m.criticReviews)} reviews</small> : <small> · too few reviews to count</small>}
          </h3>
          {critics.map((b) => <SourceRow key={b.key} b={b} />)}
        </div>
      )}
      {players.length > 0 && (
        <div className="source-group">
          <h3>
            Players {m.user != null && <b className={scoreTier(m.user)}>{m.user}</b>}
            {m.votes ? <small> · {num(m.votes)} ratings</small> : null}
          </h3>
          {players.map((b) => <SourceRow key={b.key} b={b} />)}
        </div>
      )}
      <div className="stats-grid">
        <Stat label="Best games of all time" value={ofTotal(m.rank?.overall, m.rank?.total)} hint="Among released games with enough reviews; scores backed by few reviews are pulled towards average" />
        <Stat label={`Best of ${m.rank?.yearOf || ''}`} value={ofTotal(m.rank?.year, m.rank?.yearTotal)} />
        <Stat label={`Best ${m.rank?.genreName || ''} games`} value={ofTotal(m.rank?.genre, m.rank?.genreTotal)} />
        <Stat label="Played on Steam this week" value={chart && `#${chart.rank} most played`} hint={chart?.lastWeek ? `Last week: #${chart.lastWeek}` : 'New in the top 100'} />
        <Stat label="Steam peak players (24h)" value={chart?.peak ? compact(chart.peak) : null} />
        <Stat label="Trending right now" value={m.trend >= 75 ? topPercent(m.trend) : null} hint="Attention right now (visits, players, Twitch viewers, sales) weighted by how new the game is" />
        <Stat label="Most followed" value={m.popularity >= 50 ? topPercent(m.popularity) : null} hint="Reviews, followers and library adds across sources" />
        <Stat label="Most anticipated" value={m.hypeIndex >= 50 ? topPercent(m.hypeIndex) : null} hint="Among unreleased games: wishlists, follows, hype" />
        <Stat label="Critics vs players" value={gap} />
        <Stat label="Players who finished it" value={m.completion != null ? `${m.completion}%` : null} hint="RAWG players who marked it as beaten" />
        <Stat label="Players who dropped it" value={m.dropRate != null ? `${m.dropRate}%` : null} />
        <Stat label="Average playtime" value={game.playtime ? `${game.playtime} h` : null} hint="RAWG average" />
      </div>
    </div>
  );
}

export function CrackPanel({ crack }) {
  if (!crack) return null;
  const c = CRACK_LABELS[crack.status] || CRACK_LABELS.unknown;
  let text;
  if (crack.status === 'cracked')
    text = crack.daysToCrack <= 1 ? `Protection reported circumvented at launch (${fmtDate(crack.crackDate)}).` : `Protection reported circumvented on ${fmtDate(crack.crackDate)}, ${num(crack.daysToCrack)} days after release.`;
  else if (crack.status === 'uncracked') text = `Protection not circumvented after ${num(crack.daysUncracked)} day${crack.daysUncracked === 1 ? '' : 's'} on sale.${crack.note ? ` ${crack.note}.` : ''}`;
  else if (crack.status === 'unreleased') text = crack.note ? `${crack.note}.` : 'The PC version is not out yet.';
  else text = `${crack.note || c.hint}.`;
  const drm = [crack.denuvo && 'Denuvo', crack.drm && !/denuvo/i.test(crack.drm) && crack.drm, crack.offlineActivation && 'Limited offline activations', crack.launcher && `Requires ${crack.launcher}`]
    .filter(Boolean)
    .filter((v, i, a) => a.indexOf(v) === i);
  return (
    <div className="modal-section crack-panel">
      <h2>DRM & protection (PC)</h2>
      <p className={`crack-line ${c.className}`}>
        <span className="crack-icon dot" aria-hidden="true" />
        <span>
          <strong>{c.label}.</strong> {text}
        </span>
      </p>
      {drm.length > 0 && <p className="crack-drm">Protection: {drm.join(' · ')}</p>}
      {crack.source && (
        <p className="crack-source">
          {crack.source === 'inferred' ? 'Inferred from store and DRM data.' : `Source: ${crack.source}.`}
        </p>
      )}
      <p className="crack-source">Facts only: we never link to pirated copies or circumvention tools. Please buy the games you play.</p>
    </div>
  );
}
