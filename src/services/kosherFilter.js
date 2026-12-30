import rawArtists from '../data/jewishArtists.json' with { type: 'json' };

export function normalizeName(name) {
  if (!name) return '';
  return String(name)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f\u0591-\u05C7]/g, '')
    .replace(/[״""'`’‘׳]/g, '')
    .replace(/[&+]/g, ' and ')
    .replace(/[^a-zA-Z0-9\u05D0-\u05EA\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const MALE_SET = new Set(rawArtists.male_jewish.map(normalizeName).filter(Boolean));
const FEMALE_SET = new Set(rawArtists.female_or_mixed.map(normalizeName).filter(Boolean));
const ALIAS_MAP = new Map();
for (const [he, en] of Object.entries(rawArtists.aliases || {})) {
  const nHe = normalizeName(he);
  const nEn = normalizeName(en);
  if (nHe && nEn) {
    ALIAS_MAP.set(nHe, nEn);
    MALE_SET.add(nHe);
    MALE_SET.add(nEn);
  }
}

export function getArtistStats() {
  return {
    maleCount: rawArtists.male_jewish.length,
    femaleBlockedCount: rawArtists.female_or_mixed.length,
    aliasCount: Object.keys(rawArtists.aliases || {}).length,
    droppedLegacyCount: rawArtists.stats?.dropped_from_legacy_scrape || 0,
  };
}

export function getCatalogLists() {
  return {
    maleJewish: rawArtists.male_jewish,
    femaleOrMixed: rawArtists.female_or_mixed,
    aliases: rawArtists.aliases || {},
  };
}

export function resolveCanonical(name) {
  const norm = normalizeName(name);
  if (!norm) return '';
  return ALIAS_MAP.get(norm) || norm;
}

/**
 * Evaluate a single artist against the kosher allowlist & Kol Isha rules.
 */
export function evaluateArtist(artistName, options = {}) {
  const {
    kolIshaSafe = true,
    customAllowed = [],
    customBlocked = [],
  } = options;

  const norm = normalizeName(artistName);
  if (!norm) return { allowed: false, reason: 'empty' };

  const canon = ALIAS_MAP.get(norm) || norm;
  const blockedSet = new Set(customBlocked.map(normalizeName));
  if (blockedSet.has(norm) || blockedSet.has(canon)) {
    return { allowed: false, reason: 'custom_blocked' };
  }

  const allowedSet = new Set(customAllowed.map(normalizeName));
  if (allowedSet.has(norm) || allowedSet.has(canon)) {
    return { allowed: true, reason: 'custom_allowed' };
  }

  if (FEMALE_SET.has(norm) || FEMALE_SET.has(canon)) {
    if (kolIshaSafe) return { allowed: false, reason: 'kol_isha_blocked' };
    return { allowed: true, reason: 'jewish_all_artists' };
  }

  if (MALE_SET.has(norm) || MALE_SET.has(canon)) {
    return { allowed: true, reason: 'male_jewish_allowlist' };
  }

  return { allowed: false, reason: 'not_in_jewish_allowlist' };
}

/**
 * Evaluate a full track:
 * - Blocks explicit tracks when blockExplicit is true (default).
 * - Strict multi-artist check: EVERY credited artist on the track must pass so collabs with
 *   non-Jewish or female vocalists never sneak through when Kol Isha Safe is enabled.
 */
export function evaluateTrack(track, options = {}) {
  const { blockExplicit = true } = options;
  if (!track) return { allowed: false, reason: 'invalid_track' };
  if (blockExplicit && track.explicit) {
    return { allowed: false, reason: 'explicit_content' };
  }
  const artists = Array.isArray(track.artists)
    ? track.artists.map((a) => (typeof a === 'string' ? a : a?.name)).filter(Boolean)
    : track.artist
      ? String(track.artist).split(/,|feat\.?|ft\.?|&/i).map((s) => s.trim()).filter(Boolean)
      : [];

  if (artists.length === 0) return { allowed: false, reason: 'no_artist' };

  for (const name of artists) {
    const res = evaluateArtist(name, options);
    if (!res.allowed) {
      return { allowed: false, reason: res.reason, blockedArtist: name };
    }
  }
  return { allowed: true, reason: 'passed' };
}

export function filterTracks(tracks, options = {}) {
  const passed = [];
  const blocked = [];
  const counts = { kol_isha_blocked: 0, not_in_jewish_allowlist: 0, explicit_content: 0, custom_blocked: 0, other: 0 };

  for (const t of tracks || []) {
    const res = evaluateTrack(t, options);
    if (res.allowed) {
      passed.push(t);
    } else {
      blocked.push({ track: t, ...res });
      if (counts[res.reason] !== undefined) counts[res.reason] += 1;
      else counts.other += 1;
    }
  }
  return { passed, blocked, total: (tracks || []).length, counts };
}
