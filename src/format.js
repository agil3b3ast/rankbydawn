const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Human label for a release date honouring its precision (day/month/quarter/year/tba). */
export function releaseLabel(iso, precision) {
  if (!iso || precision === 'tba') return 'TBA';
  const [y, m, d] = iso.split('-').map(Number);
  if (precision === 'year') return String(y);
  if (precision === 'quarter') return `Q${Math.ceil(m / 3)} ${y}`;
  if (precision === 'month') return `${MONTHS[m - 1]} ${y}`;
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/** One number format across the site (the UI is English: 12,345). */
export const num = (n) => (n == null ? '' : Number(n).toLocaleString('en-US'));
/** 1234 → "1.2K", 2500000 → "2.5M". */
export const compact = (n) => (n == null ? '' : Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n));
/** "2022-02-25" → "Feb 25, 2022". */
export const fmtDate = (iso) => (iso ? releaseLabel(String(iso).slice(0, 10), 'day') : '');
/** Timestamp → "Dec 19, 2026, 04:23". */
export const fmtDateTime = (v) =>
  v ? new Date(v).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '';
export const yearOf = (iso) => (iso ? String(iso).slice(0, 4) : '');

/** The score in words, Metacritic-style, so nobody needs a legend. */
export function scoreWords(score) {
  if (score == null) return 'Not enough ratings';
  if (score >= 90) return 'Universal acclaim';
  if (score >= 80) return 'Great';
  if (score >= 70) return 'Good';
  if (score >= 55) return 'Mixed';
  return 'Poor';
}

/** "top 0.4%" from a 0-100 percentile, never "top 0%". */
export const topPercent = (p) => {
  if (p == null) return null;
  const t = 100 - p;
  return `Top ${t < 1 ? '1' : t < 10 ? t.toFixed(0) : Math.round(t)}%`;
};
