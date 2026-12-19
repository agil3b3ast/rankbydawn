import React, { useEffect, useState } from 'react';
import { safeHref } from './safe.js';
import { keyShopLinks } from './monetization';

// Live PC prices, fetched in the browser when a game is opened (CheapShark: free,
// no key, CORS enabled). Shows the cheapest current offers across ~30 stores and
// the lowest price ever recorded. Prices are US store prices in USD.
const API = 'https://www.cheapshark.com/api/1.0';
let storesPromise = null;

function loadStores() {
  if (!storesPromise) {
    const cached = sessionStorage.getItem('cs-stores');
    storesPromise = cached
      ? Promise.resolve(JSON.parse(cached))
      : fetch(`${API}/stores`)
          .then((r) => (r.ok ? r.json() : []))
          .then((list) => {
            const map = Object.fromEntries(list.map((s) => [s.storeID, s.storeName]));
            sessionStorage.setItem('cs-stores', JSON.stringify(map));
            return map;
          })
          .catch(() => ({}));
  }
  return storesPromise;
}

const money = (v) => `$${Number(v).toFixed(2)}`;

export default function LiveDeals({ steamId, name }) {
  const [state, setState] = useState({ status: 'loading' });

  useEffect(() => {
    let alive = true;
    setState({ status: 'loading' });
    (async () => {
      const lookup = steamId
        ? `${API}/games?steamAppID=${steamId}`
        : `${API}/games?title=${encodeURIComponent(name)}&exact=1&limit=1`;
      const found = await fetch(lookup).then((r) => (r.ok ? r.json() : []));
      const id = found?.[0]?.gameID;
      if (!id) return alive && setState({ status: 'none' });
      const [game, stores] = await Promise.all([fetch(`${API}/games?id=${id}`).then((r) => r.json()), loadStores()]);
      const deals = (game.deals || [])
        .map((d) => ({ ...d, store: stores[d.storeID] || `Store ${d.storeID}` }))
        .sort((a, b) => a.price - b.price)
        .slice(0, 5);
      if (alive) setState({ status: deals.length ? 'ok' : 'none', deals, lowest: game.cheapestPriceEver });
    })().catch(() => alive && setState({ status: 'error' }));
    return () => {
      alive = false;
    };
  }, [steamId, name]);

  if (state.status === 'none' || state.status === 'error') return null;
  return (
    <div className="modal-section live-deals">
      <h2>Best PC prices right now <small className="live-dot">live</small></h2>
      {state.status === 'loading' ? (
        <p className="muted">Checking prices in 30+ stores…</p>
      ) : (
        <>
          <ul className="deal-list">
            {state.deals.map((d) => (
              <li key={d.dealID}>
                <a href={`https://www.cheapshark.com/redirect?dealID=${encodeURIComponent(d.dealID)}`} target="_blank" rel="noopener noreferrer">
                  <span className="deal-store">{d.store}</span>
                  <span className="deal-price">{Number(d.price) === 0 ? 'Free' : money(d.price)}</span>
                  {Number(d.savings) >= 1 && <span className="deal-cut">-{Math.round(d.savings)}%</span>}
                  {Number(d.savings) >= 1 && <s className="deal-was">{money(d.retailPrice)}</s>}
                </a>
              </li>
            ))}
          </ul>
          {state.lowest?.price && (
            <p className="muted">
              Lowest price ever: <b>{money(state.lowest.price)}</b>
              {state.lowest.date ? ` (${new Date(state.lowest.date * 1000).toLocaleDateString('en', { month: 'short', year: 'numeric' })})` : ''}
              {' · '}US stores, USD · via CheapShark
            </p>
          )}
          <p className="muted">
            Key resellers too:{' '}
            {(() => {
              const k = keyShopLinks(name)[0];
              return (
                <a href={safeHref(k.url)} target="_blank" rel={k.affiliate ? 'sponsored noopener noreferrer' : 'noopener noreferrer'}>
                  compare on Allkeyshop ↗{k.affiliate ? ' · ADV (affiliate link)' : ''}
                </a>
              );
            })()}{' '}
            (check the seller rating and the key’s region)
          </p>
        </>
      )}
    </div>
  );
}
