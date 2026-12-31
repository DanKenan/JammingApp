import { releaseDefaults } from './releaseDefaults';
import snapshotUrl from '../data/catalogSnapshot.json?url';
import { resolveCanonical as key, filterTracks } from './kosherFilter';
import { remoteArtist } from './discography';
import { append } from './queue';

export const { artists, carousels } = await fetch(snapshotUrl).then((r) =>
  r.json(),
);
export const releases = artists.flatMap((a) => [...a.albums, ...a.singles]);
for (const release of releases) {
  const defaults = releaseDefaults(release);
  release.tracks = release.tracks.map((track) => ({ ...defaults, ...track }));
}
export const all = append(
  artists.flatMap((a) => a.topTracks),
  releases.flatMap((a) => a.tracks),
);

export async function artistPage(name, options) {
  const local = artists.find((a) => key(a.name) === key(name));
  if (!local) return remoteArtist(name, options);
  const songs = append(
    local.topTracks,
    [...local.albums, ...local.singles].flatMap((a) => a.tracks),
  );
  return { ...local, topTracks: filterTracks(songs, options).passed };
}
