import React from 'react';
import GameCard from './GameCard';

// Horizontal scrollable row of cards
export default function Carousel({ items, onGameClick }) {
  return (
    <div className="carousel-wrapper">
      <div className="carousel-inner">
        {items.map((game) => (
          <div key={game.id} className="carousel-item animated-fade-in">
            <GameCard game={game} onClick={() => onGameClick && onGameClick(game)} />
          </div>
        ))}
      </div>
    </div>
  );
}
