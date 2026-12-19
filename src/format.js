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
