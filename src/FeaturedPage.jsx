import React, { useMemo } from 'react';
import SponsorSlot from './SponsorSlot';
import Carousel from './Carousel';
import { todayIso } from './data';
import { isFree, playInterest, saleOf } from './filters';

const DAY = 86400000;
const isoOffset = (days) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
const rs = (g) => g.rankScore ?? 0;

function Section({ title, subtitle, color, games, onGameClick, more, onShowAll }) {
  if (games.length < 4) return null;
  return (
    <section className="showcase">
      <div className="showcase-head">
        <h2 className="showcase-title" style={{ color }}>{title}</h2>
        {more && (
          <a className="showcase-more" href={`#/${more}`} onClick={(e) => { e.preventDefault(); onShowAll(more); }}>
            See all →
          </a>
        )}
      </div>
      {subtitle && <p className="showcase-subtitle">{subtitle}</p>}
      <Carousel items={games} onGameClick={onGameClick} />
    </section>
  );
}

export default function FeaturedPage({ games, onGameClick, onShowAll }) {
  const sections = useMemo(() => {
    const today = todayIso();
    const year = today.slice(0, 4);
    const safe = games.filter((g) => !g.adult);
    const released = safe.filter((g) => g.releaseDate && g.releaseDate <= today);
    const upcoming = safe.filter((g) => !g.releaseDate || g.releaseDate > today);
    const used = new Set(); // a game appears in one section only
    const pick = (list, n = 16) => {
      const out = [];
      for (const g of list) {
        if (out.length >= n) break;
        if (used.has(g.id)) continue;
        out.push(g);
      }
      out.forEach((g) => used.add(g.id));
      return out;
    };
    // somebody actually cares about it (filters out shovelware)
    const noticed = (g) => (g.hot ?? 0) >= 60 || g.rating.count >= 50 || g.hype >= 5 || (g.hypeIdx ?? 0) >= 70;

    return [
      {
        title: 'Trending now',
        subtitle: 'What players are visiting, playing, watching on Twitch and buying right now, favouring new releases',
        color: '#ff8a3d',
        games: pick(safe.filter((g) => g.trend != null).sort((a, b) => b.trend - a.trend))
      },
      {
        title: 'Most played right now',
        subtitle: 'Steam’s most played games this week and the most active games across platforms',
        color: '#16f4ff',
        games: pick(released.filter((g) => g.chart || (g.hot ?? 0) >= 97).sort((a, b) => (a.chart ?? 999) - (b.chart ?? 999) || (b.hot ?? 0) - (a.hot ?? 0)))
      },
      {
        title: 'New releases worth a look',
        subtitle: 'Out in the last 30 days, most talked about first',
        color: '#dfff79',
        games: pick(released.filter((g) => g.releaseDate >= isoOffset(-30) && noticed(g)).sort((a, b) => (b.hot ?? 0) - (a.hot ?? 0) || b.popularity - a.popularity))
      },
      {
        title: 'Coming in the next two weeks',
        color: '#ffd803',
        more: 'upcoming',
        games: pick(
          upcoming
            .filter((g) => g.releaseDate && g.releaseDate <= isoOffset(14) && g.releaseDatePrecision === 'day' && noticed(g))
            .sort((a, b) => a.releaseDate.localeCompare(b.releaseDate) || (b.hypeIdx ?? 0) - (a.hypeIdx ?? 0))
        )
      },
      {
        title: `Best of ${year}`,
        subtitle: 'Highest rated games released this year',
        color: '#ff5c8a',
        more: 'rankings',
        games: pick(released.filter((g) => g.rank && g.releaseDate.startsWith(year)).sort((a, b) => rs(b) - rs(a)))
      },
      {
        title: 'Most anticipated',
        subtitle: 'Most wishlisted and followed upcoming games',
        color: '#ff40fd',
        more: 'upcoming',
        games: pick(upcoming.filter((g) => g.hypeIdx != null).sort((a, b) => b.hypeIdx - a.hypeIdx))
      },
      {
        title: 'Great games on sale',
        subtitle: 'Steam discounts on games rated 75 or more',
        color: '#beee11',
        games: pick(released.filter((g) => saleOf(g) >= 25 && g.rank && g.rating.score >= 75).sort((a, b) => saleOf(b) * b.rating.score - saleOf(a) * a.rating.score))
      },
      {
        title: 'Free to play, and worth it',
        subtitle: 'The free games people play most right now, weighted by how good they are',
        color: '#5ee6a8',
        more: 'free',
        games: pick(
          released
            .filter((g) => isFree(g) && ((g.hot ?? 0) >= 60 || g.rating.count >= 200))
            .sort((a, b) => playInterest(b) - playInterest(a))
        )
      },
      {
        title: 'New & coming to Game Pass',
        color: '#38ff7d',
        games: pick(safe.filter((g) => (g.gamePass || []).some((l) => l === 'recentlyAdded' || l === 'comingSoon')).sort((a, b) => (b.hot ?? 0) - (a.hot ?? 0) || b.popularity - a.popularity))
      },
      {
        title: 'Hidden gems',
        subtitle: 'Loved by critics and players, but few people know them',
        color: '#9b8cff',
        games: pick(released.filter((g) => g.rank && g.rating.score >= 85 && (g.pop ?? 100) < 60).sort((a, b) => rs(b) - rs(a)))
      },
      {
        title: 'All-time greats',
        color: '#ffa94d',
        more: 'rankings',
        games: pick(released.filter((g) => g.rank).sort((a, b) => a.rank - b.rank), 20)
      }
    ];
  }, [games]);

  return (
    <div className="showcases container">
      {sections.map((s, i) => (
        <React.Fragment key={s.title}>
          <Section {...s} onGameClick={onGameClick} onShowAll={onShowAll} />
          {i === 1 && <SponsorSlot />}
        </React.Fragment>
      ))}
    </div>
  );
}
