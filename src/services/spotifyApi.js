import { getValidAccessToken, clearTokens } from './spotifyAuth';
import { filterTracks } from './kosherFilter';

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
    const rawMsg = data?.error?.message || text?.trim() || `Spotify API error (${resp.status})`;
    if (/active premium subscription required/i.test(rawMsg)) {
      clearTokens();
      throw new Error(
        'Spotify blocked API access: Spotify now requires the owner of the Spotify Developer App to have an active Spotify Premium subscription (or be added under Dashboard → User Management). You can still search the full live Jewish catalog & play previews right here without Spotify login!'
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
    name: t.name,
    artists: (t.artists || []).map((a) => ({ id: a.id, name: a.name })),
    artistDisplay: (t.artists || []).map((a) => a.name).join(', '),
    album: t.album?.name || '',
    image: t.album?.images?.[1]?.url || t.album?.images?.[0]?.url || '',
    duration_ms: t.duration_ms || 0,
    preview_url: t.preview_url || '',
    uri: t.uri,
    explicit: Boolean(t.explicit),
    spotifyUrl: t.external_urls?.spotify || `https://open.spotify.com/track/${t.id}`,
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

export async function searchKosherTracks(term, filterOptions = {}) {
  const q = String(term || '').trim();
  if (!q) return { passed: [], blocked: [], total: 0, counts: {} };
  const data = await apiFetch(`/search?type=track&limit=50&q=${encodeURIComponent(q)}`);
  const raw = (data?.tracks?.items || []).map(normalizeSpotifyTrack).filter(Boolean);
  return filterTracks(raw, filterOptions);
}

/**
 * Live public catalog search (works with ZERO Spotify login or Premium subscription).
 * Fetches real tracks, album art, and 30s audio previews from Apple's public search API,
 * then runs them through the exact same strict Kosher & Kol Isha filter!
 */
export async function searchPublicKosherTracks(term, filterOptions = {}) {
  const q = String(term || '').trim();
  if (!q) return { passed: [], blocked: [], total: 0, counts: {}, rawTracks: [] };
  const resp = await fetch(
    `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=60`
  );
  if (!resp.ok) throw new Error(`Catalog search error (${resp.status})`);
  const data = await resp.json();
  const raw = (data?.results || [])
    .filter((r) => r.trackId && r.trackName && r.artistName)
    .map((r) => {
      const splitArtists = String(r.artistName)
        .split(/,|&|feat\.?|ft\.?/i)
        .map((s) => s.trim())
        .filter(Boolean)
        .map((name) => ({ name }));
      return {
        id: `pub-${r.trackId}`,
        name: r.trackName,
        artists: splitArtists.length ? splitArtists : [{ name: r.artistName }],
        artistDisplay: r.artistName,
        album: r.collectionName || '',
        image: (r.artworkUrl100 || '').replace('100x100', '300x300'),
        duration_ms: r.trackTimeMillis || 0,
        preview_url: r.previewUrl || '',
        uri: `spotify:search:${r.artistName} ${r.trackName}`,
        spotifySearchUrl: `https://open.spotify.com/search/${encodeURIComponent(`${r.artistName} ${r.trackName}`)}`,
        explicit: r.trackExplicitness === 'explicit',
        isDemo: true,
      };
    });
  const res = filterTracks(raw, filterOptions);
  return { ...res, rawTracks: raw };
}

export async function savePlaylistToSpotify({ name, description = '', isPublic = false, trackUris = [] }) {
  const cleanName = String(name || '').trim();
  if (!cleanName) throw new Error('Please give your playlist a name.');
  if (!trackUris.length) throw new Error('Add at least one track before saving.');

  const user = await fetchCurrentUser();
  const created = await apiFetch(`/users/${encodeURIComponent(user.id)}/playlists`, {
    method: 'POST',
    body: JSON.stringify({
      name: cleanName,
      description: description || 'Created with Jamming · Kosher Jewish Music Filter',
      public: Boolean(isPublic),
    }),
  });

  for (let i = 0; i < trackUris.length; i += 100) {
    await apiFetch(`/playlists/${encodeURIComponent(created.id)}/tracks`, {
      method: 'POST',
      body: JSON.stringify({ uris: trackUris.slice(i, i + 100) }),
    });
  }
  return {
    id: created.id,
    name: created.name,
    url: created.external_urls?.spotify || `https://open.spotify.com/playlist/${created.id}`,
    trackCount: trackUris.length,
  };
}

export async function fetchUserPlaylists() {
  const data = await apiFetch('/me/playlists?limit=30');
  return (data?.items || []).filter(Boolean).map((p) => ({
    id: p.id,
    name: p.name,
    image: p.images?.[0]?.url || '',
    totalTracks: p.tracks?.total || 0,
    owner: p.owner?.display_name || '',
    url: p.external_urls?.spotify || `https://open.spotify.com/playlist/${p.id}`,
  }));
}

export async function fetchFilteredPlaylistTracks(playlistId, filterOptions = {}) {
  const data = await apiFetch(`/playlists/${encodeURIComponent(playlistId)}/tracks?limit=100`);
  const raw = (data?.items || [])
    .map((item) => normalizeSpotifyTrack(item?.track))
    .filter(Boolean);
  return filterTracks(raw, filterOptions);
}
