const DEFAULT_CLIENT_ID = import.meta.env.VITE_SPOTIFY_CLIENT_ID || 'de39294ccd3e41d18bd380bdf82f52ff';
const STORAGE_PREFIX = 'jamming_kosher_spotify_';

export const SPOTIFY_SCOPES = [
  'playlist-read-private',
  'playlist-read-collaborative',
  'playlist-modify-public',
  'playlist-modify-private',
  'user-read-private',
  'user-top-read',
  'streaming',
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-email',
].join(' ');

export function getClientId() {
  return localStorage.getItem(STORAGE_PREFIX + 'client_id') || DEFAULT_CLIENT_ID;
}

export function setClientId(id) {
  const clean = String(id || '').trim();
  if (clean) localStorage.setItem(STORAGE_PREFIX + 'client_id', clean);
  else localStorage.removeItem(STORAGE_PREFIX + 'client_id');
}

export function getRedirectUri() {
  const path = window.location.pathname.endsWith('/') ? window.location.pathname : window.location.pathname + '/';
  return window.location.origin + path;
}

export function generateCodeVerifier(length = 64) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export async function generateCodeChallenge(verifier) {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function getStoredToken() {
  const token = localStorage.getItem(STORAGE_PREFIX + 'access_token');
  const exp = Number(localStorage.getItem(STORAGE_PREFIX + 'expires_at') || '0');
  if (!token || Date.now() >= exp - 30000) return null;
  return token;
}

export function getRefreshToken() {
  return localStorage.getItem(STORAGE_PREFIX + 'refresh_token') || null;
}

export function clearTokens() {
  for (const k of ['access_token', 'refresh_token', 'expires_at', 'pkce_verifier', 'oauth_state']) {
    localStorage.removeItem(STORAGE_PREFIX + k);
    sessionStorage.removeItem(STORAGE_PREFIX + k);
  }
}

function saveTokenResponse(data) {
  if (!data?.access_token) throw new Error(data?.error_description || data?.error || 'Spotify did not return an access token');
  const expiresAt = Date.now() + Number(data.expires_in || 3600) * 1000;
  localStorage.setItem(STORAGE_PREFIX + 'access_token', data.access_token);
  localStorage.setItem(STORAGE_PREFIX + 'expires_at', String(expiresAt));
  if (data.refresh_token) {
    localStorage.setItem(STORAGE_PREFIX + 'refresh_token', data.refresh_token);
  }
  return data.access_token;
}

export async function startSpotifyLogin() {
  const clientId = getClientId();
  if (!clientId) throw new Error('Please enter your Spotify Client ID in Settings first.');
  const verifier = generateCodeVerifier(64);
  const challenge = await generateCodeChallenge(verifier);
  const state = generateCodeVerifier(16);
  sessionStorage.setItem(STORAGE_PREFIX + 'pkce_verifier', verifier);
  sessionStorage.setItem(STORAGE_PREFIX + 'oauth_state', state);

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: getRedirectUri(),
    code_challenge_method: 'S256',
    code_challenge: challenge,
    state,
    scope: SPOTIFY_SCOPES,
  });
  window.location.assign(`https://accounts.spotify.com/authorize?${params.toString()}`);
}

export async function handleSpotifyCallback() {
  const url = new URL(window.location.href);
  const err = url.searchParams.get('error');
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');

  if (err) {
    window.history.replaceState({}, '', window.location.pathname);
    throw new Error(`Spotify login cancelled or rejected: ${err}`);
  }
  if (!code) return null;

  const expectedState = sessionStorage.getItem(STORAGE_PREFIX + 'oauth_state');
  const verifier = sessionStorage.getItem(STORAGE_PREFIX + 'pkce_verifier');
  window.history.replaceState({}, '', window.location.pathname);

  if (!verifier || (expectedState && state !== expectedState)) {
    throw new Error('Login session expired — please click Connect Spotify again.');
  }

  const body = new URLSearchParams({
    client_id: getClientId(),
    grant_type: 'authorization_code',
    code,
    redirect_uri: getRedirectUri(),
    code_verifier: verifier,
  });
  const resp = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error_description || data.error || 'Token exchange failed. Confirm Redirect URI matches your Spotify Developer Dashboard.');
  }
  return saveTokenResponse(data);
}

export async function getValidAccessToken() {
  const existing = getStoredToken();
  if (existing) return existing;
  const rt = getRefreshToken();
  if (!rt) return null;

  const body = new URLSearchParams({
    client_id: getClientId(),
    grant_type: 'refresh_token',
    refresh_token: rt,
  });
  const resp = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!resp.ok) {
    clearTokens();
    return null;
  }
  const data = await resp.json();
  return saveTokenResponse(data);
}
