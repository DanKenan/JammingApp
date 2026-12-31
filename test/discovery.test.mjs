import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex, ranked } from '../src/services/search.js';
import {
  splitReleases,
  albumTracks,
  remoteArtist,
} from '../src/services/discography.js';

const artist = 'Avraham Fried';
const index = buildIndex(
  [{ name: 'Avraham Fried Live' }, { name: artist }],
  [{ name: 'Avraham Fried in Concert', artist }],
  [
    { name: 'Avraham Fried Medley', artist },
    { name: 'Avraham Fried', artist, explicit: true },
  ],
  { customAllowed: ['Avraham Fried Live'] },
);
test('All puts the exact artist first, then other artists, albums and eligible songs', () => {
  const results = ranked(index, 'avraham fried');
  assert.deepEqual(Object.keys(results), ['Artists', 'Albums', 'Songs']);
  assert.equal(results.Artists[0].name, artist);
  assert.equal(results.Artists[1].name, 'Avraham Fried Live');
  assert.equal(results.Albums[0].name, 'Avraham Fried in Concert');
  assert.deepEqual(
    results.Songs.map((t) => t.name),
    ['Avraham Fried Medley'],
  );
});
for (const mode of ['Artists', 'Songs', 'Albums']) {
  test(mode + ' only returns matches from the selected category', () => {
    const matches = ranked(index, 'friED', mode);
    assert.deepEqual(
      Object.keys(matches).filter((k) => matches[k].length),
      [mode],
    );
  });
}
test('artist index handles partial Hebrew aliases and block overrides', () => {
  assert.ok(
    ranked(index, 'אברהם פר', 'Artists').Artists.some((a) => a.name === artist),
  );
  const filtered = buildIndex([], [], [], { customBlocked: [artist] });
  assert.ok(!ranked(filtered, artist).Artists.some((a) => a.name === artist));
});
const collection = (
  collectionId,
  collectionName,
  trackCount,
  artistId = 123,
) => ({
  artistId,
  collectionId,
  collectionName,
  trackCount,
  artistName: artist,
});
test('only official studio and live releases with at least four tracks are albums', () => {
  const { albums, singles } = splitReleases(
    [
      collection(1, 'Live', 4),
      collection(2, 'Short', 3),
      collection(3, 'Concert - EP', 6),
      collection(4, 'Mix - Single', 5),
      collection(5, 'Other', 9, 456),
      collection(6, 'Studio', 8),
    ],
    '123',
  );
  assert.deepEqual(
    albums.map((a) => a.name),
    ['Live', 'Studio'],
  );
  assert.deepEqual(
    singles.map((a) => a.name),
    ['Short', 'Concert - EP', 'Mix - Single'],
  );
});
function mockCatalog(t, host, respond) {
  globalThis.location = { hostname: host };
  t.after(() => delete globalThis.location);
  return t.mock.method(globalThis, 'fetch', async (url) =>
    Response.json({ results: respond(new URL(url, 'https://' + host)) }),
  );
}
test('artist lookup skips namesakes with different names and defers tracklist requests', async (t) => {
  const calls = mockCatalog(t, 'app.pages.dev', (url) => {
    const p = url.searchParams;
    if (p.has('artistSearch'))
      return [
        { artistId: 999, artistName: 'Avraham Fried Tribute' },
        { artistId: 123, artistName: artist },
      ];
    if (p.get('artistId') === '123')
      return [collection(1, 'Studio', 6), collection(2, 'Short', 1)];
    return [];
  });
  const profile = await remoteArtist(artist, {});
  assert.equal(profile.albums.length, 1);
  assert.equal(profile.singles.length, 1);
  assert.ok(calls.mock.calls.every((c) => !c.arguments[0].includes('?album=')));
});
test('Pages lookup retries empty US releases in IL, matches collection and orders tracks', async (t) => {
  const calls = mockCatalog(t, 'dankenan.github.io', (url) => {
    assert.equal(url.hostname, 'itunes.apple.com');
    if (url.searchParams.get('country') !== 'IL')
      return [collection(1, 'Studio', 6)];
    return [2, 1, 3].map((n) => ({
      trackId: n,
      trackName: 'Track ' + n,
      artistName: artist,
      trackNumber: n,
      collectionId: n === 3 ? 2 : 1,
    }));
  });
  const list = await albumTracks({
    id: '1',
    tracks: [],
    needsTrackFetch: true,
  });
  assert.deepEqual(
    list.map((t) => t.trackNumber),
    [1, 2],
  );
  assert.equal(calls.mock.callCount(), 2);
});
test('search by artist includes their catalog below title matches', () => {
  const releases = [
    { artist, name: 'Keep Climbing' },
    { artist, name: 'Avraham Fried Live' },
  ];
  const catalog = buildIndex([], releases, [{ artist, name: 'Hofachto' }]);
  const result = ranked(catalog, artist);
  assert.deepEqual(result.Albums, [releases[1], releases[0]]);
  assert.equal(result.Songs[0].name, 'Hofachto');
});
