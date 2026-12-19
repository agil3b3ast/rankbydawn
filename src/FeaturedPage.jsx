import React, { useMemo } from 'react';
import Carousel from './Carousel';
import { todayIso } from './data';

const DAY = 86400000;
const isoOffset = (days) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
const rs = (g) => g.rankScore ?? 0;

function Section({ title, subtitle, color, games, onGameClick }) {
  if (games.length < 3) return null;
  return (
    <section className="showcase">
      <h2 className="showcase-title" style={{ color, textShadow: `0 2px 14px ${color}99` }}>{title}</h2>
      {subtitle && <p className="showcase-subtitle">{subtitle}</p>}
      <Carousel items={games} onGameClick={onGameClick} />
    </section>
  );
}

export default function FeaturedPage({ games, onGameClick }) {
  const sections = useMemo(() => {
    const today = todayIso();
    const in7 = isoOffset(7);
    const ago21 = isoOffset(-21);
    const ago365 = isoOffset(-365);
    const released = games.filter((g) => g.releaseDate && g.releaseDate <= today);
    const upcoming = games.filter((g) => !g.releaseDate || g.releaseDate > today);
    const top = (list, n = 14) => list.slice(0, n);
    const confident = (g) => (g.conf || 0) >= 50;

    return [
      {
        title: '📅 Releasing this week',
        color: '#ffd803',
        games: top(upcoming.filter((g) => g.releaseDate && g.releaseDate <= in7 && g.releaseDatePrecision === 'day').sort((a, b) => b.popularity - a.popularity), 16)
      },
      {
        title: '📈 Trending now',
        subtitle: 'Fastest-growing reviews, followers and wishlists over the last 7 days',
        color: '#ff8a3d',
        games: top(games.filter((g) => g.trend != null).sort((a, b) => b.trend - a.trend))
      },
      {
        title: '🎯 Most anticipated',
        subtitle: 'Hype index: IGDB hypes, RAWG wishlists and GameStatus followers',
        color: '#ff40fd',
        games: top([...upcoming].filter((g) => g.hypeIdx != null).sort((a, b) => b.hypeIdx - a.hypeIdx || b.hype - a.hype))
      },
      {
        title: '🆕 Just released',
        color: '#dfff79',
        games: top(released.filter((g) => g.releaseDate >= ago21).sort((a, b) => b.popularity - a.popularity))
      },
      {
        title: '🔥 Best of the last 12 months',
        subtitle: 'Ranked by confidence-weighted GameHub Score',
        color: '#16f4ff',
        games: top(released.filter((g) => g.releaseDate >= ago365 && confident(g)).sort((a, b) => rs(b) - rs(a)))
      },
      {
        title: '💸 Best deals right now',
        subtitle: 'Biggest Steam discounts on well-rated games',
        color: '#beee11',
        games: top(released.filter((g) => g.discount >= 20 && g.rating.score >= 75 && confident(g)).sort((a, b) => b.discount * b.rating.score - a.discount * a.rating.score))
      },
      {
        title: '💎 Hidden gems',
        subtitle: 'Loved by players, still under the radar',
        color: '#9b8cff',
        games: top(released.filter((g) => g.rating.score >= 85 && (g.conf || 0) >= 40 && (g.pop ?? 100) < 60).sort((a, b) => rs(b) - rs(a)))
      },
      {
        title: '🟢 New & coming to Game Pass',
        color: '#38ff7d',
        games: top(games.filter((g) => (g.gamePass || []).some((l) => l === 'recentlyAdded' || l === 'comingSoon')).sort((a, b) => b.popularity - a.popularity), 16)
      },
      {
        title: '🏆 All-time greats',
        color: '#ffa94d',
        games: top(released.filter((g) => (g.conf || 0) >= 90).sort((a, b) => rs(b) - rs(a)))
      }
    ];
  }, [games]);

  return (
    <div className="showcases container">
      {sections.map((s) => (
        <Section key={s.title} {...s} onGameClick={onGameClick} />
      ))}
    </div>
  );
}
