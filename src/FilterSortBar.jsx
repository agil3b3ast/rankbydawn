import React, { useState } from 'react';
import { CRACK_LABELS } from './data';
import { SORTS, PRICE_BANDS } from './filters';
import { num } from './format';

// Main controls (search, platform, sort) always visible; the rest behind
// "More filters" so the bar stays one or two lines even on a phone.
export default function FilterSortBar({ platforms, genres, years, onFilter, filters, sort, onSort, onSearch, searchQuery, resultCount, sorts = Object.keys(SORTS), defaults = {} }) {
  const [open, setOpen] = useState(false);
  const set = (k, v) => onFilter({ ...filters, [k]: v || undefined });
  const extra = ['genre', 'year', 'minScore', 'price', 'crack', 'gamePass', 'onSale', 'adult'].filter((k) => filters[k]).length;
  const active = Object.entries(filters).filter(([k, v]) => v && k !== 'notable').length + (searchQuery ? 1 : 0);
  return (
    <div className="filter-bar">
      <div className="filter-row">
        {searchQuery !== null && (
          <input
            type="search"
            placeholder="Filter by name…"
            value={searchQuery || ''}
            onChange={(e) => onSearch(e.target.value)}
            className="filter-input"
            aria-label="Filter by name"
          />
        )}
        <select onChange={(e) => set('platform', e.target.value)} value={filters.platform || ''} className="filter-select cyan" aria-label="Platform">
          <option value="">All platforms</option>
          {platforms.map((p) => <option value={p} key={p}>{p}</option>)}
        </select>
        <select onChange={(e) => onSort(e.target.value)} value={sort} className="filter-select cyan sort" aria-label="Sort by">
          {sorts.map((k) => <option value={k} key={k}>Sort: {SORTS[k]}</option>)}
        </select>
        <div className="seg tier-seg" role="group" aria-label="Production">
          {[['', 'All'], ['aaa', 'AAA'], ['indie', 'Indie']].map(([k, label]) => (
            <button key={k || 'all'} type="button" className={(filters.tier || '') === k ? 'is-on' : ''} aria-pressed={(filters.tier || '') === k}
              title={k === 'aaa' ? 'Big-budget games from major publishers' : k === 'indie' ? 'Independent studios and self-published games' : 'All games'}
              onClick={() => set('tier', k)}>{label}</button>
          ))}
        </div>
        <button type="button" className={`filter-more ${open || extra ? 'is-on' : ''}`} onClick={() => setOpen(!open)} aria-expanded={open}>
          More filters{extra ? ` · ${extra}` : ''}
        </button>
        <label className="filter-check" title="Hide games almost nobody has rated, followed or reviewed">
          <input type="checkbox" checked={!!filters.notable} onChange={(e) => set('notable', e.target.checked)} /> Known games only
        </label>
        <span className="filter-count">
          {num(resultCount)} {resultCount === 1 ? 'game' : 'games'}
          {active > 0 && (
            <button className="filter-reset" onClick={() => { onFilter({ notable: filters.notable || defaults.notable }); searchQuery !== null && onSearch(''); }}>✕ Clear</button>
          )}
        </span>
      </div>
      {(open || extra > 0) && (
        <div className="filter-row filter-extra">
          <select onChange={(e) => set('genre', e.target.value)} value={filters.genre || ''} className="filter-select pink" aria-label="Genre">
            <option value="">All genres</option>
            {genres.map((g) => <option value={g} key={g}>{g}</option>)}
          </select>
          {years && (
            <select onChange={(e) => set('year', e.target.value)} value={filters.year || ''} className="filter-select yellow" aria-label="Year">
              <option value="">Any year</option>
              {years.map((y) => <option value={y} key={y}>{y}</option>)}
            </select>
          )}
          <select onChange={(e) => set('minScore', Number(e.target.value))} value={filters.minScore || ''} className="filter-select yellow" aria-label="Minimum score">
            <option value="">Any score</option>
            <option value="70">Good (70+)</option>
            <option value="80">Great (80+)</option>
            <option value="90">Acclaimed (90+)</option>
          </select>
          <select
            onChange={(e) => set('price', e.target.value)}
            value={filters.price || ''}
            className="filter-select yellow"
            aria-label="Price"
            title="Today's lowest price in euro on the Italian Steam store or Xbox Store. PlayStation and Nintendo prices are not available: use the Allkeyshop link on the game page."
          >
            <option value="">Any price (€, Steam / Xbox IT)</option>
            {Object.entries(PRICE_BANDS).map(([k, [label]]) => <option value={k} key={k}>{label}</option>)}
          </select>
          <select onChange={(e) => set('crack', e.target.value)} value={filters.crack || ''} className="filter-select lime" aria-label="PC DRM and protection">
            <option value="">PC DRM: any</option>
            {['protected', 'weak-drm', 'drm-free', 'online'].map((k) => (
              <option value={k} key={k}>{CRACK_LABELS[k].label}</option>
            ))}
          </select>
          <label className="filter-check">
            <input type="checkbox" checked={!!filters.gamePass} onChange={(e) => set('gamePass', e.target.checked)} /> On Game Pass
          </label>
          <label className="filter-check sale">
            <input type="checkbox" checked={!!filters.onSale} onChange={(e) => set('onSale', e.target.checked)} /> On sale
          </label>
          <label className="filter-check adult">
            <input type="checkbox" checked={!!filters.adult} onChange={(e) => set('adult', e.target.checked)} /> Show adult-only (18+) games
          </label>
        </div>
      )}
    </div>
  );
}
