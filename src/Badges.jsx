import React from 'react';
import { CRACK_LABELS } from './data';

export const scoreTier = (s) => (s >= 85 ? 'tier-great' : s >= 75 ? 'tier-good' : s >= 60 ? 'tier-mixed' : 'tier-bad');

/** Circular GameHub Score. Dimmed when there is little evidence behind it. */
export function ScoreBadge({ score, conf, size = 'md', title }) {
  if (!score) return null;
  const low = conf != null && conf < 30;
  return (
    <span
      className={`score-badge ${scoreTier(score)} size-${size} ${low ? 'is-low' : ''}`}
      title={title || `GameHub Score ${score}/100${conf != null ? (conf >= 85 ? ' · plenty of reviews' : conf >= 50 ? ' · a fair number of reviews' : ' · few reviews so far') : ''}`}
    >
      {score}
    </span>
  );
}

export function CrackBadge({ status, denuvo, compact = false }) {
  const c = CRACK_LABELS[status];
  if (!c) return null;
  return (
    <span className={`crack-badge ${c.className}`} title={`${c.label}${denuvo ? ' · Denuvo' : ''}`}>
      {c.icon}
      {!compact && <span> {c.label}</span>}
      {denuvo && !compact && <span className="denuvo"> · Denuvo</span>}
    </span>
  );
}
