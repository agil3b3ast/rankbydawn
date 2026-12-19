import React from 'react';
import { SOURCE_LABELS, CRACK_LABELS } from './data';
import { SORTS } from './filters';

export default function FilterSortBar({ platforms, genres, years, dataSources, onFilter, filters, sort, onSort, onSearch, searchQuery, resultCount, sorts = Object.keys(SORTS) }) {
  const set = (k, v) => onFilter({ ...filters, [k]: v || undefined });
  const active = Object.values(filters).filter(Boolean).length + (searchQuery ? 1 : 0);
  return (
    <div className="filter-bar">
      <input
        type="search"
        placeholder="🔍 Search by name…"
        value={searchQuery || ''}
        onChange={(e) => onSearch(e.target.value)}
        className="filter-input"
        aria-label="Search by name"
      />
      <select onChange={(e) => set('platform', e.target.value)} value={filters.platform || ''} className="filter-select cyan" aria-label="Platform">
        <option value="">All platforms</option>
        {platforms.map((p) => <option value={p} key={p}>{p}</option>)}
      </select>
      <select onChange={(e) => set('genre', e.target.value)} value={filters.genre || ''} className="filter-select pink" aria-label="Genre">
        <option value="">All genres</option>
        {genres.map((g) => <option value={g} key={g}>{g}</option>)}
      </select>
      {years && (
        <select onChange={(e) => set('year', e.target.value)} value={filters.year || ''} className="filter-select yellow" aria-label="Year">
          <option value="">All years</option>
          {years.map((y) => <option value={y} key={y}>{y}</option>)}
        </select>
      )}
      <select onChange={(e) => set('minScore', Number(e.target.value))} value={filters.minScore || ''} className="filter-select yellow" aria-label="Minimum score">
        <option value="">Any score</option>
        <option value="60">Score 60+</option>
        <option value="75">Score 75+</option>
        <option value="85">Score 85+</option>
      </select>
      <select onChange={(e) => set('crack', e.target.value)} value={filters.crack || ''} className="filter-select lime" aria-label="Crack status">
        <option value="">Any crack status</option>
        {['cracked', 'uncracked', 'drm-free', 'unknown'].map((k) => (
          <option value={k} key={k}>{CRACK_LABELS[k].icon} {CRACK_LABELS[k].label}</option>
        ))}
      </select>
      <select onChange={(e) => set('dataSource', e.target.value)} value={filters.dataSource || ''} className="filter-select lime" aria-label="Data source">
        <option value="">All sources</option>
        {dataSources.map((ds) => <option value={ds} key={ds}>{SOURCE_LABELS[ds] || ds}</option>)}
      </select>
      <label className="filter-check">
        <input type="checkbox" checked={!!filters.gamePass} onChange={(e) => set('gamePass', e.target.checked)} /> Game Pass
      </label>
      <label className="filter-check sale">
        <input type="checkbox" checked={!!filters.onSale} onChange={(e) => set('onSale', e.target.checked)} /> On sale
      </label>
      <select onChange={(e) => onSort(e.target.value)} value={sort} className="filter-select cyan sort" aria-label="Sort by">
        {sorts.map((k) => <option value={k} key={k}>↕ {SORTS[k]}</option>)}
      </select>
      <span className="filter-count">
        {resultCount.toLocaleString()} games
        {active > 0 && (
          <button className="filter-reset" onClick={() => { onFilter({}); onSearch(''); }}>✕ reset</button>
        )}
      </span>
    </div>
  );
}
