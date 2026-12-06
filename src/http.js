// Tiny fetch wrapper: timeouts, one retry on network/5xx errors, an in-memory TTL
// cache, and de-duplication of identical in-flight requests. Upstreams are free
// services, so every caller goes through this cache.

import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
export const USER_AGENT = `instant-replay/${pkg.version} (+https://github.com/svvayyy/instant-replay)`;
export const VERSION = pkg.version;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Hide API keys if a URL ends up in an error message or log. */
export function redactUrl(url) {
  return String(url).replace(/([?&]key=)[^&]+/gi, '$1***');
}

export function createHttp({ fetchImpl = globalThis.fetch, timeoutMs = 10_000, maxEntries = 300 } = {}) {
  const cache = new Map(); // key -> { promise, pending, expires }

  function prune() {
    if (cache.size <= maxEntries) return;
    const now = Date.now();
    for (const [key, entry] of cache) {
      if (!entry.pending && entry.expires <= now) cache.delete(key);
    }
    // Still too big: drop the oldest finished entries (Map keeps insertion order).
    for (const [key, entry] of cache) {
      if (cache.size <= maxEntries) break;
      if (!entry.pending) cache.delete(key);
    }
  }

  async function doFetch(url, type, headers) {
    let lastError;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetchImpl(url, {
          headers: {
            'user-agent': USER_AGENT,
            accept: type === 'json' ? 'application/json' : '*/*',
            ...headers,
          },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) {
          const err = new Error(`HTTP ${res.status} from ${redactUrl(url)}`);
          err.status = res.status;
          err.upstream = true;
          throw err;
        }
        return type === 'json' ? await res.json() : await res.text();
      } catch (err) {
        lastError = err;
        err.upstream = true;
        const retryable = !err.status || err.status >= 500;
        if (!retryable || attempt === 1) break;
        await sleep(500);
      }
    }
    throw lastError;
  }

  function request(url, { ttlMs = 0, type = 'json', headers } = {}) {
    const key = `${type} ${url}`;
    const hit = cache.get(key);
    if (hit && (hit.pending || hit.expires > Date.now())) return hit.promise;

    const entry = { pending: true, expires: 0, promise: null };
    entry.promise = doFetch(url, type, headers).then(
      (value) => {
        entry.pending = false;
        entry.expires = Date.now() + ttlMs;
        if (!ttlMs) cache.delete(key);
        return value;
      },
      (err) => {
        cache.delete(key);
        throw err;
      },
    );
    cache.set(key, entry);
    prune();
    return entry.promise;
  }

  return {
    json: (url, opts) => request(url, { ...opts, type: 'json' }),
    text: (url, opts) => request(url, { ...opts, type: 'text' }),
    clear: () => cache.clear(),
  };
}
