import React from 'react';

const OPTIONS = ['PC', 'PlayStation', 'Xbox', 'Switch', 'Mobile', 'Game Pass'];

// "What do you play on?" – remembered in this browser and applied to every list.
export default function MyPlatforms({ value, onChange }) {
  const toggle = (p) => onChange(value.includes(p) ? value.filter((x) => x !== p) : [...value, p]);
  return (
    <div className="my-platforms container" role="group" aria-label="My platforms">
      <span className="my-platforms-label">I play on</span>
      <button type="button" className={`chip ${value.length ? '' : 'is-on'}`} aria-pressed={!value.length} onClick={() => onChange([])}>
        Everything
      </button>
      {OPTIONS.map((p) => (
        <button type="button" key={p} className={`chip ${value.includes(p) ? 'is-on' : ''}`} aria-pressed={value.includes(p)} onClick={() => toggle(p)}>
          {p}
        </button>
      ))}
    </div>
  );
}
