/**
 * Cost-effective 2-tier cache for YiddisheVibes:
 *  Tier 1: Pre-warmed static catalogSnapshot.json (served at $0 from CDN edge across all users).
 *  Tier 2: Persistent localStorage TTL cache (24h default) + optional shared edge cache endpoint
 *          (Cloudflare Worker/KV Cache API) so repeated artist/album lookups never re-hit Spotify/iTunes.
 */
const PREFIX = 'yv_cache_v1_';
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export function getCached(key) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const { expiresAt, value } = JSON.parse(raw);
    if (Date.now() >= expiresAt) {
      localStorage.removeItem(PREFIX + key);
      return null;
    }
    return value;
  } catch {
    return null;
  }
}

export function setCached(key, value, ttlMs = DEFAULT_TTL_MS) {
  try {
    localStorage.setItem(
      PREFIX + key,
      JSON.stringify({ expiresAt: Date.now() + ttlMs, value })
    );
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export async function cachedFetch(key, fetcher, ttlMs = DEFAULT_TTL_MS) {
  const hit = getCached(key);
  if (hit !== null) return { data: hit, fromCache: true };
  const data = await fetcher();
  setCached(key, data, ttlMs);
  return { data, fromCache: false };
}
