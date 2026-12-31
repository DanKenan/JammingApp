import { cachedFetch } from './cacheService.js';
import { normalizeName } from './kosherFilter.js';

const pending = new Map();
export function lyricsFor(track) {
  const name = track.name,
    artist = track.artists[0].name;
  const params = new URLSearchParams({ track_name: name, artist_name: artist });
  const key = 'lyrics:' + params;
  if (pending.has(key)) return pending.get(key);
  const request = cachedFetch(key, async () => {
    const read = async (path) => {
      const response = await fetch(
        'https://lrclib.net/api/' + path + '?' + params,
        { signal: AbortSignal.timeout(8000) },
      );
      if (response.status === 404) return null;
      if (!response.ok) throw Error('Lyrics unavailable');
      return response.json();
    };
    const usable = (item) => item?.syncedLyrics || item?.plainLyrics;
    let result;
    try {
      result = await read('get');
    } catch {
      /* Try search when exact lookup fails. */
    }
    if (!usable(result)) {
      const found = await read('search');
      const matches =
        found?.filter(
          (r) =>
            usable(r) &&
            normalizeName(r.trackName) === normalizeName(name) &&
            normalizeName(r.artistName) === normalizeName(artist),
        ) || [];
      result = matches.find((r) => r.syncedLyrics) || matches[0];
    }
    return {
      synced: result?.syncedLyrics || '',
      plain: result?.plainLyrics || '',
    };
  })
    .then((r) => r.data)
    .finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}
