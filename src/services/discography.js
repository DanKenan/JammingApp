import { cachedFetch } from './cacheService.js';
import {
  resolveCanonical as key,
  filterTracks,
  getCatalogLists,
} from './kosherFilter.js';

const endpoints = {
  artistSearch: ['search?term=', 'musicArtist', 10],
  artistId: ['lookup?id=', 'album', 200],
  album: ['lookup?id=', 'song', 200],
  artist: ['search?term=', 'song', 200],
};
const inflight = new Map();
async function lookup(kind, value, country = '') {
  const query = new URLSearchParams({
    [kind]: value,
    ...(country ? { country } : {}),
  });
  const cacheKey = 'catalog-v2:' + query;
  if (inflight.has(cacheKey)) return inflight.get(cacheKey);
  const request = cachedFetch(cacheKey, async () => {
    async function read(url) {
      const response = await fetch(url);
      if (!response.ok) throw Error('Catalog temporarily unavailable');
      const { results } = await response.json();
      if (!Array.isArray(results)) throw Error('Invalid catalog response');
      return results;
    }
    if (!location.hostname.endsWith('.github.io')) {
      try {
        return await read('/api/catalog?' + query);
      } catch {
        /* Static hosts may serve an HTML fallback. */
      }
    }
    const [path, entity, limit] = endpoints[kind];
    const params = new URLSearchParams({
      entity,
      limit,
      ...(country ? { country } : {}),
    });
    return read(
      'https://itunes.apple.com/' +
        path +
        encodeURIComponent(value) +
        '&' +
        params,
    );
  })
    .then((r) => r.data)
    .finally(() => inflight.delete(cacheKey));
  inflight.set(cacheKey, request);
  return request;
}
const image = (r) => r.artworkUrl100?.replace('100x100', '400x400');
function tracks(results) {
  return results
    .filter((r) => r.trackId && r.artistName && r.trackName)
    .map((r) => ({
      id: 'yv-' + r.trackId,
      name: r.trackName,
      album: r.collectionName,
      albumId: String(r.collectionId),
      artistId: r.artistId,
      artists: r.artistName
        .split(/,|&|\b(?:feat|ft)\.?\s/i)
        .map((name) => ({ name: name.trim() })),
      image: image(r),
      releaseDate: r.releaseDate,
      explicit: r.trackExplicitness === 'explicit',
      preview_url: r.previewUrl,
      disc: r.discNumber,
      trackNumber: r.trackNumber,
    }));
}
export async function searchPublic(term) {
  return tracks(await lookup('artist', term));
}
export async function albumTracks(album) {
  let list = album.tracks;
  if (
    !list?.length ||
    album.needsTrackFetch ||
    list.length < album.trackCount
  ) {
    for (const country of ['', 'IL']) {
      list = tracks(await lookup('album', album.id, country)).filter(
        (t) => t.albumId === String(album.id),
      );
      if (list.length) break;
    }
  }
  return [...list].sort(
    (a, b) => (a.disc ?? 1) - (b.disc ?? 1) || a.trackNumber - b.trackNumber,
  );
}

export function splitReleases(results, artistId) {
  const albums = [],
    singles = [],
    seen = new Set();
  for (const r of results) {
    if (
      !artistId ||
      String(r.artistId) !== String(artistId) ||
      !r.collectionId ||
      !r.collectionName ||
      seen.has(r.collectionId)
    )
      continue;
    seen.add(r.collectionId);
    const studio =
      r.trackCount >= 4 && !/\b(?:single|ep)\b/i.test(r.collectionName);
    (studio ? albums : singles).push({
      id: String(r.collectionId),
      name: r.collectionName,
      artist: r.artistName,
      image: image(r),
      releaseDate: r.releaseDate,
      trackCount: r.trackCount,
    });
  }
  const newest = (a, b) =>
    (b.releaseDate || '').localeCompare(a.releaseDate || '');
  return { albums: albums.sort(newest), singles: singles.sort(newest) };
}

export async function remoteArtist(name, options) {
  const queries = new Set([name]);
  for (const [alias, english] of Object.entries(getCatalogLists().aliases)) {
    if (key(english) === key(name))
      queries.add(alias === name ? english : alias);
  }
  let official;
  for (const term of queries) {
    const results = await lookup('artistSearch', term);
    official = results.find(
      (r) => r.artistId && key(r.artistName) === key(name),
    );
    if (official) break;
  }
  if (!official) throw Error('No matching artist profile found.');
  const { artistId, artistName } = official;
  const [collections, songs] = await Promise.all([
    lookup('artistId', artistId),
    searchPublic(artistName).catch(() => []),
  ]);
  const releases = splitReleases(collections, artistId);
  const topTracks = filterTracks(
    songs.filter((t) => String(t.artistId) === String(artistId)),
    options,
  ).passed;
  return {
    name,
    ...releases,
    topTracks,
    image:
      topTracks[0]?.image ||
      releases.albums[0]?.image ||
      releases.singles[0]?.image,
  };
}
