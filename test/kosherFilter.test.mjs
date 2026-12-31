import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateArtist,
  evaluateTrack,
  filterTracks,
  getArtistStats,
  normalizeName,
} from '../src/services/kosherFilter.js';

test('catalog stats contain curated male Jewish artists, Kol Isha blocklist, and Hebrew aliases', () => {
  const s = getArtistStats();
  assert.ok(s.maleCount >= 900);
  assert.ok(s.femaleBlockedCount >= 70);
  assert.ok(s.aliasCount >= 50);
});

test('allows major male Jewish artists in English and Hebrew', () => {
  for (const name of ['Avraham Fried', 'אברהם פריד', 'Ishay Ribo', 'ישי ריבו', 'Benny Friedman', 'Chabad Niggunim', 'Shmueli Ungar']) {
    const r = evaluateArtist(name, { kolIshaSafe: true });
    assert.equal(r.allowed, true, `Expected ${name} to be allowed`);
  }
});

test('blocks female artists & girls choirs by default (Kol Isha Safe) and allows when toggled off', () => {
  for (const name of ['Ofra Haza', 'Achinoam Nini', 'Ashira Girls Choir', 'Barry Sisters']) {
    const blocked = evaluateArtist(name, { kolIshaSafe: true });
    assert.equal(blocked.allowed, false, `Expected ${name} blocked in Kol Isha mode`);
    assert.equal(blocked.reason, 'kol_isha_blocked');

    const allowed = evaluateArtist(name, { kolIshaSafe: false });
    assert.equal(allowed.allowed, true, `Expected ${name} allowed when Kol Isha toggle is off`);
  }
});

test('blocks non-Jewish / secular artists and dropped junk labels', () => {
  for (const name of ['Taylor Swift', 'Coldplay', 'BBC', 'All Star']) {
    const r = evaluateArtist(name, { kolIshaSafe: false });
    assert.equal(r.allowed, false);
  }
});

test('strict multi-artist collab check rejects track if ANY artist fails filter', () => {
  const collab = {
    id: 't1',
    name: 'Duet',
    artists: [{ name: 'Avraham Fried' }, { name: 'Ofra Haza' }],
    explicit: false,
  };
  assert.equal(evaluateTrack(collab, { kolIshaSafe: true }).allowed, false);
  assert.equal(evaluateTrack(collab, { kolIshaSafe: false }).allowed, true);
});

test('blocks explicit tracks and respects custom allow/block overrides', () => {
  assert.equal(
    evaluateTrack({ id: 'e1', name: 'X', artists: [{ name: 'Avraham Fried' }], explicit: true }).allowed,
    false
  );
  assert.equal(
    evaluateArtist('Local Chazzan', { customAllowed: ['Local Chazzan'] }).allowed,
    true
  );
  assert.equal(
    evaluateArtist('Avraham Fried', { customBlocked: ['Avraham Fried'] }).allowed,
    false
  );
});

test('filterTracks separates passed and blocked with accurate counters', () => {
  const res = filterTracks([
    { id: '1', name: 'Abba', artists: [{ name: 'Avraham Fried' }], explicit: false },
    { id: '2', name: 'Test Fem', artists: [{ name: 'Ofra Haza' }], explicit: false },
    { id: '3', name: 'Secular', artists: [{ name: 'Coldplay' }], explicit: false },
  ], { kolIshaSafe: true });
  assert.equal(res.passed.length, 1);
  assert.equal(res.blocked.length, 2);
  assert.equal(res.counts.kol_isha_blocked, 1);
  assert.equal(res.counts.not_in_jewish_allowlist, 1);
});
