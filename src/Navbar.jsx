import React from 'react';

const TABS = [
  ['featured', 'Home'],
  ['upcoming', 'Upcoming'],
  ['released', 'Released'],
  ['rankings', 'Rankings'],
  ['free', 'Free']
];

// Always-visible tab bar with a search box that works from every page.
const Navbar = ({ activeTab, setActiveTab, searchQuery, onSearch, total }) => (
  <nav className="navbar is-primary site-nav" role="navigation" aria-label="main navigation">
    <a className="site-brand" href="#/" onClick={(e) => { e.preventDefault(); setActiveTab('featured'); }}>
      <span role="img" aria-label="controller">🎮</span> <span className="brand-text">GameHub</span>
    </a>
    <div className="site-tabs">
      {TABS.map(([key, label]) => (
        <a
          key={key}
          href={key === 'featured' ? '#/' : `#/${key}`}
          className={`navbar-item ${activeTab === key ? 'is-active' : ''}`}
          onClick={(e) => { e.preventDefault(); setActiveTab(key); }}
        >
          {label}
        </a>
      ))}
    </div>
    <form className="nav-search" role="search" onSubmit={(e) => e.preventDefault()}>
      <input
        type="search"
        placeholder={`Search ${total ? total.toLocaleString("en-US") : ""} games…`}
        aria-label="Search games"
        value={activeTab === 'search' ? searchQuery : ''}
        onFocus={() => activeTab !== 'search' && onSearch('')}
        onChange={(e) => onSearch(e.target.value)}
        autoFocus={activeTab === 'search'}
        enterKeyHint="search"
      />
    </form>
  </nav>
);

export default Navbar;
