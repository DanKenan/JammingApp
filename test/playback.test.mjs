import test from 'node:test';
import assert from 'node:assert/strict';
import { append, advance } from '../src/services/queue.js';
import { cachedFetch } from '../src/services/cacheService.js';

const album = [{ id: 1 }, { id: 2 }, { id: 3 }];
test('album append preserves order and ignores repeated tracks', () => {
  assert.deepEqual(append([album[0]], [...album, ...album]), album);
});
test('ended advances through the queue and stops after the last track', () => {
  let current = null;
  for (const track of album) {
    current = advance(album, current);
    assert.equal(current, track);
  }
  assert.equal(advance(album, current), null);
  assert.equal(advance(album, current, -1), album[1]);
});
test('cache reuses values until the 24 hour boundary', async (t) => {
  const data = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k) => data.get(k),
      setItem: (k, v) => data.set(k, v),
      removeItem: (k) => data.delete(k),
    },
  });
  t.after(() => delete globalThis.localStorage);
  let now = 0,
    calls = 0;
  t.mock.method(Date, 'now', () => now);
  const read = () => cachedFetch('artist', () => ++calls);
  assert.equal((await read()).data, 1);
  now = 86399999;
  assert.equal((await read()).fromCache, true);
  now++;
  assert.equal((await read()).data, 2);
});

import { onRequestGet } from '../functions/api/catalog.js';
test('edge cache shares public results across requests without forwarding credentials', async (t) => {
  const data = new Map();
  globalThis.caches = {
    default: {
      match: (k) => data.get(k.url),
      put: (k, r) => data.set(k.url, r),
    },
  };
  t.after(() => delete globalThis.caches);
  const upstream = t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(
      url,
      'https://itunes.apple.com/lookup?id=123&entity=song&limit=200',
    );
    return Response.json({ results: [{ trackId: 1 }] });
  });
  for (const visitor of ['a', 'b']) {
    const response = await onRequestGet({
      request: new Request(
        'https://example.org/api/catalog?album=123&visitor=' + visitor,
      ),
    });
    assert.equal(
      response.headers.get('cache-control'),
      'public, max-age=86400',
    );
    assert.equal((await response.json()).results[0].trackId, 1);
  }
  assert.equal(upstream.mock.callCount(), 1);
});
