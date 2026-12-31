export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const artist = url.searchParams.get('artist')?.trim();
  const album = url.searchParams.get('album');
  if (album ? !/^\d{1,20}$/.test(album) : !artist || artist.length > 160)
    return new Response('Invalid catalog query', { status: 400 });

  const params = new URLSearchParams(album ? { album } : { artist });
  const key = new Request(url.origin + '/api/catalog?' + params);
  const cache = caches.default;
  const hit = await cache.match(key);
  if (hit) return hit;
  const upstream = album
    ? 'lookup?id=' + album
    : 'search?term=' + encodeURIComponent(artist);
  const response = await fetch(
    'https://itunes.apple.com/' + upstream + '&entity=song&limit=200',
  );
  if (!response.ok) return new Response('Catalog unavailable', { status: 502 });
  const result = Response.json(await response.json(), {
    headers: { 'Cache-Control': 'public, max-age=86400' },
  });
  await cache.put(key, result.clone());
  return result;
}
