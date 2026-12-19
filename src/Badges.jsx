import React from 'react';
import { CRACK_LABELS } from './data';
import { BRAND } from './brand';

export const scoreTier = (s) => (s >= 85 ? 'tier-great' : s >= 75 ? 'tier-good' : s >= 60 ? 'tier-mixed' : 'tier-bad');

/** The score as a ring that fills with it. Dashed when there is little evidence behind it. */
export function ScoreBadge({ score, conf, size = 'md', title }) {
  if (!score) return null;
  const low = conf != null && conf < 30;
  return (
    <span
      className={`score-badge ${scoreTier(score)} size-${size} ${low ? 'is-low' : ''}`}
      style={{ '--p': score }}
      title={title || `${BRAND.score} ${score}/100${conf != null ? (conf >= 85 ? ' · plenty of reviews' : conf >= 50 ? ' · a fair number of reviews' : ' · few reviews so far') : ''}`}
    >
      {score}
    </span>
  );
}

export function CrackBadge({ status, denuvo, compact = false }) {
  const c = CRACK_LABELS[status];
  if (!c) return null;
  return (
    <span className={`crack-badge ${c.className}`} title={`DRM & protection: ${c.label}${denuvo ? ' · Denuvo' : ''} — ${c.hint}`}>
      <i className="dot" aria-hidden="true" />
      <span className="crack-text">{compact ? c.short : c.label}</span>
      {denuvo && !compact && <span className="denuvo"> · Denuvo</span>}
    </span>
  );
}
