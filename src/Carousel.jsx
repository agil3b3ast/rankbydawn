import React from 'react';
import GameCard from './GameCard';

// Horizontal scroll-snapping row of cards
export default function Carousel({ items, onGameClick }) {
  return (
    <div className="carousel-wrapper">
      <div className="carousel-inner">
        {items.map((game) => (
          <div key={game.id} className="carousel-item">
            <GameCard game={game} onClick={() => onGameClick && onGameClick(game)} />
          </div>
        ))}
      </div>
    </div>
  );
}
