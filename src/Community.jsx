import React from 'react';
import { safeHref } from './safe.js';
import { fmtDate, num } from './format';

const compact = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : num(n));

// Searches on the networks we cannot read (no free, legal API): plain links, nothing loads from them here.
function searchLinks(name) {
  const q = encodeURIComponent(name);
  const tag = name.normalize('NFKD').replace(/[^A-Za-z0-9]/g, '').toLowerCase();
  return [
    ['Twitch', `https://www.twitch.tv/search?term=${q}`],
    ['YouTube', `https://www.youtube.com/results?search_query=${q}+gameplay`],
    ['TikTok', `https://www.tiktok.com/search?q=${q}`],
    ['Instagram', tag ? `https://www.instagram.com/explore/tags/${tag}/` : null],
    ['Reddit', `https://www.reddit.com/search/?q=${q}`],
    ['X', `https://x.com/search?q=${q}`]
  ].filter(([, u]) => u);
}

const A = ({ href, children, className }) => (
  <a href={safeHref(href)} target="_blank" rel="noopener noreferrer" className={className}>{children}</a>
);

export default function Community({ game }) {
  const c = game.community || {};
  const socials = c.socials || [];
  const channels = c.channels || [];
  const news = c.news || [];
  return (
    <div className="modal-section community">
      <h2>Community & buzz</h2>
      {socials.length > 0 && (
        <div className="community-row">
          <strong className="link-block-title">Official channels</strong>
          <div className="link-buttons">
            {socials.map((s) => <A key={s.url} href={s.url} className="link-button">{s.label}</A>)}
          </div>
        </div>
      )}
      {channels.length > 0 && (
        <div className="community-row">
          <strong className="link-block-title">Who streams it on Twitch (last 30 days)</strong>
          <ol className="creator-list">
            {channels.slice(0, 6).map(([login, name, viewers, lang]) => (
              <li key={login}>
                <A href={`https://www.twitch.tv/${login}`}>{name}</A>
                <small>up to {compact(viewers)} viewers{lang && lang !== 'other' ? ` · ${lang.toUpperCase()}` : ''}</small>
              </li>
            ))}
          </ol>
        </div>
      )}
      {news.length > 0 && (
        <div className="community-row">
          <strong className="link-block-title">Latest news</strong>
          <ul className="news-list">
            {news.map(([title, url, date, feed]) => (
              <li key={url}>
                <A href={url}>{title}</A>
                <small>{[fmtDate(date), feed || 'official update'].filter(Boolean).join(' · ')}</small>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="community-row">
        <strong className="link-block-title">See who talks about it</strong>
        <div className="link-buttons">
          {searchLinks(game.name).map(([label, url]) => <A key={label} href={url} className="link-button">{label}</A>)}
        </div>
      </div>
      {(channels.length > 0 || news.length > 0) && (
        <p className="community-note">From Twitch and Steam News{c.at ? `, checked ${fmtDate(c.at)}` : ''}. Names and headlines only; links open the original.</p>
      )}
    </div>
  );
}
