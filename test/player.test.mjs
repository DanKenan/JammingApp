import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampSeek,
  nextSpeed,
  parseLrc,
  activeLine,
  sdkEnded,
} from '../src/services/player.js';

test('skip ten seconds clamps to both ends and handles unknown metadata', () => {
  assert.equal(clampSeek(3 - 10, 30), 0);
  assert.equal(clampSeek(27 + 10, 30), 30);
  assert.equal(clampSeek(12 + 10, 30), 22);
  assert.equal(clampSeek(10, NaN), 0);
});
test('speed cycles through each supported rate and wraps', () => {
  let rate = 1;
  assert.deepEqual(
    Array.from({ length: 5 }, () => (rate = nextSpeed(rate))),
    [1.25, 1.5, 2, 0.75, 1],
  );
});
test('LRC handles fractions, repeated timestamps, offset, Hebrew and metadata', () => {
  const lines = parseLrc(
    '[ar:Test]\n[offset:+100]\n[01:02.125][00:05.20]שלום\n[00:01]Hello\n[00:70]Invalid',
  );
  assert.deepEqual(lines, [
    { time: 1.1, text: 'Hello' },
    { time: 5.3, text: 'שלום' },
    { time: 62.225, text: 'שלום' },
  ]);
});
test('active line changes at the timestamp, including seeks and before the first line', () => {
  const lines = parseLrc('[00:01]a\n[00:03]b');
  assert.deepEqual(
    [0, 1, 2.99, 3, 9, 1].map((t) => activeLine(lines, t)),
    [-1, 0, 0, 1, 1, 0],
  );
  assert.equal(activeLine([], 2), -1);
});
test('SDK end reset advances once, ordinary pauses do not', () => {
  const reset = { paused: true, duration: 30000, position: 0 };
  assert.equal(sdkEnded({ paused: false, position: 29500 }, reset), true);
  assert.equal(sdkEnded({ paused: false, position: 5000 }, reset), false);
  assert.equal(sdkEnded(reset, reset), false);
});

import { lyricsFor } from '../src/services/lyrics.js';
test('lyrics use exact metadata, fall back to matching search results, and reuse the cached response', async (t) => {
  const data = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k) => data.get(k), setItem: (k, v) => data.set(k, v) },
  });
  t.after(() => delete globalThis.localStorage);
  const track = { name: 'Test & Demo', artists: [{ name: 'Example' }] };
  const calls = t.mock.method(globalThis, 'fetch', async (url) => {
    const request = new URL(url);
    assert.equal(request.searchParams.get('track_name'), track.name);
    assert.equal(request.searchParams.get('artist_name'), 'Example');
    if (request.pathname === '/api/get')
      return new Response(null, { status: 404 });
    assert.equal(request.pathname, '/api/search');
    return Response.json([
      { artistName: 'Other', trackName: track.name, plainLyrics: 'wrong' },
      { artistName: 'Example', trackName: track.name, plainLyrics: 'שלום' },
    ]);
  });
  const result = await lyricsFor(track);
  assert.equal(result.plain, 'שלום');
  assert.deepEqual(await lyricsFor(track), result);
  assert.equal(calls.mock.callCount(), 2);
});
