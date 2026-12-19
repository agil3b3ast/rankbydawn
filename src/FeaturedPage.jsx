import React, { useMemo } from 'react';
import Carousel from './Carousel';
import { todayIso } from './data';
import { weightedScore } from './filters';

const DAY = 86400000;
const isoOffset = (days) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);

function Section({ title, color, games, onGameClick }) {
  if (!games.length) return null;
  return (
    <>
      <h2 className="title is-4 has-text-weight-bold mt-6" style={{ color, textShadow: `0 2px 14px ${color}99` }}>
        {title}
      </h2>
      <Carousel items={games} onGameClick={onGameClick} />
    </>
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
    const top = (list, n = 12) => list.slice(0, n);

    return [
      {
        title: '📅 Releasing this week',
        color: '#ffd803',
        games: top(upcoming.filter((g) => g.releaseDate && g.releaseDate <= in7 && g.releaseDatePrecision === 'day')
          .sort((a, b) => b.popularity - a.popularity || b.hype - a.hype), 16)
      },
      {
        title: '🎯 Most anticipated',
        color: '#ff40fd',
        games: top([...upcoming].filter((g) => g.hype > 0).sort((a, b) => b.hype - a.hype))
      },
      {
        title: '🆕 Just released',
        color: '#dfff79',
        games: top(released.filter((g) => g.releaseDate >= ago21).sort((a, b) => b.popularity - a.popularity))
      },
      {
        title: '🔥 Best of the last 12 months',
        color: '#16f4ff',
        games: top(released.filter((g) => g.releaseDate >= ago365 && g.rating.count >= 50)
          .sort((a, b) => weightedScore(b) - weightedScore(a)))
      },
      {
        title: '🟢 New & coming to Game Pass',
        color: '#38ff7d',
        games: top(games.filter((g) => (g.gamePass || []).some((l) => l === 'recentlyAdded' || l === 'comingSoon'))
          .sort((a, b) => b.popularity - a.popularity), 16)
      },
      {
        title: '🏆 All-time greats',
        color: '#ffa94d',
        games: top(released.filter((g) => g.rating.count >= 1000).sort((a, b) => weightedScore(b, 70, 2000) - weightedScore(a, 70, 2000)))
      }
    ];
  }, [games]);

  return (
    <div className="showcases" style={{ marginBottom: 64, marginTop: -30, position: 'relative', zIndex: 2 }}>
      <div className="container">
        {sections.map((s) => (
          <Section key={s.title} {...s} onGameClick={onGameClick} />
        ))}
      </div>
    </div>
  );
}
