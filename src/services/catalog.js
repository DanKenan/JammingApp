import snapshotUrl from '../data/catalogSnapshot.json?url';
const snapshot = await fetch(snapshotUrl).then((response) => response.json());
import { cachedFetch } from './cacheService';
import { resolveCanonical as key, filterTracks } from './kosherFilter';
import { append } from './queue';

export const { artists, carousels } = snapshot;
export const all = append(
  [],
  artists.flatMap((a) => [
    ...a.topTracks,
    ...a.albums.flatMap((b) => b.tracks),
  ]),
);
export const byArtist = (name) =>
  artists.find((a) => key(a.name) === key(name));

async function lookup(kind, value) {
  const query = new URLSearchParams({ [kind]: value });
  return (
    await cachedFetch('apple:' + query, async () => {
      let response = await fetch('/api/catalog?' + query);
      if (
        response.status === 404 ||
        response.headers.get('content-type')?.includes('text/html')
      ) {
        const path =
          kind === 'album'
            ? 'lookup?id=' + encodeURIComponent(value)
            : 'search?term=' + encodeURIComponent(value);
        response = await fetch(
          'https://itunes.apple.com/' + path + '&entity=song&limit=200',
        );
      }
      if (!response.ok) throw Error('Catalog temporarily unavailable');
      const { results } = await response.json();
      return results
        .filter((r) => r.trackId && r.artistName && r.trackName)
        .map((r) => ({
          id: 'yv-' + r.trackId,
          name: r.trackName,
          album: r.collectionName,
          albumId: r.collectionId,
          artists: r.artistName
            .split(/,|&|\b(?:feat|ft)\.?\s/i)
            .map((name) => ({ name: name.trim() })),
          image: r.artworkUrl100?.replace('100x100', '400x400'),
          releaseDate: r.releaseDate,
          explicit: r.trackExplicitness === 'explicit',
          preview_url: r.previewUrl,
          disc: r.discNumber,
          number: r.trackNumber,
        }));
    })
  ).data;
}
export const searchPublic = (term) => lookup('artist', term);
export const albumTracks = (album) =>
  album.tracks ||
  lookup('album', album.id).then((list) =>
    list
      .filter((t) => t.albumId === album.id)
      .sort((a, b) => a.disc - b.disc || a.number - b.number),
  );

export async function artistPage(name, options) {
  const local = byArtist(name);
  const safe = (list) => filterTracks(list, options).passed;
  if (local)
    return {
      ...local,
      topTracks: safe(
        append(
          local.topTracks,
          local.albums.flatMap((a) => a.tracks),
        ),
      ),
      albums: local.albums
        .map((a) => ({ ...a, tracks: safe(a.tracks) }))
        .filter((a) => a.tracks.length),
    };
  const topTracks = safe(await searchPublic(name)).filter((t) =>
    t.artists.some((a) => key(a.name) === key(name)),
  );
  const albums = new Map();
  for (const t of topTracks)
    if (t.albumId)
      albums.set(t.albumId, { id: t.albumId, name: t.album, image: t.image });
  return {
    name,
    topTracks,
    image: topTracks[0]?.image,
    albums: [...albums.values()],
  };
}
