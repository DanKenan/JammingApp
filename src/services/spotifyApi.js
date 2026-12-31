import { cachedFetch } from './cacheService';
import { getValidAccessToken, clearTokens } from './spotifyAuth';
import { filterTracks, resolveCanonical } from './kosherFilter';

function safeParseJson(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function apiFetch(endpoint, options = {}) {
  const token = await getValidAccessToken();
  if (!token) throw new Error('Not signed in to Spotify.');
  const resp = await fetch(`https://api.spotify.com/v1${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  if (resp.status === 401) {
    clearTokens();
    throw new Error('Spotify session expired. Please reconnect.');
  }
  const text = await resp.text();
  const data = safeParseJson(text);
  if (!resp.ok) {
    const rawMsg =
      data?.error?.message ||
      text?.trim() ||
      `Spotify API error (${resp.status})`;
    if (/active premium subscription required/i.test(rawMsg)) {
      clearTokens();
      throw new Error(
        'Spotify blocked API access: Spotify now requires the owner of the Spotify Developer App to have an active Spotify Premium subscription (or be added under Dashboard → User Management). You can still search the full live Jewish catalog & play previews right here without Spotify login!',
      );
    }
    throw new Error(rawMsg);
  }
  return data || {};
}

function normalizeSpotifyTrack(t) {
  if (!t || !t.id) return null;
  return {
    id: t.id,
    popularity: t.popularity,
    name: t.name,
    artists: (t.artists || []).map((a) => ({ id: a.id, name: a.name })),
    artistDisplay: (t.artists || []).map((a) => a.name).join(', '),
    album: t.album?.name || '',
    image: t.album?.images?.[1]?.url || t.album?.images?.[0]?.url || '',
    duration_ms: t.duration_ms || 0,
    preview_url: t.preview_url || '',
    uri: t.uri,
    explicit: Boolean(t.explicit),
    spotifyUrl:
      t.external_urls?.spotify || `https://open.spotify.com/track/${t.id}`,
    isDemo: false,
  };
}

export async function fetchCurrentUser() {
  const u = await apiFetch('/me');
  return {
    id: u.id,
    name: u.display_name || u.id,
    email: u.email || '',
    product: u.product || 'free',
    image: u.images?.[0]?.url || '',
  };
}

export async function spotifySearch(term, user) {
  return (
    await cachedFetch('search:' + user.id + ':' + term, async () => {
      const data = await apiFetch(
        '/search?type=track&limit=10&q=' + encodeURIComponent(term),
      );
      return data.tracks.items.map(normalizeSpotifyTrack).filter(Boolean);
    })
  ).data;
}

export async function favorites(user) {
  return (
    await cachedFetch('top:' + user.id, async () =>
      (await apiFetch('/me/top/tracks?limit=50')).items
        .map(normalizeSpotifyTrack)
        .filter(Boolean),
    )
  ).data;
}

export async function matchSpotify(track, user, options) {
  if (track.uri?.startsWith('spotify:track:')) return track;
  const artist = track.artists[0].name;
  const results = await spotifySearch(track.name + ' ' + artist, user);
  return filterTracks(results, options).passed.find(
    (t) =>
      resolveCanonical(t.name) === resolveCanonical(track.name) &&
      resolveCanonical(t.artists[0].name) === resolveCanonical(artist),
  );
}

export async function savePlaylistToSpotify({
  name,
  description = '',
  isPublic = false,
  trackUris = [],
}) {
  const cleanName = String(name || '').trim();
  if (!cleanName) throw new Error('Please give your playlist a name.');
  if (!trackUris.length)
    throw new Error('Add at least one track before saving.');

  const created = await apiFetch(`/me/playlists`, {
    method: 'POST',
    body: JSON.stringify({
      name: cleanName,
      description: description || 'Created with YiddisheVibes',
      public: Boolean(isPublic),
    }),
  });

  for (let i = 0; i < trackUris.length; i += 100) {
    await apiFetch(`/playlists/${encodeURIComponent(created.id)}/items`, {
      method: 'POST',
      body: JSON.stringify({ uris: trackUris.slice(i, i + 100) }),
    });
  }
  return {
    id: created.id,
    name: created.name,
    url:
      created.external_urls?.spotify ||
      `https://open.spotify.com/playlist/${created.id}`,
    trackCount: trackUris.length,
  };
}

export async function fetchUserPlaylists() {
  const data = await pages('/me/playlists');
  return (data?.items || []).filter(Boolean).map((p) => ({
    id: p.id,
    name: p.name,
    image: p.images?.[0]?.url || '',
    totalTracks: p.items?.total ?? p.tracks?.total ?? 0,
    owner: p.owner?.display_name || '',
    url:
      p.external_urls?.spotify || `https://open.spotify.com/playlist/${p.id}`,
  }));
}

export async function fetchFilteredPlaylistTracks(
  playlistId,
  filterOptions = {},
) {
  const data = await pages(
    `/playlists/${encodeURIComponent(playlistId)}/items`,
  );
  const raw = (data?.items || [])
    .map((item) => normalizeSpotifyTrack(item?.item ?? item?.track))
    .filter(Boolean);
  return filterTracks(raw, filterOptions);
}

async function pages(path) {
  const items = [];
  while (true) {
    const page = await apiFetch(path + '?limit=50&offset=' + items.length);
    items.push(...page.items);
    if (!page.next || !page.items.length) return { items };
  }
}

export function playOnDevice(device, uri, signal) {
  return apiFetch('/me/player/play?device_id=' + encodeURIComponent(device), {
    method: 'PUT',
    signal,
    body: JSON.stringify({ uris: [uri] }),
  });
}
