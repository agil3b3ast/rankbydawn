import React from 'react';
import { SOURCE_LABELS } from './data';

export default function FilterSortBar({ platforms, genres, dataSources, onFilter, filters, sort, onSort, onSearch, searchQuery, resultCount }) {
  const set = (k, v) => onFilter({ ...filters, [k]: v || undefined });
  return (
    <div className="filter-bar">
      <span className="filter-label">🔍 Filter:</span>
      <input
        type="search"
        placeholder="Search by name..."
        value={searchQuery || ''}
        onChange={(e) => onSearch(e.target.value)}
        className="filter-input"
        aria-label="Search by name"
      />
      <select onChange={(e) => set('platform', e.target.value)} value={filters.platform || ''} className="filter-select cyan" aria-label="Platform">
        <option value="">All Platforms</option>
        {platforms.map((p) => <option value={p} key={p}>{p}</option>)}
      </select>
      <select onChange={(e) => set('genre', e.target.value)} value={filters.genre || ''} className="filter-select pink" aria-label="Genre">
        <option value="">All Genres</option>
        {genres.map((g) => <option value={g} key={g}>{g}</option>)}
      </select>
      <select onChange={(e) => set('dataSource', e.target.value)} value={filters.dataSource || ''} className="filter-select lime" aria-label="Data source">
        <option value="">All Sources</option>
        {dataSources.map((ds) => <option value={ds} key={ds}>{SOURCE_LABELS[ds] || ds}</option>)}
      </select>
      <select onChange={(e) => set('minScore', Number(e.target.value))} value={filters.minScore || ''} className="filter-select yellow" aria-label="Minimum rating">
        <option value="">Any rating</option>
        <option value="60">60+</option>
        <option value="75">75+</option>
        <option value="85">85+</option>
      </select>
      <label className="filter-check">
        <input type="checkbox" checked={!!filters.gamePass} onChange={(e) => set('gamePass', e.target.checked)} /> Game Pass
      </label>
      <span className="filter-label sort">📊 Sort:</span>
      <select onChange={(e) => onSort(e.target.value)} value={sort || 'releaseDate'} className="filter-select cyan" aria-label="Sort by">
        <option value="releaseDate">Release date</option>
        <option value="popularity">Popularity</option>
        <option value="hype">Hype</option>
        <option value="rating">User rating</option>
        <option value="critic">Critic score</option>
        <option value="name">Name</option>
      </select>
      <span className="filter-count">{resultCount.toLocaleString()} games</span>
    </div>
  );
}
