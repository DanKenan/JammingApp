import { getValidAccessToken, clearTokens } from './spotifyAuth';
import { filterTracks } from './kosherFilter';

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
  const data = text ? JSON.parse(text) : {};
  if (!resp.ok) {
    throw new Error(data?.error?.message || `Spotify API error (${resp.status})`);
  }
  return data;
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

  // Spotify accepts max 100 URIs per POST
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
