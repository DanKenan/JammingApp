export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const artist = url.searchParams.get('artist')?.trim();
  const artistSearch = url.searchParams.get('artistSearch')?.trim();
  const artistId = url.searchParams.get('artistId')?.trim();
  const album = url.searchParams.get('album')?.trim();
  const rawCountry = url.searchParams.get('country') || '';
  const country = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : '';
  const cSuffix = country ? `&country=${country}` : '';

  let upstream = '';
  let params;
  if (album) {
    if (!/^\d{1,20}$/.test(album)) return new Response('Invalid album id', { status: 400 });
    params = new URLSearchParams(country ? { album, country } : { album });
    upstream = `lookup?id=${album}&entity=song&limit=200${cSuffix}`;
  } else if (artistId) {
    if (!/^\d{1,20}$/.test(artistId)) return new Response('Invalid artistId', { status: 400 });
    params = new URLSearchParams(country ? { artistId, country } : { artistId });
    upstream = `lookup?id=${artistId}&entity=album&limit=200${cSuffix}`;
  } else if (artistSearch) {
    if (artistSearch.length > 160) return new Response('Invalid artistSearch', { status: 400 });
    params = new URLSearchParams(country ? { artistSearch, country } : { artistSearch });
    upstream = `search?term=${encodeURIComponent(artistSearch)}&entity=musicArtist&limit=10${cSuffix}`;
  } else if (artist) {
    if (artist.length > 160) return new Response('Invalid artist query', { status: 400 });
    params = new URLSearchParams(country ? { artist, country } : { artist });
    upstream = `search?term=${encodeURIComponent(artist)}&entity=song&limit=200${cSuffix}`;
  } else {
    return new Response('Missing query parameter', { status: 400 });
  }

  const key = new Request(url.origin + '/api/catalog?' + params.toString());
  const cache = caches.default;
  const hit = await cache.match(key);
  if (hit) return hit;

  const response = await fetch('https://itunes.apple.com/' + upstream);
  if (!response.ok) return new Response('Catalog unavailable', { status: 502 });
  const result = Response.json(await response.json(), {
    headers: { 'Cache-Control': 'public, max-age=86400' },
  });
  await cache.put(key, result.clone());
  return result;
}
