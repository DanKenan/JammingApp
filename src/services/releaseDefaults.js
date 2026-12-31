// Shared by Vite's production snapshot encoder and the browser decoder.
export function releaseDefaults(release) {
  return {
    albumId: release.id,
    album: release.name,
    image: release.image,
    artist: release.artist,
    artists: [{ name: release.artist }],
    releaseDate: release.releaseDate,
  };
}
