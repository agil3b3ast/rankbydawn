// Minimal HTTP helpers on top of Node's native fetch (Node >= 20): timeout,
// retry with exponential backoff, and a per-host rate limiter so every source
// stays inside its documented/free limits.

const UA = 'TheRankOfUsBot/1.0 (+https://agil3b3ast.github.io/therankofus/; open-source game catalogue, one daily run)';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Serialises calls and guarantees at least `minIntervalMs` between them. */
export function rateLimiter(minIntervalMs) {
  let next = 0;
  let chain = Promise.resolve();
  return (fn) => {
    const run = chain.then(async () => {
      const wait = next - Date.now();
      if (wait > 0) await sleep(wait);
      next = Date.now() + minIntervalMs;
      return fn();
    });
    chain = run.catch(() => {});
    return run;
  };
}

export class HttpError extends Error {
  constructor(status, url, body) {
    super(`HTTP ${status} for ${redact(url)}`);
    this.status = status;
    this.body = body;
  }
}

// Never print API keys in logs (they end up in public Actions logs).
export function redact(url) {
  return String(url).replace(/([?&](?:key|client_secret|client_id)=)[^&]+/gi, '$1***');
}

/**
 * fetch + JSON with retries on network errors, 429 and 5xx.
 * @param {string} url
 * @param {RequestInit & {timeoutMs?: number, retries?: number, raw?: boolean}} opts
 */
export async function fetchJson(url, opts = {}) {
  const { timeoutMs = 30000, retries = 4, raw = false, headers = {}, ...rest } = opts;
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        ...rest,
        headers: { 'User-Agent': UA, Accept: 'application/json', ...headers },
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (res.ok) {
        if (raw) return res;
        const text = await res.text();
        try {
          return JSON.parse(text);
        } catch {
          // e.g. a redirect to an HTML page: retrying won't help
          throw new HttpError(422, url, `non-JSON response: ${text.slice(0, 80)}`);
        }
      }
      const body = await res.text().catch(() => '');
      const err = new HttpError(res.status, url, body.slice(0, 300));
      if (res.status !== 429 && res.status < 500) throw err; // not retryable
      lastErr = err;
      const retryAfter = Number(res.headers.get('retry-after'));
      await sleep(retryAfter > 0 ? retryAfter * 1000 : 2000 * 2 ** attempt);
    } catch (err) {
      if (err instanceof HttpError && err.status !== 429 && err.status < 500) throw err;
      lastErr = err;
      if (attempt < retries) await sleep(1500 * 2 ** attempt);
    }
  }
  throw lastErr;
}

export { sleep };
