import React from 'react';

const TABS = [
  ['featured', 'Featured'],
  ['upcoming', 'Upcoming'],
  ['released', 'Released'],
  ['rankings', 'Rankings']
];

// Always-visible tab bar (Bulma's navbar-menu is hidden on mobile without a burger).
const Navbar = ({ activeTab, setActiveTab }) => (
  <nav className="navbar is-primary site-nav" role="navigation" aria-label="main navigation">
    <a className="site-brand" href="#/" onClick={(e) => { e.preventDefault(); setActiveTab('featured'); }}>
      <span role="img" aria-label="controller">🎮</span> <span className="brand-text">Game Discovery</span>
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
  </nav>
);

export default Navbar;
